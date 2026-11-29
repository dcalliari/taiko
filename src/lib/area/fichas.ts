import { isDeepStrictEqual } from "node:util";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import { ficha, fichaVersion, progress, user } from "@/db/schema";
import {
	type Actor,
	canManageFichario,
	canTrackProgress,
	canViewFicha,
} from "./authorization";
import { InvalidInputError, NotFoundError } from "./errors";
import {
	type FichaContent,
	fichaContentSchema,
	titleOfContent,
	withTitle,
} from "./ficha-content";
import { FICHA_TEMPLATES, templateContent } from "./ficha-templates";
import type { ProgressStatus } from "./ficharios";
import {
	ensure,
	type Ficha,
	type Fichario,
	isFicharioPublishedTo,
	loadFicha,
	loadFichario,
	optionalText,
	validate,
} from "./loaders";

const titleSchema = z.object({ title: z.string().trim().min(1).max(200) });

const createSchema = titleSchema.extend({
	template: z.enum(FICHA_TEMPLATES).default("blank"),
});

async function loadManageableFicha(
	db: Database,
	actor: Actor,
	fichaId: string,
	options: { forUpdate?: boolean } = {},
): Promise<{ record: Ficha; source: Fichario }> {
	const record = await loadFicha(db, fichaId, options);
	const source = await loadFichario(db, record.ficharioId);
	ensure(canManageFichario(actor, source));
	return { record, source };
}

function nextPosition(ficharioId: string) {
	return sql<number>`(select coalesce(max(${ficha.position}), -1) + 1 from ${ficha} where ${ficha.ficharioId} = ${ficharioId})`;
}

async function publishedVersion(
	db: Database,
	record: Ficha,
): Promise<typeof fichaVersion.$inferSelect | undefined> {
	if (record.currentVersion === 0) return undefined;
	const [version] = await db
		.select()
		.from(fichaVersion)
		.where(
			and(
				eq(fichaVersion.fichaId, record.id),
				eq(fichaVersion.number, record.currentVersion),
			),
		);
	return version;
}

export async function createFicha(
	db: Database,
	actor: Actor,
	ficharioId: string,
	input: unknown,
): Promise<Ficha> {
	ensure(canManageFichario(actor, await loadFichario(db, ficharioId)));
	const { title, template } = validate(createSchema, input);
	const draft = validate(fichaContentSchema, templateContent(template, title));
	const [created] = await db
		.insert(ficha)
		.values({
			ficharioId,
			title: titleOfContent(draft),
			position: nextPosition(ficharioId),
			draft,
		})
		.returning();
	return created;
}

export async function saveDraft(
	db: Database,
	actor: Actor,
	fichaId: string,
	content: unknown,
): Promise<Ficha> {
	await loadManageableFicha(db, actor, fichaId);
	const draft = validate(fichaContentSchema, content);
	const [saved] = await db
		.update(ficha)
		.set({ draft, title: titleOfContent(draft) })
		.where(eq(ficha.id, fichaId))
		.returning();
	return saved;
}

export async function deleteFicha(
	db: Database,
	actor: Actor,
	fichaId: string,
): Promise<void> {
	await loadManageableFicha(db, actor, fichaId);
	await db.delete(ficha).where(eq(ficha.id, fichaId));
}

export type EditableFicha = {
	id: string;
	ficharioId: string;
	ficharioTitle: string;
	title: string;
	draft: FichaContent;
	currentVersion: number;
	hasUnpublishedChanges: boolean;
};

export async function getFichaForEditing(
	db: Database,
	actor: Actor,
	fichaId: string,
): Promise<EditableFicha> {
	const { record, source } = await loadManageableFicha(db, actor, fichaId);
	const published = await publishedVersion(db, record);
	return {
		id: record.id,
		ficharioId: source.id,
		ficharioTitle: source.title,
		title: record.title,
		draft: record.draft,
		currentVersion: record.currentVersion,
		hasUnpublishedChanges: !isDeepStrictEqual(published?.content, record.draft),
	};
}

const publishSchema = z.object({ note: optionalText(500) });

/**
 * Congela o rascunho como a versão seguinte, que é o que alunos e os demais
 * instrutores passam a ler.
 */
