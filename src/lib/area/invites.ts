import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import { enrollment, invite, turma, user } from "@/db/schema";
import {
	type Actor,
	canAcceptInvite,
	canManageTurma,
	isInviteAddressee,
} from "./authorization";
import { InvalidInviteError, NotFoundError } from "./errors";
import { ensure, isEnrolled, isValidId, loadTurma, validate } from "./loaders";

export const LINK_INVITE_VALID_DAYS = 30;
export const EMAIL_INVITE_VALID_DAYS = 14;
export const MAX_EMAILS_PER_INVITE = 50;

type Invite = typeof invite.$inferSelect;

export type InviteState = "valid" | "expired" | "revoked" | "used";

export function inviteState(
	record: Pick<Invite, "kind" | "expiresAt" | "revokedAt" | "uses">,
	now: Date,
): InviteState {
	if (record.revokedAt) return "revoked";
	if (record.kind === "email" && record.uses > 0) return "used";
	if (record.expiresAt.getTime() <= now.getTime()) return "expired";
	return "valid";
}

function generateToken(): string {
	return randomBytes(32).toString("base64url");
}

function hashToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

function daysFrom(now: Date, days: number): Date {
	return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * O convite como é devolvido na criação: o único momento em que o token é
 * conhecido. Quem chama mostra o link ou envia o e-mail na hora.
 */
export type CreatedInvite = {
	id: string;
	kind: Invite["kind"];
	email: string | null;
	expiresAt: Date;
	token: string;
};

export async function createLinkInvite(
	db: Database,
	actor: Actor,
	turmaId: string,
): Promise<CreatedInvite> {
	ensure(canManageTurma(actor, await loadTurma(db, turmaId)));
	const token = generateToken();
	const [created] = await db
		.insert(invite)
		.values({
			turmaId,
			kind: "link",
			tokenHash: hashToken(token),
			createdById: actor.id,
			expiresAt: daysFrom(new Date(), LINK_INVITE_VALID_DAYS),
		})
		.returning();
	return { ...created, token };
}

const emailsSchema = z
	.array(z.string().trim().toLowerCase().pipe(z.email()))
	.min(1)
	.max(MAX_EMAILS_PER_INVITE)
	.transform((emails) => [...new Set(emails)]);

/**
 * Um convite de uso único por endereço, entregue por `deliver`. Convidar o
 * mesmo endereço de novo substitui o convite que ele ainda não usou, mas só
 * depois que a mensagem nova saiu: enquanto ela não chega, o link anterior
 * continua valendo. Só são substituídos os convites que já existiam antes de
 * o novo ser criado, para que dois envios simultâneos ao mesmo endereço nunca
 * se cancelem um ao outro. A primeira falha de entrega encerra o lote: o
 * convite que não saiu é cancelado, porque ninguém conhece o token dele, e os
 * endereços restantes voltam em `undelivered`.
 */
export async function sendEmailInvites(
	db: Database,
	actor: Actor,
	turmaId: string,
	input: unknown,
	deliver: (created: CreatedInvite) => Promise<void>,
): Promise<{ sent: CreatedInvite[]; undelivered: string[] }> {
	ensure(canManageTurma(actor, await loadTurma(db, turmaId)));
	const emails = validate(emailsSchema, input);
	const sent: CreatedInvite[] = [];

	for (const email of emails) {
		const token = generateToken();
		const now = new Date();
		const previous = await db
			.select({ id: invite.id })
			.from(invite)
			.where(
				and(
					eq(invite.turmaId, turmaId),
					eq(invite.kind, "email"),
					eq(invite.email, email),
					isNull(invite.revokedAt),
					eq(invite.uses, 0),
				),
			);
		const [record] = await db
			.insert(invite)
			.values({
				turmaId,
				kind: "email",
				email,
				tokenHash: hashToken(token),
				createdById: actor.id,
				expiresAt: daysFrom(now, EMAIL_INVITE_VALID_DAYS),
			})
			.returning();
		const created = { ...record, token };
		try {
			await deliver(created);
		} catch {
			await db
				.update(invite)
				.set({ revokedAt: now })
				.where(eq(invite.id, record.id));
			return { sent, undelivered: emails.slice(sent.length) };
		}
		if (previous.length > 0) {
			await db
				.update(invite)
				.set({ revokedAt: now })
				.where(
					and(
						inArray(
							invite.id,
							previous.map((older) => older.id),
						),
						isNull(invite.revokedAt),
						eq(invite.uses, 0),
					),
				);
		}
		sent.push(created);
	}
	return { sent, undelivered: [] };
}

export type InviteSummary = {
	id: string;
	kind: Invite["kind"];
	email: string | null;
	expiresAt: Date;
	uses: number;
	createdAt: Date;
	state: InviteState;
};

export async function listInvites(
	db: Database,
	actor: Actor,
	turmaId: string,
): Promise<InviteSummary[]> {
	ensure(canManageTurma(actor, await loadTurma(db, turmaId)));
	const now = new Date();
	const records = await db
		.select()
		.from(invite)
		.where(eq(invite.turmaId, turmaId))
		.orderBy(desc(invite.createdAt));
	return records.map((record) => ({
		id: record.id,
		kind: record.kind,
		email: record.email,
		expiresAt: record.expiresAt,
		uses: record.uses,
		createdAt: record.createdAt,
		state: inviteState(record, now),
	}));
}

export async function revokeInvite(
	db: Database,
	actor: Actor,
	turmaId: string,
	inviteId: string,
): Promise<void> {
	ensure(canManageTurma(actor, await loadTurma(db, turmaId)));
	if (!isValidId(inviteId)) throw new NotFoundError("convite");
	// Restrito à turma que foi autorizada: um id de outra turma não casa com nada.
	const revoked = await db
		.update(invite)
		.set({ revokedAt: new Date() })
		.where(
			and(
				eq(invite.id, inviteId),
				eq(invite.turmaId, turmaId),
				isNull(invite.revokedAt),
			),
		)
		.returning({ id: invite.id });
	if (revoked.length === 0) throw new NotFoundError("convite");
}

export type InviteLookup = {
	state: InviteState;
	email: string | null;
	turmaId: string;
	turmaName: string;
	instructorName: string;
};

/**
 * O que a página do convite mostra antes de a pessoa decidir entrar. Ter o
 * token é o que dá direito a esta visão, então ela não revela mais que o nome
 * da turma e de quem a conduz. O endereço convidado serve só para conferir a
 * conta de quem abriu, nunca para ser exibido.
 */
export async function lookupInvite(
	db: Database,
	token: string,
): Promise<InviteLookup | null> {
	const [found] = await db
		.select({
			record: invite,
			turmaName: turma.name,
			instructorName: user.name,
		})
		.from(invite)
		.innerJoin(turma, eq(turma.id, invite.turmaId))
		.innerJoin(user, eq(user.id, turma.instructorId))
		.where(eq(invite.tokenHash, hashToken(token)));
	if (!found) return null;
	return {
		state: inviteState(found.record, new Date()),
		email: found.record.email,
		turmaId: found.record.turmaId,
		turmaName: found.turmaName,
		instructorName: found.instructorName,
	};
}

export async function acceptInvite(
	db: Database,
	actor: Actor,
	token: string,
): Promise<{ turmaId: string; alreadyEnrolled: boolean }> {
	return db.transaction(async (tx) => {
		// Com trava, para que duas pessoas disputando o mesmo convite de uso
		// único não entrem as duas.
		const [record] = await tx
			.select()
			.from(invite)
			.where(eq(invite.tokenHash, hashToken(token)))
			.for("update");
		if (!record) throw new InvalidInviteError("unknown");

		const target = await loadTurma(tx, record.turmaId);
		ensure(canAcceptInvite(actor, target));

		// Abrir o link de novo depois de entrar não pode gastar o convite nem falhar.
		if (await isEnrolled(tx, target.id, actor.id)) {
			return { turmaId: target.id, alreadyEnrolled: true };
		}

		const state = inviteState(record, new Date());
		if (state !== "valid") throw new InvalidInviteError(state);

		const [account] = await tx
			.select({ email: user.email })
			.from(user)
			.where(eq(user.id, actor.id));
		ensure(account !== undefined && isInviteAddressee(record, account));

		await tx.insert(enrollment).values({
			turmaId: target.id,
			studentId: actor.id,
		});
		await tx
			.update(invite)
			.set({ uses: sql`${invite.uses} + 1` })
			.where(eq(invite.id, record.id));
		return { turmaId: target.id, alreadyEnrolled: false };
	});
}
