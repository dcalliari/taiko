import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db";
import { ficha, fichaVersion, progress, user } from "@/db/schema";
import { createTestDatabase } from "@/db/testing";
import { miyake as miyakeSong } from "@/lib/notacao/musicas";
import type { Actor } from "./authorization";
import { AccessDeniedError, InvalidInputError, NotFoundError } from "./errors";
import {
	contentToSource,
	type FichaContent,
	sourceToContent,
} from "./ficha-content";
import {
	createFichario,
	deleteFichario,
	getFichario,
	listFicharioPublications,
	listFicharios,
	listTurmaFicharios,
	publishFicharioToTurma,
	unpublishFicharioFromTurma,
	updateFichario,
} from "./ficharios";
import {
	createFicha,
	deleteFicha,
	duplicateFicha,
	getFichaForEditing,
	getPublishedFicha,
	getVersion,
	listVersions,
	moveFicha,
	publishVersion,
	reorderFichas,
	restoreVersion,
	saveDraft,
} from "./fichas";
import { acceptInvite, createLinkInvite } from "./invites";
import { getTurmaProgress, markProgress } from "./progress";
import { createTestUser } from "./testing";
import { createTurma, leaveTurma } from "./turmas";

let db: Database;
let close: () => Promise<void>;
let admin: Actor;
let instructor: Actor;
let otherInstructor: Actor;
let student: Actor;
let outsider: Actor;

beforeAll(async () => {
	({ db, close } = await createTestDatabase());
	admin = await createTestUser(db, "admin", "Admin");
	instructor = await createTestUser(db, "instrutor", "Instrutora");
	otherInstructor = await createTestUser(db, "instrutor", "Outro instrutor");
	student = await createTestUser(db, "aluno", "Aluna");
	outsider = await createTestUser(db, "aluno", "Aluno de fora");
});

afterAll(async () => {
	await close();
});

/** Uma ficha mínima no formato do motor de notação: uma seção, uma frase. */
function song(title: string, phrase = "DON KON DON KON"): FichaContent {
	const parsed = sourceToContent(`título: ${title}\n\n[A]\n1: ${phrase}\n`);
	if (!parsed.ok) {
		throw new Error(parsed.issues.map((issue) => issue.message).join("; "));
	}
	return parsed.content;
}

/**
 * Um fichário da instrutora com uma ficha publicada (Miyake) e um rascunho
 * (Buchi Awase), publicado em uma turma dela em que a aluna está matriculada.
 */
async function buildScenario() {
	const binder = await createFichario(db, instructor, { title: "Repertório" });
	const miyake = await createFicha(db, instructor, binder.id, {
		title: "Miyake",
	});
	await saveDraft(db, instructor, miyake.id, song("Miyake"));
	await publishVersion(db, instructor, miyake.id);
	const draft = await createFicha(db, instructor, binder.id, {
		title: "Buchi Awase",
	});

	const oficina = await createTurma(db, instructor, { name: "Oficina" });
	const { token } = await createLinkInvite(db, instructor, oficina.id);
	await acceptInvite(db, student, token);
	await publishFicharioToTurma(db, instructor, binder.id, oficina.id);

	return { binder, miyake, draft, oficina };
}