export async function publishVersion(
	db: Database,
	actor: Actor,
	fichaId: string,
	input: unknown = {},
): Promise<{ number: number }> {
	const { note } = validate(publishSchema, input);
	return db.transaction(async (tx) => {
		// Com trava, para que duas publicações simultâneas não peguem o mesmo número.
		const { record } = await loadManageableFicha(tx, actor, fichaId, {
			forUpdate: true,
		});
		const content = validate(fichaContentSchema, record.draft);
		const published = await publishedVersion(tx, record);
		if (published && isDeepStrictEqual(published.content, content)) {
			throw new InvalidInputError("no_changes");
		}
		const number = record.currentVersion + 1;
		await tx.insert(fichaVersion).values({
			fichaId,
			number,
			title: titleOfContent(content),
			content,
			note,
			authorId: actor.id,
		});
		await tx
			.update(ficha)
			.set({ currentVersion: number })
			.where(eq(ficha.id, fichaId));
		return { number };
	});
}

export type VersionSummary = {
	number: number;
	title: string;
	note: string | null;
	authorName: string | null;
	publishedAt: Date;
};

export async function listVersions(
	db: Database,
	actor: Actor,
	fichaId: string,
): Promise<VersionSummary[]> {
	await loadManageableFicha(db, actor, fichaId);
	return db
		.select({
			number: fichaVersion.number,
			title: fichaVersion.title,
			note: fichaVersion.note,
			authorName: user.name,
			publishedAt: fichaVersion.createdAt,
		})
		.from(fichaVersion)
		.leftJoin(user, eq(user.id, fichaVersion.authorId))
		.where(eq(fichaVersion.fichaId, fichaId))
		.orderBy(desc(fichaVersion.number));
}

async function loadVersion(db: Database, fichaId: string, number: number) {
	const [version] = Number.isSafeInteger(number)
		? await db
				.select()
				.from(fichaVersion)
				.where(
					and(
						eq(fichaVersion.fichaId, fichaId),
						eq(fichaVersion.number, number),
					),
				)
		: [];
	if (!version) throw new NotFoundError("versao");
	return version;
}

export type VersionDetail = VersionSummary & { content: FichaContent };

/** Qualquer versão do histórico, para quem gerencia o fichário. */
export async function getVersion(
	db: Database,
	actor: Actor,
	fichaId: string,
	number: number,
): Promise<VersionDetail> {
	await loadManageableFicha(db, actor, fichaId);
	const version = await loadVersion(db, fichaId, number);
	const [author] = version.authorId
		? await db
				.select({ name: user.name })
				.from(user)
				.where(eq(user.id, version.authorId))
		: [];
	return {
		number: version.number,
		title: version.title,
		note: version.note,
		authorName: author?.name ?? null,
		publishedAt: version.createdAt,
		content: version.content,
	};
}

/**
 * Traz uma versão antiga de volta como rascunho. O histórico continua linear:
 * os alunos seguem lendo a versão atual até o rascunho restaurado ser
 * publicado como uma versão nova.
 */
export async function restoreVersion(
	db: Database,
	actor: Actor,
	fichaId: string,
	number: number,
): Promise<Ficha> {
	await loadManageableFicha(db, actor, fichaId);
	const version = await loadVersion(db, fichaId, number);
	const [restored] = await db
		.update(ficha)
		.set({ draft: version.content, title: version.title })
		.where(eq(ficha.id, fichaId))
		.returning();
	return restored;
}

const duplicateSchema = titleSchema.extend({
	targetFicharioId: z.uuid(),
});

/**
 * Copia uma ficha para um fichário que quem age gerencia. Do próprio fichário
 * a cópia parte do rascunho; do fichário de um colega, da versão publicada,
 * que é tudo o que ele pode ler. A cópia nasce sem publicação.
 */
