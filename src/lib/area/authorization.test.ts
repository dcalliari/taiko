import { describe, expect, it } from "vitest";
import {
	type Actor,
	canAcceptInvite,
	canBrowseLibrary,
	canChangeUserAccess,
	canCreateFichario,
	canCreateTurma,
	canLeaveTurma,
	canManageFichario,
	canManageTurma,
	canManageUsers,
	canPublishFicharioToTurma,
	canTrackProgress,
	canUnpublishFicharioFromTurma,
	canViewFicha,
	canViewFichario,
	canViewTurma,
	canViewTurmaProgress,
	isInviteAddressee,
	isStaff,
} from "./authorization";
import { normalizeRole } from "./roles";

const admin: Actor = { id: "admin-1", role: "admin" };
const instructor: Actor = { id: "instrutor-1", role: "instrutor" };
const otherInstructor: Actor = { id: "instrutor-2", role: "instrutor" };
const student: Actor = { id: "aluno-1", role: "aluno" };
// Continua sendo o dono no registro de turmas e fichários, mas já não é instrutor.
const demotedInstructor: Actor = { id: "instrutor-1", role: "aluno" };

const turma = { instructorId: instructor.id };
const fichario = { ownerId: instructor.id };

describe("normalizeRole", () => {
	it("mantém os papéis conhecidos", () => {
		expect(normalizeRole("aluno")).toBe("aluno");
		expect(normalizeRole("instrutor")).toBe("instrutor");
		expect(normalizeRole("admin")).toBe("admin");
	});

	it("reduz qualquer outra coisa ao papel de menor privilégio", () => {
		for (const value of [
			null,
			undefined,
			"",
			"ADMIN",
			"admin,aluno",
			"user",
			1,
		]) {
			expect(normalizeRole(value)).toBe("aluno");
		}
	});
});

describe("usuários e papéis", () => {
	it("só o admin gerencia usuários", () => {
		expect(canManageUsers(admin)).toBe(true);
		expect(canManageUsers(instructor)).toBe(false);
		expect(canManageUsers(student)).toBe(false);
	});

	it("o admin muda o acesso de outros usuários", () => {
		expect(canChangeUserAccess(admin, { id: student.id })).toBe(true);
		expect(canChangeUserAccess(admin, { id: "admin-2" })).toBe(true);
	});

	it("o admin nunca muda o próprio acesso", () => {
		expect(canChangeUserAccess(admin, { id: admin.id })).toBe(false);
	});

	it("ninguém mais muda o acesso de alguém, nem o próprio", () => {
		expect(canChangeUserAccess(instructor, { id: student.id })).toBe(false);
		expect(canChangeUserAccess(student, { id: student.id })).toBe(false);
		expect(canChangeUserAccess(student, { id: admin.id })).toBe(false);
	});

	it("instrutores e admins formam a equipe", () => {
		expect(isStaff(admin)).toBe(true);
		expect(isStaff(instructor)).toBe(true);
		expect(isStaff(student)).toBe(false);
	});
});

describe("turmas", () => {
	it("a equipe cria turmas, o aluno não", () => {
		expect(canCreateTurma(admin)).toBe(true);
		expect(canCreateTurma(instructor)).toBe(true);
		expect(canCreateTurma(student)).toBe(false);
	});

	it("o instrutor da turma e o admin a gerenciam", () => {
		expect(canManageTurma(instructor, turma)).toBe(true);
		expect(canManageTurma(admin, turma)).toBe(true);
	});

	it("outro instrutor não a gerencia", () => {
		expect(canManageTurma(otherInstructor, turma)).toBe(false);
	});

	it("o aluno não a gerencia", () => {
		expect(canManageTurma(student, turma)).toBe(false);
	});

	it("o dono rebaixado perde o controle", () => {
		expect(canManageTurma(demotedInstructor, turma)).toBe(false);
	});

	it("o aluno matriculado vê a turma, quem está de fora não", () => {
		expect(canViewTurma(student, turma, { enrolled: true })).toBe(true);
		expect(canViewTurma(student, turma, { enrolled: false })).toBe(false);
		expect(canViewTurma(otherInstructor, turma, { enrolled: false })).toBe(
			false,
		);
	});

	it("o instrutor matriculado na turma de um colega a vê como aluno", () => {
		expect(canViewTurma(otherInstructor, turma, { enrolled: true })).toBe(true);
		expect(canManageTurma(otherInstructor, turma)).toBe(false);
	});

	it("qualquer um aceita o convite, menos o instrutor da turma", () => {
		expect(canAcceptInvite(student, turma)).toBe(true);
		expect(canAcceptInvite(otherInstructor, turma)).toBe(true);
		expect(canAcceptInvite(admin, turma)).toBe(true);
		expect(canAcceptInvite(instructor, turma)).toBe(false);
	});

	it("o convite por e-mail é só da conta com o endereço convidado", () => {
		const addressed = { email: "ana@teste.local" };
		expect(isInviteAddressee(addressed, { email: "ana@teste.local" })).toBe(
			true,
		);
		expect(isInviteAddressee(addressed, { email: "Ana@Teste.Local" })).toBe(
			true,
		);
		expect(isInviteAddressee(addressed, { email: "beto@teste.local" })).toBe(
			false,
		);
		expect(
			isInviteAddressee({ email: null }, { email: "beto@teste.local" }),
		).toBe(true);
	});

	it("só quem está matriculado sai da turma", () => {
		expect(canLeaveTurma({ enrolled: true })).toBe(true);
		expect(canLeaveTurma({ enrolled: false })).toBe(false);
	});

	it("o progresso da turma é visível para quem a gerencia", () => {
		expect(canViewTurmaProgress(instructor, turma)).toBe(true);
		expect(canViewTurmaProgress(admin, turma)).toBe(true);
		expect(canViewTurmaProgress(otherInstructor, turma)).toBe(false);
		expect(canViewTurmaProgress(student, turma)).toBe(false);
	});
});