describe("conteúdo da ficha", () => {
	it("vai e volta entre o modelo e o texto do editor", () => {
		for (const content of [song("Miyake", "DONKON (HA!) >DON _"), miyakeSong]) {
			expect(sourceToContent(contentToSource(content))).toEqual({
				ok: true,
				content,
				warnings: [],
			});
		}
	});

	it("aponta a linha de cada problema do texto", () => {
		const result = sourceToContent(
			"título: Miyake\n\n[A]\n1: DON:x\n\nsequência: A > B\n",
		);
		expect(result).toEqual({
			ok: false,
			issues: [
				expect.objectContaining({ line: 4 }),
				expect.objectContaining({
					line: 6,
					message: 'a sequência cita a seção "B", que não existe (seções: A)',
				}),
			],
		});
	});

	it("explica quando falta o título", () => {
		for (const source of ["", "DON KON", "bpm: 100\n\n[A]\n1: DON"]) {
			const result = sourceToContent(source);
			expect(result.ok).toBe(false);
			if (!result.ok) {
				expect(result.issues.map((issue) => issue.message)).toContain(
					"falta o título (título: nome da música)",
				);
			}
		}
	});

	it("avisa de uma sílaba desconhecida sem impedir de salvar", () => {
		const result = sourceToContent("título: Nova\n\n[A]\n1: DON BLA\n");
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.warnings).toEqual([
				expect.objectContaining({
					line: 4,
					message: expect.stringContaining('"bla"'),
				}),
			]);
		}
	});

	it("recusa título e ficha grandes demais", () => {
		const longTitle = sourceToContent(`título: ${"x".repeat(201)}\n`);
		expect(longTitle).toMatchObject({
			ok: false,
			issues: [{ message: "o título não pode passar de 200 caracteres" }],
		});

		const longSheet = sourceToContent(
			`título: Longa\n\n[A]\n${"1: DON KON DON KON\n".repeat(3000)}`,
		);
		expect(longSheet).toMatchObject({
			ok: false,
			issues: [{ message: "a ficha não pode passar de 50000 caracteres" }],
		});
	});
});

