import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import { enrollment, ficharioTurma, turma, user } from "@/db/schema";
import {
	type Actor,
	canCreateTurma,
	canLeaveTurma,
	canManageTurma,
	canViewTurma,
} from "./authorization";
import {
	ensure,
	isEnrolled,
	loadTurma,
	optionalText,
	type Turma,
	validate,
} from "./loaders";

const turmaInputSchema = z.object({
	name: z.string().trim().min(1).max(120),
	description: optionalText(2000),
});

export type TurmaSummary = {
	id: string;
	name: string;
	description: string | null;
	instructorId: string;
	instructorName: string;
	studentCount: number;
	ficharioCount: number;
};

const summaryFields = {
	id: turma.id,
	name: turma.name,
	description: turma.description,
	instructorId: turma.instructorId,
	instructorName: user.name,
	studentCount: sql<number>`(select count(*)::int from ${enrollment} where ${enrollment.turmaId} = ${turma.id})`,
	ficharioCount: sql<number>`(select count(*)::int from ${ficharioTurma} where ${ficharioTurma.turmaId} = ${turma.id})`,
};

export async function createTurma(
	db: Database,
	actor: Actor,
	input: unknown,
): Promise<Turma> {
	ensure(canCreateTurma(actor));
	const data = validate(turmaInputSchema, input);
	const [created] = await db
		.insert(turma)
		.values({ ...data, instructorId: actor.id })
		.returning();
	return created;
}

export async function updateTurma(
	db: Database,
	actor: Actor,
	turmaId: string,
	input: unknown,
): Promise<Turma> {
	ensure(canManageTurma(actor, await loadTurma(db, turmaId)));
	const data = validate(turmaInputSchema, input);
	const [updated] = await db
		.update(turma)
		.set(data)
		.where(eq(turma.id, turmaId))
		.returning();
	return updated;
}

export async function deleteTurma(
	db: Database,
	actor: Actor,
	turmaId: string,
): Promise<void> {
	ensure(canManageTurma(actor, await loadTurma(db, turmaId)));
	await db.delete(turma).where(eq(turma.id, turmaId));
}

/** Turmas que quem age conduz: as próprias para o instrutor, todas para o admin. */
export async function listManagedTurmas(
	db: Database,
	actor: Actor,
): Promise<TurmaSummary[]> {
	ensure(canCreateTurma(actor));
	return db
		.select(summaryFields)
		.from(turma)
		.innerJoin(user, eq(user.id, turma.instructorId))
		.where(
			actor.role === "admin" ? undefined : eq(turma.instructorId, actor.id),
		)
		.orderBy(asc(turma.name));
}

/** Turmas que quem age frequenta como aluno, qualquer que seja o seu papel. */
export async function listEnrolledTurmas(
	db: Database,
	actor: Actor,
): Promise<TurmaSummary[]> {
	return db
		.select(summaryFields)
		.from(turma)
		.innerJoin(user, eq(user.id, turma.instructorId))
		.innerJoin(
			enrollment,
			and(eq(enrollment.turmaId, turma.id), eq(enrollment.studentId, actor.id)),
		)
		.orderBy(asc(turma.name));
}

export type TurmaDetail = TurmaSummary & {
	manageable: boolean;
	enrolled: boolean;
};

export async function getTurma(
	db: Database,
	actor: Actor,
	turmaId: string,
): Promise<TurmaDetail> {
	const found = await loadTurma(db, turmaId);
	const enrolled = await isEnrolled(db, turmaId, actor.id);
	ensure(canViewTurma(actor, found, { enrolled }));
	const [summary] = await db
		.select(summaryFields)
		.from(turma)
		.innerJoin(user, eq(user.id, turma.instructorId))
		.where(eq(turma.id, turmaId));
	return {
		...summary,
		manageable: canManageTurma(actor, found),
		enrolled,
	};
}

export type TurmaStudent = {
	id: string;
	name: string;
	email: string;
	enrolledAt: Date;
};

export async function listTurmaStudents(
	db: Database,
	actor: Actor,
	turmaId: string,
): Promise<TurmaStudent[]> {
	ensure(canManageTurma(actor, await loadTurma(db, turmaId)));
	return db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			enrolledAt: enrollment.createdAt,
		})
		.from(enrollment)
		.innerJoin(user, eq(user.id, enrollment.studentId))
		.where(eq(enrollment.turmaId, turmaId))
		.orderBy(asc(user.name));
}

export async function removeStudentFromTurma(
	db: Database,
	actor: Actor,
	turmaId: string,
	studentId: string,
): Promise<void> {
	ensure(canManageTurma(actor, await loadTurma(db, turmaId)));
	await db
		.delete(enrollment)
		.where(
			and(eq(enrollment.turmaId, turmaId), eq(enrollment.studentId, studentId)),
		);
}

export async function leaveTurma(
	db: Database,
	actor: Actor,
	turmaId: string,
): Promise<void> {
	await loadTurma(db, turmaId);
	const enrolled = await isEnrolled(db, turmaId, actor.id);
	ensure(canLeaveTurma({ enrolled }));
	await db
		.delete(enrollment)
		.where(
			and(eq(enrollment.turmaId, turmaId), eq(enrollment.studentId, actor.id)),
		);
}
