import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db";
import { enrollment, invite, turma, user } from "@/db/schema";
import { createTestDatabase } from "@/db/testing";
import type { Actor } from "./authorization";
import {
	AccessDeniedError,
	InvalidInputError,
	InvalidInviteError,
	NotFoundError,
} from "./errors";
import {
	acceptInvite,
	createLinkInvite,
	inviteState,
	listInvites,
	lookupInvite,
	revokeInvite,
	sendEmailInvites,
} from "./invites";
import { createTestUser } from "./testing";
import {
	createTurma,
	deleteTurma,
	getTurma,
	leaveTurma,
	listEnrolledTurmas,
	listManagedTurmas,
	listTurmaStudents,
	removeStudentFromTurma,
	updateTurma,
} from "./turmas";

let db: Database;
let close: () => Promise<void>;
let admin: Actor;
let instructor: Actor;
let otherInstructor: Actor;
let student: Actor & { email: string };
let otherStudent: Actor;

beforeAll(async () => {
	({ db, close } = await createTestDatabase());
	admin = await createTestUser(db, "admin", "Admin");
	instructor = await createTestUser(db, "instrutor", "Instrutora");
	otherInstructor = await createTestUser(db, "instrutor", "Outro instrutor");
	student = await createTestUser(db, "aluno", "Aluna");
	otherStudent = await createTestUser(db, "aluno", "Outro aluno");
});

afterAll(async () => {
	await close();
});

/** Envia os convites por e-mail com uma entrega que sempre dá certo. */
async function inviteByEmail(who: Actor, turmaId: string, emails: string[]) {
	const { sent } = await sendEmailInvites(
		db,
		who,
		turmaId,
		emails,
		async () => {},
	);
	return sent;
}

async function enroll(turmaId: string, who: Actor) {
	const { token } = await createLinkInvite(db, instructor, turmaId);
	await acceptInvite(db, who, token);
}

