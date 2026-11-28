import { and, eq, exists } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import { enrollment, ficha, fichario, ficharioTurma, turma } from "@/db/schema";
import { AccessDeniedError, InvalidInputError, NotFoundError } from "./errors";

/** Carregadores e guardas compartilhados pelas funções de domínio. */

export type Turma = typeof turma.$inferSelect;
export type Fichario = typeof fichario.$inferSelect;
export type Ficha = typeof ficha.$inferSelect;

export function ensure(allowed: boolean): asserts allowed {
	if (!allowed) throw new AccessDeniedError();
}

export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
	const result = schema.safeParse(input);
	if (!result.success) {
		throw new InvalidInputError(
			"format",
			result.error.issues.map((issue) => issue.path.join(".")),
		);
	}
	return result.data;
}

/** Texto livre opcional: em branco vira null, para a coluna nunca guardar "". */
export const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => value || null);

const idSchema = z.uuid();

// Os ids chegam por URL. Um id malformado é só um recurso que não existe, não
// um erro de banco.
export function isValidId(id: string): boolean {
	return idSchema.safeParse(id).success;
}

export async function loadTurma(db: Database, turmaId: string): Promise<Turma> {
	const [found] = isValidId(turmaId)
		? await db.select().from(turma).where(eq(turma.id, turmaId))
		: [];
	if (!found) throw new NotFoundError("turma");
	return found;
}

export async function loadFichario(
	db: Database,
	ficharioId: string,
): Promise<Fichario> {
	const [found] = isValidId(ficharioId)
		? await db.select().from(fichario).where(eq(fichario.id, ficharioId))
		: [];
	if (!found) throw new NotFoundError("fichario");
	return found;
}

export async function loadFicha(
	db: Database,
	fichaId: string,
	options: { forUpdate?: boolean } = {},
): Promise<Ficha> {
	if (!isValidId(fichaId)) throw new NotFoundError("ficha");
	const query = db.select().from(ficha).where(eq(ficha.id, fichaId));
	const [found] = options.forUpdate ? await query.for("update") : await query;
	if (!found) throw new NotFoundError("ficha");
	return found;
}

export async function isEnrolled(
	db: Database,
	turmaId: string,
	userId: string,
): Promise<boolean> {
	const [row] = await db
		.select({ turmaId: enrollment.turmaId })
		.from(enrollment)
		.where(
			and(eq(enrollment.turmaId, turmaId), eq(enrollment.studentId, userId)),
		);
	return row !== undefined;
}

/** Condição: o fichário está publicado em uma turma em que o usuário está matriculado. */
export function publishedToUser(db: Database, userId: string) {
	return exists(
		db
			.select({ turmaId: ficharioTurma.turmaId })
			.from(ficharioTurma)
			.innerJoin(enrollment, eq(enrollment.turmaId, ficharioTurma.turmaId))
			.where(
				and(
					eq(ficharioTurma.ficharioId, fichario.id),
					eq(enrollment.studentId, userId),
				),
			),
	);
}

export async function isFicharioPublishedTo(
	db: Database,
	ficharioId: string,
	userId: string,
): Promise<boolean> {
	const [row] = await db
		.select({ id: fichario.id })
		.from(fichario)
		.where(and(eq(fichario.id, ficharioId), publishedToUser(db, userId)));
	return row !== undefined;
}