describe("fichários", () => {
	it("a equipe cria fichários, o aluno não", () => {
		expect(canCreateFichario(admin)).toBe(true);
		expect(canCreateFichario(instructor)).toBe(true);
		expect(canCreateFichario(student)).toBe(false);
	});

	it("o dono e o admin gerenciam o fichário", () => {
		expect(canManageFichario(instructor, fichario)).toBe(true);
		expect(canManageFichario(admin, fichario)).toBe(true);
	});

	it("outro instrutor, o aluno e o dono rebaixado não gerenciam", () => {
		expect(canManageFichario(otherInstructor, fichario)).toBe(false);
		expect(canManageFichario(student, fichario)).toBe(false);
		expect(canManageFichario(demotedInstructor, fichario)).toBe(false);
	});

	it("a biblioteca é aberta à equipe e fechada ao aluno", () => {
		expect(canBrowseLibrary(admin)).toBe(true);
		expect(canBrowseLibrary(otherInstructor)).toBe(true);
		expect(canBrowseLibrary(student)).toBe(false);
	});

	it("o aluno só vê o fichário publicado em uma turma sua", () => {
		expect(canViewFichario(student, fichario, { publishedToActor: true })).toBe(
			true,
		);
		expect(
			canViewFichario(student, fichario, { publishedToActor: false }),
		).toBe(false);
	});

	it("qualquer instrutor vê qualquer fichário", () => {
		expect(
			canViewFichario(otherInstructor, fichario, { publishedToActor: false }),
		).toBe(true);
	});

	it("o dono rebaixado precisa da publicação como qualquer aluno", () => {
		expect(
			canViewFichario(demotedInstructor, fichario, {
				publishedToActor: false,
			}),
		).toBe(false);
	});
});

describe("fichas", () => {
	it("quem gerencia o fichário vê rascunhos", () => {
		const draft = { publishedToActor: false, hasPublishedVersion: false };
		expect(canViewFicha(instructor, fichario, draft)).toBe(true);
		expect(canViewFicha(admin, fichario, draft)).toBe(true);
	});

	it("outro instrutor só vê fichas com versão publicada", () => {
		expect(
			canViewFicha(otherInstructor, fichario, {
				publishedToActor: false,
				hasPublishedVersion: true,
			}),
		).toBe(true);
		expect(
			canViewFicha(otherInstructor, fichario, {
				publishedToActor: false,
				hasPublishedVersion: false,
			}),
		).toBe(false);
	});

	it("o aluno precisa da publicação na turma e de uma versão publicada", () => {
		expect(
			canViewFicha(student, fichario, {
				publishedToActor: true,
				hasPublishedVersion: true,
			}),
		).toBe(true);
		expect(
			canViewFicha(student, fichario, {
				publishedToActor: true,
				hasPublishedVersion: false,
			}),
		).toBe(false);
		expect(
			canViewFicha(student, fichario, {
				publishedToActor: false,
				hasPublishedVersion: true,
			}),
		).toBe(false);
	});
});

describe("publicação de fichário em turma", () => {
	it("o instrutor publica na própria turma, até o fichário de um colega", () => {
		expect(canPublishFicharioToTurma(instructor, turma)).toBe(true);
	});

	it("o admin publica em qualquer turma", () => {
		expect(canPublishFicharioToTurma(admin, turma)).toBe(true);
	});

	it("ninguém publica em turma que não gerencia", () => {
		expect(canPublishFicharioToTurma(otherInstructor, turma)).toBe(false);
		expect(canPublishFicharioToTurma(student, turma)).toBe(false);
		expect(canPublishFicharioToTurma(demotedInstructor, turma)).toBe(false);
	});

	it("o instrutor da turma ou o dono do fichário retira a publicação", () => {
		const colleaguesFichario = { ownerId: otherInstructor.id };
		expect(
			canUnpublishFicharioFromTurma(instructor, colleaguesFichario, turma),
		).toBe(true);
		expect(
			canUnpublishFicharioFromTurma(otherInstructor, colleaguesFichario, turma),
		).toBe(true);
		expect(
			canUnpublishFicharioFromTurma(admin, colleaguesFichario, turma),
		).toBe(true);
	});

	it("um instrutor sem relação e o aluno não retiram", () => {
		const third: Actor = { id: "instrutor-3", role: "instrutor" };
		expect(canUnpublishFicharioFromTurma(third, fichario, turma)).toBe(false);
		expect(canUnpublishFicharioFromTurma(student, fichario, turma)).toBe(false);
	});
});

describe("progresso", () => {
	it("é marcado em ficha publicada de uma turma em que se está matriculado", () => {
		expect(
			canTrackProgress({ publishedToActor: true, hasPublishedVersion: true }),
		).toBe(true);
	});

	it("é recusado sem a publicação ou sem versão publicada", () => {
		expect(
			canTrackProgress({ publishedToActor: false, hasPublishedVersion: true }),
		).toBe(false);
		expect(
			canTrackProgress({ publishedToActor: true, hasPublishedVersion: false }),
		).toBe(false);
	});
});