describe("criação e edição de turmas", () => {
	it("o instrutor cria a turma e passa a conduzi-la", async () => {
		const created = await createTurma(db, instructor, {
			name: "  Oficina de sábado  ",
			description: "",
		});
		expect(created.name).toBe("Oficina de sábado");
		expect(created.description).toBeNull();
		expect(created.instructorId).toBe(instructor.id);
	});

	it("o aluno é recusado", async () => {
		await expect(
			createTurma(db, student, { name: "Turma pirata" }),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});

	it("nome vazio é recusado", async () => {
		await expect(
			createTurma(db, instructor, { name: "   " }),
		).rejects.toBeInstanceOf(InvalidInputError);
	});

	it("só o instrutor da turma e o admin a editam", async () => {
		const created = await createTurma(db, instructor, { name: "Editável" });
		await expect(
			updateTurma(db, otherInstructor, created.id, { name: "Tomada" }),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await expect(
			updateTurma(db, student, created.id, { name: "Tomada" }),
		).rejects.toBeInstanceOf(AccessDeniedError);

		const byAdmin = await updateTurma(db, admin, created.id, {
			name: "Renomeada",
		});
		expect(byAdmin.name).toBe("Renomeada");
	});

	it("só o instrutor da turma e o admin a excluem", async () => {
		const created = await createTurma(db, instructor, { name: "Descartável" });
		await expect(
			deleteTurma(db, otherInstructor, created.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await deleteTurma(db, instructor, created.id);
		await expect(getTurma(db, instructor, created.id)).rejects.toBeInstanceOf(
			NotFoundError,
		);
	});

	it("id desconhecido ou malformado é turma que não existe", async () => {
		await expect(getTurma(db, instructor, randomUUID())).rejects.toBeInstanceOf(
			NotFoundError,
		);
		await expect(getTurma(db, instructor, "nao-e-uuid")).rejects.toBeInstanceOf(
			NotFoundError,
		);
	});

	it("o instrutor rebaixado perde o controle das turmas que criou", async () => {
		const demotable = await createTestUser(db, "instrutor", "Rebaixável");
		const created = await createTurma(db, demotable, { name: "Órfã" });
		const demoted: Actor = { id: demotable.id, role: "aluno" };
		await expect(
			updateTurma(db, demoted, created.id, { name: "Ainda minha" }),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await expect(listManagedTurmas(db, demoted)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
	});
});

describe("listagem e leitura de turmas", () => {
	it("o instrutor lista as próprias turmas, o admin lista todas", async () => {
		const mine = await createTurma(db, instructor, { name: "Lista A" });
		const theirs = await createTurma(db, otherInstructor, { name: "Lista B" });

		const ofInstructor = await listManagedTurmas(db, instructor);
		expect(ofInstructor.map((item) => item.id)).toContain(mine.id);
		expect(ofInstructor.map((item) => item.id)).not.toContain(theirs.id);

		const ofAdmin = await listManagedTurmas(db, admin);
		expect(ofAdmin.map((item) => item.id)).toEqual(
			expect.arrayContaining([mine.id, theirs.id]),
		);
	});

	it("o aluno não lista turmas gerenciadas", async () => {
		await expect(listManagedTurmas(db, student)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
	});

	it("o aluno só vê as turmas em que está matriculado", async () => {
		const inside = await createTurma(db, instructor, { name: "Dentro" });
		const outside = await createTurma(db, instructor, { name: "Fora" });
		await enroll(inside.id, student);

		const turmas = await listEnrolledTurmas(db, student);
		expect(turmas.map((item) => item.id)).toContain(inside.id);
		expect(turmas.map((item) => item.id)).not.toContain(outside.id);

		const detail = await getTurma(db, student, inside.id);
		expect(detail).toMatchObject({
			manageable: false,
			enrolled: true,
			studentCount: 1,
			instructorName: "Instrutora",
		});
		await expect(getTurma(db, student, outside.id)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
	});

	it("outro instrutor não abre uma turma que não é dele", async () => {
		const created = await createTurma(db, instructor, { name: "Fechada" });
		await expect(
			getTurma(db, otherInstructor, created.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});
});

describe("alunos da turma", () => {
	it("só quem gerencia a turma lista e remove alunos", async () => {
		const created = await createTurma(db, instructor, { name: "Com alunos" });
		await enroll(created.id, student);
		await enroll(created.id, otherStudent);

		await expect(
			listTurmaStudents(db, student, created.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await expect(
			listTurmaStudents(db, otherInstructor, created.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await expect(
			removeStudentFromTurma(db, student, created.id, otherStudent.id),
		).rejects.toBeInstanceOf(AccessDeniedError);

		const students = await listTurmaStudents(db, instructor, created.id);
		expect(students.map((item) => item.id).sort()).toEqual(
			[student.id, otherStudent.id].sort(),
		);

		await removeStudentFromTurma(db, instructor, created.id, otherStudent.id);
		await expect(getTurma(db, otherStudent, created.id)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
	});

	it("o aluno sai da turma, e só de uma em que está", async () => {
		const created = await createTurma(db, instructor, { name: "De saída" });
		await enroll(created.id, student);

		await expect(
			leaveTurma(db, otherStudent, created.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await leaveTurma(db, student, created.id);
		await expect(getTurma(db, student, created.id)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
	});
});

describe("convites", () => {
	it("deriva o estado de revogação, uso e validade", () => {
		const now = new Date("2026-06-01T12:00:00Z");
		const future = new Date("2026-06-02T12:00:00Z");
		const past = new Date("2026-05-31T12:00:00Z");
		const base = { expiresAt: future, revokedAt: null, uses: 0 };

		expect(inviteState({ ...base, kind: "link" }, now)).toBe("valid");
		expect(inviteState({ ...base, kind: "link", uses: 12 }, now)).toBe("valid");
		expect(inviteState({ ...base, kind: "email", uses: 1 }, now)).toBe("used");
		expect(inviteState({ ...base, kind: "link", expiresAt: past }, now)).toBe(
			"expired",
		);
		expect(inviteState({ ...base, kind: "link", expiresAt: now }, now)).toBe(
			"expired",
		);
		expect(inviteState({ ...base, kind: "link", revokedAt: past }, now)).toBe(
			"revoked",
		);
	});

	it("só quem gerencia a turma cria, lista e revoga convites", async () => {
		const created = await createTurma(db, instructor, { name: "Convites" });
		const { id } = await createLinkInvite(db, instructor, created.id);

		for (const intruder of [student, otherInstructor]) {
			await expect(
				createLinkInvite(db, intruder, created.id),
			).rejects.toBeInstanceOf(AccessDeniedError);
			await expect(
				inviteByEmail(intruder, created.id, ["a@teste.local"]),
			).rejects.toBeInstanceOf(AccessDeniedError);
			await expect(
				listInvites(db, intruder, created.id),
			).rejects.toBeInstanceOf(AccessDeniedError);
			await expect(
				revokeInvite(db, intruder, created.id, id),
			).rejects.toBeInstanceOf(AccessDeniedError);
		}

		const invites = await listInvites(db, admin, created.id);
		expect(invites).toHaveLength(1);
		expect(invites[0]).toMatchObject({ kind: "link", state: "valid" });
	});

	it("guarda só o hash do token", async () => {
		const created = await createTurma(db, instructor, { name: "Segredo" });
		const { id, token } = await createLinkInvite(db, instructor, created.id);
		const [record] = await db.select().from(invite).where(eq(invite.id, id));
		expect(record.tokenHash).not.toBe(token);
		expect(JSON.stringify(record)).not.toContain(token);
	});

	it("o convite por link matricula todo aluno que o abre", async () => {
		const created = await createTurma(db, instructor, { name: "Pelo link" });
		const { token } = await createLinkInvite(db, instructor, created.id);

		expect(await lookupInvite(db, token)).toMatchObject({
			state: "valid",
			turmaId: created.id,
			turmaName: "Pelo link",
			instructorName: "Instrutora",
		});

		expect(await acceptInvite(db, student, token)).toEqual({
			turmaId: created.id,
			alreadyEnrolled: false,
		});
		expect(await acceptInvite(db, otherStudent, token)).toEqual({
			turmaId: created.id,
			alreadyEnrolled: false,
		});
		// Abrir de novo não faz mal e não conta como outro uso.
		expect(await acceptInvite(db, student, token)).toEqual({
			turmaId: created.id,
			alreadyEnrolled: true,
		});

		const [summary] = await listInvites(db, instructor, created.id);
		expect(summary.uses).toBe(2);
	});

	it("o convite por e-mail se gasta no primeiro uso", async () => {
		const created = await createTurma(db, instructor, { name: "Por e-mail" });
		const [emailInvite] = await inviteByEmail(instructor, created.id, [
			`  ${student.email.toUpperCase()} `,
		]);
		expect(emailInvite.email).toBe(student.email);

		await acceptInvite(db, student, emailInvite.token);
		const error = await acceptInvite(db, otherStudent, emailInvite.token).catch(
			(reason) => reason,
		);
		expect(error).toBeInstanceOf(InvalidInviteError);
		expect(error.reason).toBe("used");
		expect((await lookupInvite(db, emailInvite.token))?.state).toBe("used");
	});

	it("o convite por e-mail só matricula a conta do endereço convidado", async () => {
		const created = await createTurma(db, instructor, { name: "Repassado" });
		const invited = await createTestUser(db, "aluno", "Convidada");
		await db
			.update(user)
			.set({ email: invited.email.toUpperCase() })
			.where(eq(user.id, invited.id));
		const [emailInvite] = await inviteByEmail(instructor, created.id, [
			invited.email,
		]);

		await expect(
			acceptInvite(db, otherStudent, emailInvite.token),
		).rejects.toBeInstanceOf(AccessDeniedError);
		expect(await listTurmaStudents(db, instructor, created.id)).toEqual([]);
		expect(await lookupInvite(db, emailInvite.token)).toMatchObject({
			state: "valid",
			email: invited.email,
		});

		// O endereço da conta difere do convidado só nas maiúsculas.
		await expect(acceptInvite(db, invited, emailInvite.token)).resolves.toEqual(
			{
				turmaId: created.id,
				alreadyEnrolled: false,
			},
		);
	});

	it("convidar o mesmo endereço de novo substitui o convite não usado", async () => {
		const created = await createTurma(db, instructor, { name: "Reenvio" });
		const [first] = await inviteByEmail(instructor, created.id, [
			student.email,
			student.email,
		]);
		const [second] = await inviteByEmail(instructor, created.id, [
			student.email,
		]);

		await expect(acceptInvite(db, student, first.token)).rejects.toMatchObject({
			reason: "revoked",
		});
		await expect(acceptInvite(db, student, second.token)).resolves.toEqual({
			turmaId: created.id,
			alreadyEnrolled: false,
		});
	});

	it("a falha de envio no meio do lote só cancela o que não foi entregue", async () => {
		const created = await createTurma(db, instructor, { name: "Lote" });
		const [ana, bia, caio] = ["ana", "bia", "caio"].map(
			(name) => `${name}-lote@teste.local`,
		);
		const [biaBefore, caioBefore] = await inviteByEmail(
			instructor,
			created.id,
			[bia, caio],
		);

		const attempted: string[] = [];
		const { sent, undelivered } = await sendEmailInvites(
			db,
			instructor,
			created.id,
			[ana, bia, caio],
			async (emailInvite) => {
				attempted.push(emailInvite.email as string);
				if (emailInvite.email === bia) throw new Error("provedor fora do ar");
			},
		);

		expect(attempted).toEqual([ana, bia]);
		expect(sent.map((emailInvite) => emailInvite.email)).toEqual([ana]);
		expect(undelivered).toEqual([bia, caio]);
		expect((await lookupInvite(db, sent[0].token))?.state).toBe("valid");
		expect((await lookupInvite(db, biaBefore.token))?.state).toBe("valid");
		expect((await lookupInvite(db, caioBefore.token))?.state).toBe("valid");

		const states = (await listInvites(db, instructor, created.id)).map(
			(summary) => `${summary.email} ${summary.state}`,
		);
		expect(states.sort()).toEqual(
			[
				`${ana} valid`,
				`${bia} revoked`,
				`${bia} valid`,
				`${caio} valid`,
			].sort(),
		);
	});

	it.each([
		{ order: "na ordem em que começaram", firstToFinish: 0 },
		{ order: "na ordem inversa", firstToFinish: 1 },
	])(
		"dois envios sobrepostos ao mesmo endereço, entregues $order, deixam o mais novo valendo",
		async ({ firstToFinish }) => {
			const created = await createTurma(db, instructor, {
				name: "Sobrepostos",
			});
			const address = "sobreposta@teste.local";

			const start = () => {
				let release = () => {};
				const released = new Promise<void>((resolve) => {
					release = resolve;
				});
				let reached = () => {};
				const waiting = new Promise<void>((resolve) => {
					reached = resolve;
				});
				const result = sendEmailInvites(
					db,
					instructor,
					created.id,
					[address],
					async () => {
						reached();
						await released;
					},
				);
				return { release, waiting, result };
			};

			const calls = [start()];
			await calls[0].waiting;
			calls.push(start());
			await calls[1].waiting;

			calls[firstToFinish].release();
			await calls[firstToFinish].result;
			calls[1 - firstToFinish].release();
			const [older, newer] = await Promise.all(
				calls.map(async (call) => (await call.result).sent[0]),
			);

			expect((await lookupInvite(db, older.token))?.state).toBe("revoked");
			expect((await lookupInvite(db, newer.token))?.state).toBe("valid");
		},
	);

	it("recusa lista de endereços malformada, vazia ou grande demais", async () => {
		const created = await createTurma(db, instructor, { name: "Listas" });
		await expect(
			inviteByEmail(instructor, created.id, ["nao-e-email"]),
		).rejects.toBeInstanceOf(InvalidInputError);
		await expect(
			inviteByEmail(instructor, created.id, []),
		).rejects.toBeInstanceOf(InvalidInputError);
		await expect(
			inviteByEmail(
				instructor,
				created.id,
				Array.from({ length: 51 }, (_, i) => `a${i}@teste.local`),
			),
		).rejects.toBeInstanceOf(InvalidInputError);
	});

	it("convite revogado deixa de funcionar", async () => {
		const created = await createTurma(db, instructor, { name: "Revogado" });
		const { id, token } = await createLinkInvite(db, instructor, created.id);
		await revokeInvite(db, instructor, created.id, id);

		await expect(acceptInvite(db, student, token)).rejects.toMatchObject({
			reason: "revoked",
		});
		await expect(
			revokeInvite(db, instructor, created.id, id),
		).rejects.toBeInstanceOf(NotFoundError);
	});

	it("um convite não pode ser revogado por meio de outra turma", async () => {
		const target = await createTurma(db, instructor, { name: "Alvo" });
		const { id, token } = await createLinkInvite(db, instructor, target.id);
		const theirs = await createTurma(db, otherInstructor, { name: "Do outro" });

		await expect(
			revokeInvite(db, otherInstructor, theirs.id, id),
		).rejects.toBeInstanceOf(NotFoundError);
		expect((await lookupInvite(db, token))?.state).toBe("valid");
	});

	it("convite expirado deixa de funcionar", async () => {
		const created = await createTurma(db, instructor, { name: "Expirado" });
		const { id, token } = await createLinkInvite(db, instructor, created.id);
		await db
			.update(invite)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.where(eq(invite.id, id));

		await expect(acceptInvite(db, student, token)).rejects.toMatchObject({
			reason: "expired",
		});
	});

	it("token desconhecido é recusado sem revelar nada", async () => {
		expect(await lookupInvite(db, "nao-existe")).toBeNull();
		await expect(acceptInvite(db, student, "nao-existe")).rejects.toMatchObject(
			{ reason: "unknown" },
		);
	});

	it("o instrutor da turma não se matricula nela", async () => {
		const created = await createTurma(db, instructor, { name: "Própria" });
		const { token } = await createLinkInvite(db, instructor, created.id);
		await expect(acceptInvite(db, instructor, token)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
	});
});

describe("integridade referencial", () => {
	it("excluir a turma remove matrículas e convites", async () => {
		const created = await createTurma(db, instructor, { name: "Cascata" });
		await enroll(created.id, student);
		await deleteTurma(db, instructor, created.id);

		expect(
			await db
				.select()
				.from(enrollment)
				.where(eq(enrollment.turmaId, created.id)),
		).toHaveLength(0);
		expect(
			await db.select().from(invite).where(eq(invite.turmaId, created.id)),
		).toHaveLength(0);
	});

	it("o instrutor que ainda conduz uma turma não pode ser excluído", async () => {
		const owner = await createTestUser(db, "instrutor", "Dono");
		const created = await createTurma(db, owner, { name: "Presa" });
		await expect(
			db.delete(user).where(eq(user.id, owner.id)),
		).rejects.toThrow();
		expect(
			await db.select().from(turma).where(eq(turma.id, created.id)),
		).toHaveLength(1);
	});

	it("o banco recusa papel fora do conjunto conhecido", async () => {
		await expect(
			db
				.update(user)
				.set({ role: "admin,aluno" })
				.where(eq(user.id, student.id)),
		).rejects.toThrow();
	});
});
