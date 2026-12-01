import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import {
	createAccount,
	fillSignUp,
	formAlert,
	formStatus,
	linkFromEmail,
} from "./support/area";

function areaNav(page: Page) {
	return page.getByRole("navigation", { name: "Navegação da área" });
}

test.describe("área: do convite ao progresso", () => {
	test("o instrutor monta turma e ficha, o aluno entra pelo convite e marca o progresso", async ({
		browser,
	}) => {
		test.slow();

		// O instrutor cria a turma e gera o link de convite.
		const instructor = await createAccount(
			browser,
			"Ivo Instrutor",
			"instrutor",
		);
		const teacher = instructor.page;

		await areaNav(teacher).getByRole("link", { name: "Turmas" }).click();
		await teacher.getByLabel("Nome").fill("Oficina de sábado");
		await teacher.getByRole("button", { name: "Criar turma" }).click();
		await expect(
			teacher.getByRole("heading", { level: 1, name: "Oficina de sábado" }),
		).toBeVisible();
		const turmaUrl = teacher.url();

		await teacher.getByRole("button", { name: "Gerar link" }).click();
		const inviteLink = await teacher.getByLabel("Link de convite").inputValue();
		expect(inviteLink).toContain("/convite/");
		await expect(
			teacher
				.getByRole("region", { name: "Convites" })
				.getByText("Válido", { exact: true }),
		).toBeVisible();

		// Monta o fichário e escreve a ficha.
		await areaNav(teacher).getByRole("link", { name: "Fichários" }).click();
		await teacher.getByLabel("Título").fill("Repertório da oficina");
		await teacher.getByRole("button", { name: "Criar fichário" }).click();
		await expect(
			teacher.getByRole("heading", { level: 1, name: "Repertório da oficina" }),
		).toBeVisible();
		const ficharioUrl = teacher.url();

		// A ficha parte da transcrição da Miyake que o motor de notação traz.
		const newFicha = teacher.getByRole("region", { name: "Nova ficha" });
		await newFicha.getByLabel("Título").fill("Miyake");
		await newFicha
			.getByLabel("Começar de")
			.selectOption({ label: "Miyake (transcrição de referência)" });
		await teacher.getByRole("button", { name: "Criar ficha" }).click();
		await expect(
			teacher.getByRole("heading", { level: 1, name: "Miyake" }),
		).toBeVisible();
		await expect(
			teacher.getByText("Esta ficha ainda não foi publicada."),
		).toBeVisible();

		// A prévia desenha a folha e acompanha o texto.
		const preview = teacher.getByRole("img", { name: "Miyake, página 1 de 1" });
		await expect(preview.getByText("66 bpm, com suíngue")).toBeVisible();
		const source = teacher.getByLabel("Texto da ficha");
		await source.fill(
			(await source.inputValue()).replace("bpm: 66", "bpm: 72"),
		);
		await expect(preview.getByText("72 bpm, com suíngue")).toBeVisible();
		await teacher.getByRole("button", { name: "Publicar versão 1" }).click();
		await expect(formStatus(teacher)).toHaveText("Versão 1 publicada.");

		// Publica o fichário na turma.
		await teacher.goto(ficharioUrl);
		await teacher
			.getByRole("button", { name: "Publicar em Oficina de sábado" })
			.click();
		await expect(
			teacher
				.getByRole("region", { name: "Publicado nas turmas" })
				.getByText("Publicado", { exact: true }),
		).toBeVisible();

		// O aluno abre o convite sem conta, se cadastra e volta para o convite.
		const studentContext = await browser.newContext();
		const student = await studentContext.newPage();
		const studentEmail = `aluna-${Date.now()}@teste.local`;

		await student.goto(inviteLink);
		await expect(
			student.getByRole("heading", { level: 1, name: "Oficina de sábado" }),
		).toBeVisible();
		await expect(student.getByText("Turma de Ivo Instrutor")).toBeVisible();

		await student.getByRole("link", { name: "Criar conta" }).click();
		await fillSignUp(student, { name: "Aiko Aluna", email: studentEmail });
		await student.goto((await linkFromEmail(studentEmail)).link);
		await student.getByRole("button", { name: "Entrar na turma" }).click();
		// O convite e a turma têm o mesmo título: só a URL prova que a entrada terminou.
		await student.waitForURL(/\/area\/turmas\/[0-9a-f-]{36}$/);

		await expect(
			student.getByRole("heading", { level: 1, name: "Oficina de sábado" }),
		).toBeVisible();
		await expect(student.getByText("0 de 1 fichas aprendidas")).toBeVisible();

		// Abre a ficha, lê a versão publicada e marca o progresso.
		await student.getByRole("link", { name: "Repertório da oficina" }).click();
		await student.getByRole("link", { name: "Miyake" }).click();
		await expect(
			student.getByRole("heading", { level: 1, name: "Miyake" }),
		).toBeVisible();
		const sheet = student.getByRole("img", { name: "Miyake, página 1 de 1" });
		await expect(sheet.getByText("72 bpm, com suíngue")).toBeVisible();
		await expect(student.getByText(/^Versão 1, publicada em/)).toBeVisible();
		// O aluno não tem o caminho de edição.
		await expect(
			student.getByRole("link", { name: "Editar ficha" }),
		).toHaveCount(0);

		// Toca a música e marca o progresso sem interromper a reprodução.
		await student.getByRole("button", { name: "Tocar" }).click();
		await expect(student.getByRole("button", { name: "Pausar" })).toBeVisible();
		await student.getByRole("button", { name: "Aprendida" }).click();
		await expect(
			student.getByRole("button", { name: "Aprendida" }),
		).toHaveAttribute("aria-pressed", "true");
		await expect(student.getByRole("button", { name: "Pausar" })).toBeVisible();
		await student.getByRole("button", { name: "Parar" }).click();
		await expect(student.getByRole("button", { name: "Tocar" })).toBeVisible();

		// Baixa a ficha em PDF.
		const [download] = await Promise.all([
			student.waitForEvent("download"),
			student.getByRole("button", { name: "Baixar PDF" }).click(),
		]);
		expect(download.suggestedFilename()).toBe("miyake-ficha.pdf");
		const pdf = await readFile(await download.path());
		expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

		await student.goto(turmaUrl);
		await expect(student.getByText("1 de 1 fichas aprendidas")).toBeVisible();

		// O instrutor vê a aluna na turma e o progresso dela.
		await teacher.goto(turmaUrl);
		await expect(
			teacher.getByRole("region", { name: "Alunos" }).getByText("Aiko Aluna"),
		).toBeVisible();
		await expect(
			teacher
				.getByRole("row", { name: /Aiko Aluna/ })
				.getByText("Aprendida", { exact: true }),
		).toBeVisible();

		await studentContext.close();
		await instructor.context.close();
	});

	test("os alunos seguem lendo a versão publicada enquanto o instrutor edita o rascunho", async ({
		browser,
	}) => {
		test.slow();

		const instructor = await createAccount(
			browser,
			"Rui Rascunho",
			"instrutor",
		);
		const teacher = instructor.page;

		await teacher.goto("/area/ficharios");
		await teacher.getByLabel("Título").fill("Versões");
		await teacher.getByRole("button", { name: "Criar fichário" }).click();
		await teacher
			.getByRole("region", { name: "Nova ficha" })
			.getByLabel("Título")
			.fill("Ichigo");
		await teacher.getByRole("button", { name: "Criar ficha" }).click();
		await teacher.waitForURL(/\/editar$/);
		const editorUrl = teacher.url();
		const readerUrl = editorUrl.replace(/\/editar$/, "");

		const firstVersion =
			"título: Ichigo\nbpm: 100\nobs: primeira versão\n\n[A]\n1: DON DON\n";
		await teacher.getByLabel("Texto da ficha").fill(firstVersion);
		await teacher.getByRole("button", { name: "Publicar versão 1" }).click();
		await expect(formStatus(teacher)).toHaveText("Versão 1 publicada.");

		// Salvar o rascunho não muda o que está publicado.
		await teacher
			.getByLabel("Texto da ficha")
			.fill(
				"título: Ichigo\nobs: segunda versão, em rascunho\n\n[A]\n1: DON DON KA\n",
			);
		await teacher.getByRole("button", { name: "Salvar rascunho" }).click();
		await expect(formStatus(teacher)).toHaveText("Rascunho salvo.");
		await teacher.reload();
		await expect(teacher.getByText("Alterações não publicadas")).toBeVisible();

		await teacher.goto(readerUrl);
		await expect(teacher.getByText("primeira versão")).toBeVisible();
		await expect(teacher.getByText("em rascunho")).toHaveCount(0);

		// Publicar de novo cria a versão 2 e guarda a 1 no histórico.
		await teacher.goto(editorUrl);
		await teacher.getByLabel("Nota da versão").fill("Com a segunda frase");
		await teacher.getByRole("button", { name: "Publicar versão 2" }).click();
		await expect(formStatus(teacher)).toHaveText("Versão 2 publicada.");
		await teacher.reload();
		const history = teacher.getByRole("region", { name: "Histórico" });
		await expect(history.getByRole("listitem")).toHaveCount(2);
		await expect(history.getByText("Com a segunda frase")).toBeVisible();

		// Restaurar traz a versão 1 de volta para o rascunho.
		await teacher
			.getByRole("button", { name: "Restaurar como rascunho a versão 1" })
			.click();
		await expect(teacher.getByLabel("Texto da ficha")).toHaveValue(
			firstVersion,
		);
		await teacher.goto(readerUrl);
		await expect(teacher.getByText("em rascunho")).toBeVisible();

		await instructor.context.close();
	});

	test("excluir ficha, fichário e turma pede confirmação antes", async ({
		browser,
	}) => {
		const instructor = await createAccount(browser, "Lia Limpeza", "instrutor");
		const teacher = instructor.page;

		await teacher.goto("/area/ficharios");
		await teacher.getByLabel("Título").fill("Para excluir");
		await teacher.getByRole("button", { name: "Criar fichário" }).click();
		await teacher.waitForURL(/\/area\/ficharios\/[0-9a-f-]{36}$/);
		const ficharioUrl = teacher.url();
		await teacher
			.getByRole("region", { name: "Nova ficha" })
			.getByLabel("Título")
			.fill("Descartável");
		await teacher.getByRole("button", { name: "Criar ficha" }).click();
		await teacher.waitForURL(/\/editar$/);
		await teacher.goto(ficharioUrl);
		const fichaLink = teacher.getByRole("link", { name: "Descartável" });
		await expect(fichaLink).toBeVisible();

		// Recusar a pergunta deixa tudo como estava.
		const questions: string[] = [];
		teacher.once("dialog", (dialog) => {
			questions.push(dialog.message());
			void dialog.dismiss();
		});
		await teacher.getByRole("button", { name: "Excluir Descartável" }).click();
		expect(questions).toEqual([
			"Excluir a ficha Descartável? As versões e o progresso dos alunos nela também serão apagados. Esta ação não pode ser desfeita.",
		]);
		await teacher.reload();
		await expect(fichaLink).toBeVisible();

		teacher.on("dialog", (dialog) => void dialog.accept());
		await teacher.getByRole("button", { name: "Excluir Descartável" }).click();
		await expect(fichaLink).toHaveCount(0);

		await teacher
			.getByRole("button", { name: "Excluir este fichário" })
			.click();
		await expect(teacher).toHaveURL("/area/ficharios");
		await expect(
			teacher.getByRole("link", { name: "Para excluir" }),
		).toHaveCount(0);

		await teacher.goto("/area/turmas");
		await teacher.getByLabel("Nome").fill("Turma de passagem");
		await teacher.getByRole("button", { name: "Criar turma" }).click();
		await teacher.waitForURL(/\/area\/turmas\/[0-9a-f-]{36}$/);
		await teacher.getByRole("button", { name: "Excluir esta turma" }).click();
		await expect(teacher).toHaveURL("/area/turmas");
		await expect(
			teacher.getByRole("link", { name: "Turma de passagem" }),
		).toHaveCount(0);

		await instructor.context.close();
	});

	test("o editor aponta os problemas do texto e não salva a ficha", async ({
		browser,
	}) => {
		const instructor = await createAccount(browser, "Eva Editora", "instrutor");
		const teacher = instructor.page;

		await teacher.goto("/area/ficharios");
		await teacher.getByLabel("Título").fill("Validação");
		await teacher.getByRole("button", { name: "Criar fichário" }).click();
		await teacher
			.getByRole("region", { name: "Nova ficha" })
			.getByLabel("Título")
			.fill("Sem título");
		await teacher.getByRole("button", { name: "Criar ficha" }).click();

		await expect(
			teacher.getByRole("img", { name: "Sem título, página 1 de 1" }),
		).toBeVisible();
		await teacher.getByLabel("Texto da ficha").fill("DON KON");
		await expect(
			teacher.getByText("Linha 1: falta o título (título: nome da música)"),
		).toBeVisible();
		// A folha do último texto sem problemas continua na tela.
		await expect(
			teacher.getByText("A prévia abaixo é do último texto sem problemas."),
		).toBeVisible();
		await expect(
			teacher.getByRole("img", { name: "Sem título, página 1 de 1" }),
		).toBeVisible();
		await teacher.getByRole("button", { name: "Salvar rascunho" }).click();
		await expect(formAlert(teacher)).toContainText("A ficha tem problemas:");

		await instructor.context.close();
	});
});
