import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import {
	enrollment,
	ficha,
	fichario,
	ficharioTurma,
	fichaVersion,
	progress,
	user,
} from "@/db/schema";
import {
	type Actor,
	canTrackProgress,
	canViewTurmaProgress,
} from "./authorization";
import type { ProgressStatus } from "./ficharios";
import {
	ensure,
	isFicharioPublishedTo,
	loadFicha,
	loadTurma,
	validate,
} from "./loaders";

export const PROGRESS_MARKS = [
	"nao_iniciada",
	...progress.status.enumValues,
] as const;

const markSchema = z.enum(PROGRESS_MARKS);

export type ProgressMark = z.infer<typeof markSchema>;

/** Registra em que ponto quem age está com a ficha. `nao_iniciada` apaga a marca. */
export async function markProgress(
	db: Database,
	actor: Actor,
	fichaId: string,
	input: unknown,
): Promise<void> {
	const record = await loadFicha(db, fichaId);
	ensure(
		canTrackProgress({
			publishedToActor: await isFicharioPublishedTo(
				db,
				record.ficharioId,
				actor.id,
			),
			hasPublishedVersion: record.currentVersion > 0,
		}),
	);
	const status = validate(markSchema, input);
	if (status === "nao_iniciada") {
		await db
			.delete(progress)
			.where(
				and(eq(progress.fichaId, fichaId), eq(progress.studentId, actor.id)),
			);
		return;
	}
	await db
		.insert(progress)
		.values({ studentId: actor.id, fichaId, status })
		.onConflictDoUpdate({
			target: [progress.studentId, progress.fichaId],
			set: { status, updatedAt: new Date() },
		});
}

export type TurmaProgress = {
	students: { id: string; name: string }[];
	fichas: {
		id: string;
		title: string;
		ficharioId: string;
		ficharioTitle: string;
	}[];
	marks: { studentId: string; fichaId: string; status: ProgressStatus }[];
};

/** Alunos contra as fichas publicadas na turma, para quem a conduz. */
export async function getTurmaProgress(
	db: Database,
	actor: Actor,
	turmaId: string,
): Promise<TurmaProgress> {
	ensure(canViewTurmaProgress(actor, await loadTurma(db, turmaId)));

	const students = await db
		.select({ id: user.id, name: user.name })
		.from(enrollment)
		.innerJoin(user, eq(user.id, enrollment.studentId))
		.where(eq(enrollment.turmaId, turmaId))
		.orderBy(asc(user.name));

	const fichas = await db
		.select({
			id: ficha.id,
			title: fichaVersion.title,
			ficharioId: fichario.id,
			ficharioTitle: fichario.title,
		})
		.from(ficharioTurma)
		.innerJoin(fichario, eq(fichario.id, ficharioTurma.ficharioId))
		.innerJoin(
			ficha,
			and(eq(ficha.ficharioId, fichario.id), gt(ficha.currentVersion, 0)),
		)
		.innerJoin(
			fichaVersion,
			and(
				eq(fichaVersion.fichaId, ficha.id),
				eq(fichaVersion.number, ficha.currentVersion),
			),
		)
		.where(eq(ficharioTurma.turmaId, turmaId))
		.orderBy(asc(fichario.title), asc(ficha.position), asc(ficha.createdAt));

	if (students.length === 0 || fichas.length === 0) {
		return { students, fichas, marks: [] };
	}

	const marks = await db
		.select({
			studentId: progress.studentId,
			fichaId: progress.fichaId,
			status: progress.status,
		})
		.from(progress)
		.where(
			and(
				inArray(
					progress.studentId,
					students.map((student) => student.id),
				),
				inArray(
					progress.fichaId,
					fichas.map((item) => item.id),
				),
			),
		);

	return { students, fichas, marks };
}