export async function duplicateFicha(
	db: Database,
	actor: Actor,
	fichaId: string,
	input: unknown,
): Promise<Ficha> {
	const { title, targetFicharioId } = validate(duplicateSchema, input);
	const record = await loadFicha(db, fichaId);
	const source = await loadFichario(db, record.ficharioId);
	const target = await loadFichario(db, targetFicharioId);
	ensure(canManageFichario(actor, target));

	let content: FichaContent;
	if (canManageFichario(actor, source)) {
		content = record.draft;
	} else {
		const published = await publishedVersion(db, record);
		ensure(
			canViewFicha(actor, source, {
				publishedToActor: await isFicharioPublishedTo(db, source.id, actor.id),
				hasPublishedVersion: published !== undefined,
			}),
		);
		// Inalcançável sem versão publicada: a regra acima exige uma.
		if (!published) throw new NotFoundError("versao");
		content = published.content;
	}

	const draft = validate(fichaContentSchema, withTitle(content, title));
	const [copy] = await db
		.insert(ficha)
		.values({
			ficharioId: target.id,
			title: titleOfContent(draft),
			position: nextPosition(target.id),
			draft,
		})
		.returning();
	return copy;
}

const moveSchema = z.object({ targetFicharioId: z.uuid() });

/** Move a ficha, com o histórico, para o fim de outro fichário que quem age gerencia. */
export async function moveFicha(
	db: Database,
	actor: Actor,
	fichaId: string,
	input: unknown,
): Promise<Ficha> {
	const { targetFicharioId } = validate(moveSchema, input);
	await loadManageableFicha(db, actor, fichaId);
	ensure(canManageFichario(actor, await loadFichario(db, targetFicharioId)));
	const [moved] = await db
		.update(ficha)
		.set({
			ficharioId: targetFicharioId,
			position: nextPosition(targetFicharioId),
		})
		.where(eq(ficha.id, fichaId))
		.returning();
	return moved;
}

const orderSchema = z.array(z.uuid()).max(1000);

/** Define a ordem do fichário. A lista precisa citar cada ficha dele exatamente uma vez. */
export async function reorderFichas(
	db: Database,
	actor: Actor,
	ficharioId: string,
	input: unknown,
): Promise<void> {
	ensure(canManageFichario(actor, await loadFichario(db, ficharioId)));
	const order = validate(orderSchema, input);
	await db.transaction(async (tx) => {
		const current = await tx
			.select({ id: ficha.id })
			.from(ficha)
			.where(eq(ficha.ficharioId, ficharioId))
			.orderBy(asc(ficha.id))
			.for("update");
		const expected = current.map((row) => row.id);
		if (
			order.length !== expected.length ||
			!isDeepStrictEqual(expected, [...new Set(order)].sort())
		) {
			throw new InvalidInputError("fichas_mismatch");
		}
		for (const [position, id] of order.entries()) {
			await tx
				.update(ficha)
				.set({ position })
				.where(and(eq(ficha.id, id), eq(ficha.ficharioId, ficharioId)));
		}
	});
}

export type PublishedFicha = {
	id: string;
	ficharioId: string;
	ficharioTitle: string;
	title: string;
	version: number;
	content: FichaContent;
	publishedAt: Date;
	manageable: boolean;
	canTrackProgress: boolean;
	progress: ProgressStatus | null;
};

/**
 * A ficha como os leitores a recebem: sempre a versão publicada atual, nunca o
 * rascunho. É com isto que o player e o PDF são alimentados.
 */
export async function getPublishedFicha(
	db: Database,
	actor: Actor,
	fichaId: string,
): Promise<PublishedFicha> {
	const record = await loadFicha(db, fichaId);
	const source = await loadFichario(db, record.ficharioId);
	const facts = {
		publishedToActor: await isFicharioPublishedTo(db, source.id, actor.id),
		hasPublishedVersion: record.currentVersion > 0,
	};
	ensure(canViewFicha(actor, source, facts));
	const published = await publishedVersion(db, record);
	// Só quem gerencia o fichário chega aqui, pois pode ver uma ficha que ainda
	// não tem nada publicado.
	if (!published) throw new InvalidInputError("no_published_version");

	const trackable = canTrackProgress(facts);
	const [mark] = trackable
		? await db
				.select({ status: progress.status })
				.from(progress)
				.where(
					and(eq(progress.fichaId, fichaId), eq(progress.studentId, actor.id)),
				)
		: [];
	return {
		id: record.id,
		ficharioId: source.id,
		ficharioTitle: source.title,
		title: published.title,
		version: published.number,
		content: published.content,
		publishedAt: published.createdAt,
		manageable: canManageFichario(actor, source),
		canTrackProgress: trackable,
		progress: mark?.status ?? null,
	};
}