describe("criação e edição de fichários", () => {
	it("o instrutor cria o fichário e vira o dono", async () => {
		const created = await createFichario(db, instructor, {
			title: " Iniciantes ",
			description: "Primeiras músicas",
		});
		expect(created).toMatchObject({
			title: "Iniciantes",
			description: "Primeiras músicas",
			ownerId: instructor.id,
		});
	});

	it("o aluno é recusado", async () => {
		await expect(
			createFichario(db, student, { title: "Meu fichário" }),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});

	it("só o dono e o admin editam ou excluem", async () => {
		const created = await createFichario(db, instructor, {
			title: "Protegido",
		});
		for (const intruder of [otherInstructor, student]) {
			await expect(
				updateFichario(db, intruder, created.id, { title: "Tomado" }),
			).rejects.toBeInstanceOf(AccessDeniedError);
			await expect(
				deleteFichario(db, intruder, created.id),
			).rejects.toBeInstanceOf(AccessDeniedError);
		}
		expect(
			(await updateFichario(db, admin, created.id, { title: "Do grupo" }))
				.title,
		).toBe("Do grupo");
		await deleteFichario(db, instructor, created.id);
		await expect(
			getFichario(db, instructor, created.id),
		).rejects.toBeInstanceOf(NotFoundError);
	});
});

describe("biblioteca compartilhada", () => {
	it("a equipe lista todos os fichários e sabe quais gerencia", async () => {
		const { binder } = await buildScenario();

		const ofOwner = (await listFicharios(db, instructor)).find(
			(item) => item.id === binder.id,
		);
		expect(ofOwner).toMatchObject({
			manageable: true,
			publishedCount: 1,
			fichaCount: 2,
			ownerName: "Instrutora",
		});

		const ofColleague = (await listFicharios(db, otherInstructor)).find(
			(item) => item.id === binder.id,
		);
		// A contagem de rascunhos é privada de quem gerencia o fichário.
		expect(ofColleague).toMatchObject({
			manageable: false,
			publishedCount: 1,
			fichaCount: null,
		});

		const ofAdmin = (await listFicharios(db, admin)).find(
			(item) => item.id === binder.id,
		);
		expect(ofAdmin?.manageable).toBe(true);
	});

	it("o aluno não navega pela biblioteca", async () => {
		await expect(listFicharios(db, student)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
	});

	it("o dono vê rascunhos, o colega só o que está publicado", async () => {
		const { binder, miyake, draft } = await buildScenario();

		const ofOwner = await getFichario(db, instructor, binder.id);
		expect(ofOwner.manageable).toBe(true);
		expect(ofOwner.fichas.map((item) => item.id)).toEqual([
			miyake.id,
			draft.id,
		]);
		expect(ofOwner.fichas[0]).toMatchObject({
			currentVersion: 1,
			hasUnpublishedChanges: false,
		});
		expect(ofOwner.fichas[1]).toMatchObject({
			currentVersion: 0,
			hasUnpublishedChanges: true,
		});

		const ofColleague = await getFichario(db, otherInstructor, binder.id);
		expect(ofColleague.manageable).toBe(false);
		expect(ofColleague.fichas.map((item) => item.id)).toEqual([miyake.id]);
	});

	it("o título novo de um rascunho não vaza para os leitores", async () => {
		const { binder, miyake } = await buildScenario();
		await saveDraft(
			db,
			instructor,
			miyake.id,
			song("Miyake (arranjo secreto)", "DON"),
		);

		const ofColleague = await getFichario(db, otherInstructor, binder.id);
		expect(ofColleague.fichas[0].title).toBe("Miyake");
		expect(ofColleague.fichas[0].hasUnpublishedChanges).toBe(false);

		const ofOwner = await getFichario(db, instructor, binder.id);
		expect(ofOwner.fichas[0]).toMatchObject({
			title: "Miyake (arranjo secreto)",
			hasUnpublishedChanges: true,
		});
	});
});

describe("publicação em turmas", () => {
	it("o aluno só chega ao fichário por uma turma que frequenta", async () => {
		const { binder, miyake, oficina } = await buildScenario();

		const ofStudent = await getFichario(db, student, binder.id);
		expect(ofStudent).toMatchObject({
			manageable: false,
			publishedToActor: true,
		});
		expect(ofStudent.fichas.map((item) => item.id)).toEqual([miyake.id]);

		await expect(getFichario(db, outsider, binder.id)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
		await expect(
			listTurmaFicharios(db, outsider, oficina.id),
		).rejects.toBeInstanceOf(AccessDeniedError);

		const ofTurma = await listTurmaFicharios(db, student, oficina.id);
		expect(ofTurma).toHaveLength(1);
		expect(ofTurma[0]).toMatchObject({
			id: binder.id,
			publishedCount: 1,
			learnedCount: 0,
		});
	});

	it("retirar a publicação fecha o fichário para o aluno", async () => {
		const { binder, miyake, oficina } = await buildScenario();
		await unpublishFicharioFromTurma(db, instructor, binder.id, oficina.id);

		await expect(getFichario(db, student, binder.id)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
		await expect(
			getPublishedFicha(db, student, miyake.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});

	it("sair da turma também fecha", async () => {
		const { binder, oficina } = await buildScenario();
		const visitor = await createTestUser(db, "aluno", "Visitante");
		const { token } = await createLinkInvite(db, instructor, oficina.id);
		await acceptInvite(db, visitor, token);
		await expect(getFichario(db, visitor, binder.id)).resolves.toBeDefined();

		await leaveTurma(db, visitor, oficina.id);
		await expect(getFichario(db, visitor, binder.id)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
	});

	it("o instrutor publica o fichário de um colega na própria turma", async () => {
		const { binder } = await buildScenario();
		const colleaguesTurma = await createTurma(db, otherInstructor, {
			name: "Intermediário",
		});
		await publishFicharioToTurma(
			db,
			otherInstructor,
			binder.id,
			colleaguesTurma.id,
		);
		// Publicar duas vezes não faz nada, e não é erro.
		await publishFicharioToTurma(
			db,
			otherInstructor,
			binder.id,
			colleaguesTurma.id,
		);
		expect(
			await listTurmaFicharios(db, otherInstructor, colleaguesTurma.id),
		).toHaveLength(1);
	});

	it("ninguém publica em turma que não gerencia", async () => {
		const { binder, oficina } = await buildScenario();
		const mine = await createFichario(db, otherInstructor, {
			title: "Do colega",
		});
		await expect(
			publishFicharioToTurma(db, otherInstructor, mine.id, oficina.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await expect(
			publishFicharioToTurma(db, student, binder.id, oficina.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});

	it("o instrutor da turma ou o dono do fichário retira, e mais ninguém", async () => {
		const { binder } = await buildScenario();
		const colleaguesTurma = await createTurma(db, otherInstructor, {
			name: "Do colega",
		});
		await publishFicharioToTurma(
			db,
			otherInstructor,
			binder.id,
			colleaguesTurma.id,
		);
		const third = await createTestUser(db, "instrutor", "Terceiro");

		await expect(
			unpublishFicharioFromTurma(db, third, binder.id, colleaguesTurma.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await expect(
			unpublishFicharioFromTurma(db, student, binder.id, colleaguesTurma.id),
		).rejects.toBeInstanceOf(AccessDeniedError);

		// A dona do material o retira de uma turma que ela não conduz.
		await unpublishFicharioFromTurma(
			db,
			instructor,
			binder.id,
			colleaguesTurma.id,
		);
		expect(
			await listTurmaFicharios(db, otherInstructor, colleaguesTurma.id),
		).toHaveLength(0);
	});

	it("lista onde o fichário está ou pode ser publicado, por quem pergunta", async () => {
		const { binder, oficina } = await buildScenario();
		const colleaguesTurma = await createTurma(db, otherInstructor, {
			name: "Do colega",
		});
		await publishFicharioToTurma(
			db,
			otherInstructor,
			binder.id,
			colleaguesTurma.id,
		);

		const ofOwner = await listFicharioPublications(db, instructor, binder.id);
		expect(ofOwner.find((item) => item.turmaId === oficina.id)).toMatchObject({
			published: true,
			turmaManageable: true,
		});
		// Ela não conduz aquela turma, mas a turma carrega o material dela.
		expect(
			ofOwner.find((item) => item.turmaId === colleaguesTurma.id),
		).toMatchObject({ published: true, turmaManageable: false });

		const ofColleague = await listFicharioPublications(
			db,
			otherInstructor,
			binder.id,
		);
		expect(ofColleague.map((item) => item.turmaId)).toContain(
			colleaguesTurma.id,
		);
		expect(ofColleague.map((item) => item.turmaId)).not.toContain(oficina.id);

		await expect(
			listFicharioPublications(db, student, binder.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});
});

describe("fichas: criação", () => {
	it("nasce em branco, só com o título", async () => {
		const { binder } = await buildScenario();
		const created = await createFicha(db, instructor, binder.id, {
			title: " Nova ",
		});
		expect(created).toMatchObject({ title: "Nova", currentVersion: 0 });
		expect(contentToSource(created.draft)).toBe("título: Nova\nbpm: 100\n");
	});

	it("pode partir de uma música que o motor de notação já traz", async () => {
		const { binder } = await buildScenario();
		const created = await createFicha(db, instructor, binder.id, {
			title: "Miyake da oficina",
			template: "miyake",
		});
		expect(created.title).toBe("Miyake da oficina");
		expect(created.draft).toEqual({
			...miyakeSong,
			title: "Miyake da oficina",
		});
	});

	it("recusa um modelo desconhecido", async () => {
		const { binder } = await buildScenario();
		await expect(
			createFicha(db, instructor, binder.id, {
				title: "Nova",
				template: "inexistente",
			}),
		).rejects.toBeInstanceOf(InvalidInputError);
	});
});

describe("fichas: rascunho e versões", () => {
	it("só quem gerencia o fichário cria, edita e exclui fichas", async () => {
		const { binder, miyake } = await buildScenario();
		for (const intruder of [otherInstructor, student]) {
			const denied = (attempt: Promise<unknown>) =>
				expect(attempt).rejects.toBeInstanceOf(AccessDeniedError);
			await denied(createFicha(db, intruder, binder.id, { title: "Intrusa" }));
			await denied(saveDraft(db, intruder, miyake.id, song("X")));
			await denied(publishVersion(db, intruder, miyake.id));
			await denied(getFichaForEditing(db, intruder, miyake.id));
			await denied(listVersions(db, intruder, miyake.id));
			await denied(getVersion(db, intruder, miyake.id, 1));
			await denied(restoreVersion(db, intruder, miyake.id, 1));
			await denied(deleteFicha(db, intruder, miyake.id));
		}
	});

	it("conteúdo fora do modelo da ficha é recusado", async () => {
		const { miyake } = await buildScenario();
		for (const invalid of [
			null,
			"título: Miyake",
			{ title: "Só o título" },
			{ ...song("Miyake"), title: "" },
			{ ...song("Miyake"), bpm: 9999 },
			{ ...song("Miyake"), title: "x".repeat(201) },
			{ ...song("Miyake"), sequence: [{ sections: ["B"], repeat: 1 }] },
		]) {
			await expect(
				saveDraft(db, instructor, miyake.id, invalid),
			).rejects.toBeInstanceOf(InvalidInputError);
		}
	});

	it("o que não faz parte do modelo não é guardado", async () => {
		const { miyake } = await buildScenario();
		const saved = await saveDraft(db, instructor, miyake.id, {
			...song("Miyake", "DON"),
			intruso: true,
		});
		expect(saved.draft).toEqual(song("Miyake", "DON"));
	});

	it("os leitores ficam na versão publicada enquanto o rascunho avança", async () => {
		const { miyake } = await buildScenario();
		await saveDraft(db, instructor, miyake.id, song("Miyake", "DON KON (HA!)"));

		const editing = await getFichaForEditing(db, instructor, miyake.id);
		expect(editing).toMatchObject({
			currentVersion: 1,
			hasUnpublishedChanges: true,
		});
		expect(editing.draft).toEqual(song("Miyake", "DON KON (HA!)"));

		const read = await getPublishedFicha(db, student, miyake.id);
		expect(read).toMatchObject({
			version: 1,
			manageable: false,
			canTrackProgress: true,
			progress: null,
		});
		expect(read.content).toEqual(song("Miyake"));

		await publishVersion(db, instructor, miyake.id, { note: "Com kakegoe" });
		const reread = await getPublishedFicha(db, student, miyake.id);
		expect(reread.version).toBe(2);
		expect(reread.content).toEqual(song("Miyake", "DON KON (HA!)"));
	});

	it("publicar sem alterações é recusado", async () => {
		const { miyake } = await buildScenario();
		await expect(
			publishVersion(db, instructor, miyake.id),
		).rejects.toMatchObject({ reason: "no_changes" });
	});

	it("guarda o histórico e restaura uma versão antiga como rascunho", async () => {
		const { miyake } = await buildScenario();
		await saveDraft(db, instructor, miyake.id, song("Miyake II", "DON DON"));
		await publishVersion(db, instructor, miyake.id, { note: "Segunda" });

		const versions = await listVersions(db, instructor, miyake.id);
		expect(versions.map((item) => item.number)).toEqual([2, 1]);
		expect(versions[0]).toMatchObject({
			title: "Miyake II",
			note: "Segunda",
			authorName: "Instrutora",
		});

		const first = await getVersion(db, instructor, miyake.id, 1);
		expect(first.content).toEqual(song("Miyake"));
		await expect(
			getVersion(db, instructor, miyake.id, 99),
		).rejects.toBeInstanceOf(NotFoundError);

		const restored = await restoreVersion(db, instructor, miyake.id, 1);
		expect(restored.title).toBe("Miyake");
		expect(restored.draft).toEqual(song("Miyake"));
		// Restaurar muda só o rascunho: os leitores continuam na versão 2.
		expect((await getPublishedFicha(db, student, miyake.id)).version).toBe(2);

		await publishVersion(db, instructor, miyake.id);
		expect((await getPublishedFicha(db, student, miyake.id)).version).toBe(3);
	});

	it("numera as versões sem buraco nem repetição sob concorrência", async () => {
		const { miyake } = await buildScenario();
		await saveDraft(db, instructor, miyake.id, song("Miyake", "DON"));
		const results = await Promise.allSettled([
			publishVersion(db, instructor, miyake.id),
			publishVersion(db, instructor, miyake.id),
		]);
		expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(
			1,
		);
		const versions = await listVersions(db, instructor, miyake.id);
		expect(versions.map((item) => item.number)).toEqual([2, 1]);
	});

	it("o rascunho nunca chega a um leitor", async () => {
		const { draft } = await buildScenario();
		for (const reader of [student, otherInstructor, outsider]) {
			await expect(
				getPublishedFicha(db, reader, draft.id),
			).rejects.toBeInstanceOf(AccessDeniedError);
		}
		// A dona entra, só não há nada publicado para mostrar.
		await expect(
			getPublishedFicha(db, instructor, draft.id),
		).rejects.toMatchObject({ reason: "no_published_version" });
	});

	it("o aluno de fora da turma não lê uma ficha publicada", async () => {
		const { miyake } = await buildScenario();
		await expect(
			getPublishedFicha(db, outsider, miyake.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});

	it("id de ficha desconhecido ou malformado não existe", async () => {
		await expect(
			getPublishedFicha(db, instructor, randomUUID()),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			getPublishedFicha(db, instructor, "1; drop table ficha"),
		).rejects.toBeInstanceOf(NotFoundError);
	});
});

describe("fichas: organização", () => {
	it("o dono duplica a ficha a partir do rascunho, sem publicação", async () => {
		const { binder, miyake } = await buildScenario();
		await saveDraft(db, instructor, miyake.id, song("Miyake", "KA KA"));
		const copy = await duplicateFicha(db, instructor, miyake.id, {
			title: "Miyake (cópia)",
			targetFicharioId: binder.id,
		});
		expect(copy).toMatchObject({
			title: "Miyake (cópia)",
			currentVersion: 0,
			ficharioId: binder.id,
		});
		expect(copy.draft).toEqual(song("Miyake (cópia)", "KA KA"));
	});

	it("o colega duplica a partir da versão publicada, nunca do rascunho", async () => {
		const { miyake, draft } = await buildScenario();
		await saveDraft(db, instructor, miyake.id, song("Miyake", "KA"));
		const colleagues = await createFichario(db, otherInstructor, {
			title: "Do colega",
		});

		const copy = await duplicateFicha(db, otherInstructor, miyake.id, {
			title: "Miyake do colega",
			targetFicharioId: colleagues.id,
		});
		expect(copy.draft).toEqual(song("Miyake do colega"));

		await expect(
			duplicateFicha(db, otherInstructor, draft.id, {
				title: "Furto",
				targetFicharioId: colleagues.id,
			}),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});

	it("ninguém duplica para um fichário que não gerencia", async () => {
		const { binder, miyake } = await buildScenario();
		for (const intruder of [otherInstructor, student]) {
			await expect(
				duplicateFicha(db, intruder, miyake.id, {
					title: "Invasora",
					targetFicharioId: binder.id,
				}),
			).rejects.toBeInstanceOf(AccessDeniedError);
		}
	});

	it("move a ficha com o histórico entre fichários do mesmo dono", async () => {
		const { miyake } = await buildScenario();
		const target = await createFichario(db, instructor, { title: "Destino" });
		const moved = await moveFicha(db, instructor, miyake.id, {
			targetFicharioId: target.id,
		});
		expect(moved.ficharioId).toBe(target.id);
		expect(await listVersions(db, instructor, miyake.id)).toHaveLength(1);
	});

	it("recusa mover de ou para o fichário de outra pessoa", async () => {
		const { binder, miyake } = await buildScenario();
		const colleagues = await createFichario(db, otherInstructor, {
			title: "Do colega",
		});
		const colleaguesFicha = await createFicha(
			db,
			otherInstructor,
			colleagues.id,
			{ title: "Dele" },
		);
		await expect(
			moveFicha(db, instructor, miyake.id, { targetFicharioId: colleagues.id }),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await expect(
			moveFicha(db, instructor, colleaguesFicha.id, {
				targetFicharioId: binder.id,
			}),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});

	it("reordena as fichas do fichário", async () => {
		const { binder, miyake, draft } = await buildScenario();
		await reorderFichas(db, instructor, binder.id, [draft.id, miyake.id]);
		const detail = await getFichario(db, instructor, binder.id);
		expect(detail.fichas.map((item) => item.id)).toEqual([draft.id, miyake.id]);
	});

	it("recusa ordem que não cita cada ficha exatamente uma vez", async () => {
		const { binder, miyake, draft } = await buildScenario();
		const foreign = (await buildScenario()).miyake;
		for (const order of [
			[miyake.id],
			[miyake.id, miyake.id],
			[miyake.id, draft.id, foreign.id],
			[miyake.id, foreign.id],
		]) {
			await expect(
				reorderFichas(db, instructor, binder.id, order),
			).rejects.toMatchObject({ reason: "fichas_mismatch" });
		}
		await expect(
			reorderFichas(db, otherInstructor, binder.id, [miyake.id, draft.id]),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});

	it("excluir o fichário remove fichas, versões e progresso", async () => {
		const { binder, miyake } = await buildScenario();
		await markProgress(db, student, miyake.id, "praticando");
		await deleteFichario(db, instructor, binder.id);

		expect(
			await db.select().from(ficha).where(eq(ficha.ficharioId, binder.id)),
		).toHaveLength(0);
		expect(
			await db
				.select()
				.from(fichaVersion)
				.where(eq(fichaVersion.fichaId, miyake.id)),
		).toHaveLength(0);
		expect(
			await db.select().from(progress).where(eq(progress.fichaId, miyake.id)),
		).toHaveLength(0);
	});

	it("o dono que ainda tem um fichário não pode ser excluído", async () => {
		const owner = await createTestUser(db, "instrutor", "Dono");
		await createFichario(db, owner, { title: "Preso" });
		await expect(
			db.delete(user).where(eq(user.id, owner.id)),
		).rejects.toThrow();
	});
});

describe("progresso", () => {
	it("o aluno marca, muda e apaga o progresso", async () => {
		const { binder, miyake, oficina } = await buildScenario();

		await markProgress(db, student, miyake.id, "praticando");
		expect((await getPublishedFicha(db, student, miyake.id)).progress).toBe(
			"praticando",
		);

		await markProgress(db, student, miyake.id, "aprendida");
		expect((await getFichario(db, student, binder.id)).fichas[0].progress).toBe(
			"aprendida",
		);
		expect(
			(await listTurmaFicharios(db, student, oficina.id))[0].learnedCount,
		).toBe(1);

		await markProgress(db, student, miyake.id, "nao_iniciada");
		expect(
			(await getPublishedFicha(db, student, miyake.id)).progress,
		).toBeNull();
	});

	it("recusa status desconhecido", async () => {
		const { miyake } = await buildScenario();
		await expect(
			markProgress(db, student, miyake.id, "mestre"),
		).rejects.toBeInstanceOf(InvalidInputError);
	});

	it("é recusado em material que não foi publicado para o usuário", async () => {
		const { miyake, draft } = await buildScenario();
		await expect(
			markProgress(db, outsider, miyake.id, "aprendida"),
		).rejects.toBeInstanceOf(AccessDeniedError);
		// Matriculada, mas a ficha em si não tem versão publicada.
		await expect(
			markProgress(db, student, draft.id, "aprendida"),
		).rejects.toBeInstanceOf(AccessDeniedError);
		// A equipe lê a biblioteca sem estar matriculada: não há progresso a marcar.
		await expect(
			markProgress(db, otherInstructor, miyake.id, "aprendida"),
		).rejects.toBeInstanceOf(AccessDeniedError);
		expect(
			(await getPublishedFicha(db, otherInstructor, miyake.id))
				.canTrackProgress,
		).toBe(false);
	});

	it("quem conduz a turma vê o progresso dos alunos", async () => {
		const { miyake, oficina } = await buildScenario();
		await markProgress(db, student, miyake.id, "aprendida");

		const board = await getTurmaProgress(db, instructor, oficina.id);
		expect(board.students).toEqual([{ id: student.id, name: "Aluna" }]);
		// Rascunho não faz parte do que a turma estuda.
		expect(board.fichas.map((item) => item.id)).toEqual([miyake.id]);
		expect(board.marks).toEqual([
			{ studentId: student.id, fichaId: miyake.id, status: "aprendida" },
		]);

		await expect(
			getTurmaProgress(db, admin, oficina.id),
		).resolves.toBeDefined();
	});

	it("o progresso da turma é fechado a alunos e a outros instrutores", async () => {
		const { oficina } = await buildScenario();
		await expect(
			getTurmaProgress(db, student, oficina.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
		await expect(
			getTurmaProgress(db, otherInstructor, oficina.id),
		).rejects.toBeInstanceOf(AccessDeniedError);
	});
});
