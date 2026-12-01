import { and, asc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import {
	ficha,
	fichario,
	ficharioTurma,
	fichaVersion,
	progress,
	turma,
	user,
} from "@/db/schema";
import {
	type Actor,
	canBrowseLibrary,
	canCreateFichario,
	canManageFichario,
	canManageTurma,
	canPublishFicharioToTurma,
	canUnpublishFicharioFromTurma,
	canViewFichario,
	canViewTurma,
} from "./authorization";
import {
	ensure,
	type Fichario,
	isEnrolled,
	isFicharioPublishedTo,
	loadFichario,
	loadTurma,
	optionalText,
	validate,
} from "./loaders";

const ficharioInputSchema = z.object({
	title: z.string().trim().min(1).max(160),
	description: optionalText(2000),
});

export type ProgressStatus = (typeof progress.status.enumValues)[number];

const publishedCount = sql<number>`(select count(*)::int from ${ficha} where ${ficha.ficharioId} = ${fichario.id} and ${ficha.currentVersion} > 0)`;

export async function createFichario(
	db: Database,
	actor: Actor,
	input: unknown,
): Promise<Fichario> {
	ensure(canCreateFichario(actor));
	const data = validate(ficharioInputSchema, input);
	const [created] = await db
		.insert(fichario)
		.values({ ...data, ownerId: actor.id })
		.returning();
	return created;
}

export async function updateFichario(
	db: Database,
	actor: Actor,
	ficharioId: string,
	input: unknown,
): Promise<Fichario> {
	ensure(canManageFichario(actor, await loadFichario(db, ficharioId)));
	const data = validate(ficharioInputSchema, input);
	const [updated] = await db
		.update(fichario)
		.set(data)
		.where(eq(fichario.id, ficharioId))
		.returning();
	return updated;
}

export async function deleteFichario(
	db: Database,
	actor: Actor,
	ficharioId: string,
): Promise<void> {
	ensure(canManageFichario(actor, await loadFichario(db, ficharioId)));
	await db.delete(fichario).where(eq(fichario.id, ficharioId));
}

export type FicharioSummary = {
	id: string;
	title: string;
	description: string | null;
	ownerId: string;
	ownerName: string;
	manageable: boolean;
	publishedCount: number;
	/** Inclui rascunhos. Null para quem não gerencia o fichário. */
	fichaCount: number | null;
};

/** A biblioteca compartilhada: todos os fichários do grupo, só para a equipe. */
export async function listFicharios(
	db: Database,
	actor: Actor,
): Promise<FicharioSummary[]> {
	ensure(canBrowseLibrary(actor));
	const rows = await db
		.select({
			id: fichario.id,
			title: fichario.title,
			description: fichario.description,
			ownerId: fichario.ownerId,
			ownerName: user.name,
			publishedCount,
			fichaCount: sql<number>`(select count(*)::int from ${ficha} where ${ficha.ficharioId} = ${fichario.id})`,
		})
		.from(fichario)
		.innerJoin(user, eq(user.id, fichario.ownerId))
		.orderBy(asc(fichario.title));
	return rows.map((row) => {
		const manageable = canManageFichario(actor, row);
		return {
			...row,
			manageable,
			fichaCount: manageable ? row.fichaCount : null,
		};
	});
}

export type TurmaFichario = {
	id: string;
	title: string;
	description: string | null;
	ownerName: string;
	publishedCount: number;
	/** Quantas dessas quem age marcou como aprendidas. */
	learnedCount: number;
};

export async function listTurmaFicharios(
	db: Database,
	actor: Actor,
	turmaId: string,
): Promise<TurmaFichario[]> {
	const target = await loadTurma(db, turmaId);
	const enrolled = await isEnrolled(db, turmaId, actor.id);
	ensure(canViewTurma(actor, target, { enrolled }));
	return db
		.select({
			id: fichario.id,
			title: fichario.title,
			description: fichario.description,
			ownerName: user.name,
			publishedCount,
			learnedCount: sql<number>`(
				select count(*)::int from ${progress}
				inner join ${ficha} on ${ficha.id} = ${progress.fichaId}
				where ${ficha.ficharioId} = ${fichario.id}
					and ${ficha.currentVersion} > 0
					and ${progress.studentId} = ${actor.id}
					and ${progress.status} = 'aprendida'
			)`,
		})
		.from(ficharioTurma)
		.innerJoin(fichario, eq(fichario.id, ficharioTurma.ficharioId))
		.innerJoin(user, eq(user.id, fichario.ownerId))
		.where(eq(ficharioTurma.turmaId, turmaId))
		.orderBy(asc(fichario.title));
}

export type FicharioFicha = {
	id: string;
	title: string;
	/** 0 enquanto a ficha nunca foi publicada. */
	currentVersion: number;
	/** Só faz sentido para quem gerencia o fichário. */
	hasUnpublishedChanges: boolean;
	progress: ProgressStatus | null;
};

export type FicharioDetail = {
	id: string;
	title: string;
	description: string | null;
	ownerId: string;
	ownerName: string;
	manageable: boolean;
	/** Publicado em uma turma que quem age frequenta: o progresso pode ser marcado. */
	publishedToActor: boolean;
	fichas: FicharioFicha[];
};

export async function getFichario(
	db: Database,
	actor: Actor,
	ficharioId: string,
): Promise<FicharioDetail> {
	const found = await loadFichario(db, ficharioId);
	const publishedToActor = await isFicharioPublishedTo(
		db,
		ficharioId,
		actor.id,
	);
	ensure(canViewFichario(actor, found, { publishedToActor }));
	const manageable = canManageFichario(actor, found);

	const [owner] = await db
		.select({ name: user.name })
		.from(user)
		.where(eq(user.id, found.ownerId));

	const rows = await db
		.select({
			id: ficha.id,
			draftTitle: ficha.title,
			publishedTitle: fichaVersion.title,
			currentVersion: ficha.currentVersion,
			draftMatchesPublished: sql<
				boolean | null
			>`${ficha.draft} = ${fichaVersion.content}`,
			progress: progress.status,
		})
		.from(ficha)
		.leftJoin(
			fichaVersion,
			and(
				eq(fichaVersion.fichaId, ficha.id),
				eq(fichaVersion.number, ficha.currentVersion),
			),
		)
		.leftJoin(
			progress,
			and(eq(progress.fichaId, ficha.id), eq(progress.studentId, actor.id)),
		)
		.where(
			and(
				eq(ficha.ficharioId, ficharioId),
				// Rascunho nunca sai das mãos de quem gerencia o fichário.
				manageable ? undefined : gt(ficha.currentVersion, 0),
			),
		)
		.orderBy(asc(ficha.position), asc(ficha.createdAt));

	return {
		id: found.id,
		title: found.title,
		description: found.description,
		ownerId: found.ownerId,
		ownerName: owner.name,
		manageable,
		publishedToActor,
		fichas: rows.map((row) => ({
			id: row.id,
			title: manageable
				? row.draftTitle
				: (row.publishedTitle ?? row.draftTitle),
			currentVersion: row.currentVersion,
			hasUnpublishedChanges: manageable && row.draftMatchesPublished !== true,
			progress: publishedToActor ? row.progress : null,
		})),
	};
}

export async function publishFicharioToTurma(
	db: Database,
	actor: Actor,
	ficharioId: string,
	turmaId: string,
): Promise<void> {
	await loadFichario(db, ficharioId);
	ensure(canPublishFicharioToTurma(actor, await loadTurma(db, turmaId)));
	await db
		.insert(ficharioTurma)
		.values({ ficharioId, turmaId, publishedById: actor.id })
		.onConflictDoNothing();
}

export async function unpublishFicharioFromTurma(
	db: Database,
	actor: Actor,
	ficharioId: string,
	turmaId: string,
): Promise<void> {
	const source = await loadFichario(db, ficharioId);
	const target = await loadTurma(db, turmaId);
	ensure(canUnpublishFicharioFromTurma(actor, source, target));
	await db
		.delete(ficharioTurma)
		.where(
			and(
				eq(ficharioTurma.ficharioId, ficharioId),
				eq(ficharioTurma.turmaId, turmaId),
			),
		);
}

export type FicharioPublication = {
	turmaId: string;
	turmaName: string;
	instructorName: string;
	published: boolean;
	/** Quem age conduz esta turma, então pode publicar nela. */
	turmaManageable: boolean;
};

/**
 * Onde o fichário está ou pode ser publicado, do ponto de vista de quem age:
 * as turmas que ele conduz e, para quem gerencia o fichário, também as demais
 * turmas que já o carregam (para o dono poder retirar).
 */
export async function listFicharioPublications(
	db: Database,
	actor: Actor,
	ficharioId: string,
): Promise<FicharioPublication[]> {
	const source = await loadFichario(db, ficharioId);
	ensure(canBrowseLibrary(actor));
	const managesFichario = canManageFichario(actor, source);
	const rows = await db
		.select({
			turmaId: turma.id,
			turmaName: turma.name,
			instructorId: turma.instructorId,
			instructorName: user.name,
			publishedAt: ficharioTurma.createdAt,
		})
		.from(turma)
		.innerJoin(user, eq(user.id, turma.instructorId))
		.leftJoin(
			ficharioTurma,
			and(
				eq(ficharioTurma.turmaId, turma.id),
				eq(ficharioTurma.ficharioId, ficharioId),
			),
		)
		.orderBy(asc(turma.name));
	return rows
		.map((row) => ({
			turmaId: row.turmaId,
			turmaName: row.turmaName,
			instructorName: row.instructorName,
			published: row.publishedAt !== null,
			turmaManageable: canManageTurma(actor, row),
		}))
		.filter((row) => row.turmaManageable || (managesFichario && row.published));
}
