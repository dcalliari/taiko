import { expect, type Page, test } from "@playwright/test";
import { testPassword } from "../src/lib/auth/test-password";
import {
	type Account,
	createAccount,
	emailsTo,
	fillSignUp,
	formAlert,
	formStatus,
	linkFromEmail,
	PASSWORD,
	signIn,
	uniqueEmail,
} from "./support/area";

async function expectNotFound(page: Page, path: string) {
	const response = await page.goto(path);
	expect(response?.status(), path).toBe(404);
	await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
}

/** Uma turma com um fichário publicado e uma ficha, criada pelo instrutor. */
async function buildTurma(instructor: Account) {
	const page = instructor.page;

	await page.goto("/area/turmas");
	await page.getByLabel("Nome").fill("Turma fechada");
	await page.getByRole("button", { name: "Criar turma" }).click();
	await page.waitForURL(/\/area\/turmas\/[0-9a-f-]{36}$/);
	const turmaPath = new URL(page.url()).pathname;

	await page.goto("/area/ficharios");
	await page.getByLabel("Título").fill("Fichário fechado");
	await page.getByRole("button", { name: "Criar fichário" }).click();
	await page.waitForURL(/\/area\/ficharios\/[0-9a-f-]{36}$/);
	const ficharioPath = new URL(page.url()).pathname;

	await page
		.getByRole("region", { name: "Nova ficha" })
		.getByLabel("Título")
		.fill("Buchi Awase");
	await page.getByRole("button", { name: "Criar ficha" }).click();
	await page.waitForURL(/\/editar$/);
	const editorPath = new URL(page.url()).pathname;
	await page.getByRole("button", { name: "Publicar versão 1" }).click();
	await expect(formStatus(page)).toHaveText("Versão 1 publicada.");

	await page.goto(ficharioPath);
	await page.getByRole("button", { name: "Publicar em Turma fechada" }).click();
	await expect(
		page
			.getByRole("region", { name: "Publicado nas turmas" })
			.getByText("Publicado", { exact: true }),
	).toBeVisible();

	return {
		turmaPath,
		ficharioPath,
		editorPath,
		fichaPath: editorPath.replace(/\/editar$/, ""),
	};
}

test.describe("área: quem não tem sessão", () => {
	test("é levado ao login e volta ao destino depois de entrar", async ({
		browser,
	}) => {
		const account = await createAccount(browser, "Vera Volta");
		await account.context.clearCookies();
		const page = account.page;

		await page.goto("/area/conta");
		await expect(page).toHaveURL("/entrar?next=%2Farea%2Fconta");

		await page.getByLabel("E-mail").fill(account.email);
		await page.getByLabel("Senha").fill(PASSWORD);
		await page.getByRole("button", { name: "Entrar" }).click();

		await expect(page).toHaveURL("/area/conta");
		await expect(
			page.getByRole("heading", { level: 1, name: "Minha conta" }),
		).toBeVisible();

		await account.context.close();
	});

	test("não é mandado para fora do site pelo parâmetro de destino", async ({
		browser,
	}) => {
		const account = await createAccount(browser, "Dora Destino");
		await account.context.clearCookies();
		const page = account.page;

		await page.goto("/entrar?next=https://exemplo.com/roubo");
		await page.getByLabel("E-mail").fill(account.email);
		await page.getByLabel("Senha").fill(PASSWORD);
		await page.getByRole("button", { name: "Entrar" }).click();

		await expect(page).toHaveURL("/area");

		await account.context.close();
	});

	test("recebe a mesma resposta para senha errada e para conta inexistente", async ({
		browser,
	}) => {
		const account = await createAccount(browser, "Sara Senha");
		await account.context.clearCookies();
		const page = account.page;

		await signIn(page, account.email, testPassword());
		await expect(formAlert(page)).toHaveText("E-mail ou senha incorretos.");
		// O que a pessoa digitou continua no campo.
		await expect(page.getByLabel("E-mail")).toHaveValue(account.email);

		await signIn(page, uniqueEmail("ninguem"), PASSWORD);
		await expect(formAlert(page)).toHaveText("E-mail ou senha incorretos.");

		await account.context.close();
	});

	test("não entra antes de confirmar o e-mail, e recebe o link de novo", async ({
		page,
	}) => {
		const email = uniqueEmail("pendente");
		await page.goto("/cadastro");
		await fillSignUp(page, { name: "Paula Pendente", email });
		await linkFromEmail(email);

		await signIn(page, email);
		await expect(formAlert(page)).toHaveText(
			"Confirme seu e-mail antes de entrar. Enviamos o link de novo.",
		);
		const { link } = await linkFromEmail(email, 2);

		await page.goto("/area");
		await expect(page).toHaveURL(/\/entrar/);

		await page.goto(link);
		await expect(
			page.getByRole("heading", { level: 1, name: "Olá, Paula Pendente" }),
		).toBeVisible();
	});

	test("cadastrar um e-mail que já tem conta não revela nada", async ({
		browser,
	}) => {
		const existing = await createAccount(browser, "Ema Existente");
		const before = (await emailsTo(existing.email)).length;

		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto("/cadastro");
		await fillSignUp(page, { name: "Curioso", email: existing.email });

		// A mesma tela de um cadastro novo, e nenhuma mensagem para o dono.
		expect(await emailsTo(existing.email)).toHaveLength(before);

		await context.close();
		await existing.context.close();
	});
});

test.describe("área: recuperação de senha", () => {
	test("troca a senha pelo link do e-mail e entra com a nova", async ({
		browser,
	}) => {
		const account = await createAccount(browser, "Rita Recupera");
		await account.context.clearCookies();
		const page = account.page;
		const sent = (await emailsTo(account.email)).length;

		await page.goto("/entrar");
		await page.getByRole("link", { name: "Esqueci minha senha" }).click();
		// A entrada também tem um campo "E-mail": sem esperar a troca de página,
		// o preenchimento cairia nele.
		await expect(
			page.getByRole("heading", { level: 1, name: "Recuperar senha" }),
		).toBeVisible();
		await page.getByLabel("E-mail").fill(account.email);
		await page.getByRole("button", { name: "Enviar link" }).click();
		await expect(formStatus(page)).toHaveText(
			"Se houver uma conta com esse e-mail, o link está a caminho.",
		);

		const { email, link } = await linkFromEmail(account.email, sent + 1);
		expect(email.subject).toBe(
			"Redefinição de senha | Grupo Kodon Amazon Taiko",
		);

		const newPassword = testPassword();
		await page.goto(link);
		await page.getByLabel("Nova senha").fill(newPassword);
		await page.getByRole("button", { name: "Salvar nova senha" }).click();
		await expect(page.getByRole("status")).toHaveText(
			"Senha alterada. Entre com a nova senha.",
		);

		await page.getByLabel("E-mail").fill(account.email);
		await page.getByLabel("Senha").fill(newPassword);
		await page.getByRole("button", { name: "Entrar" }).click();
		await expect(page).toHaveURL("/area");

		// O link já foi usado.
		await page.goto(link);
		await expect(page.getByRole("alert").first()).toHaveText(
			"Este link não vale mais. Peça um novo.",
		);

		await account.context.close();
	});

	test("responde igual para um e-mail sem conta, sem enviar nada", async ({
		page,
	}) => {
		const email = uniqueEmail("fantasma");
		await page.goto("/recuperar-senha");
		await page.getByLabel("E-mail").fill(email);
		await page.getByRole("button", { name: "Enviar link" }).click();

		await expect(formStatus(page)).toHaveText(
			"Se houver uma conta com esse e-mail, o link está a caminho.",
		);
		expect(await emailsTo(email)).toHaveLength(0);
	});
});

test.describe("área: acesso negado", () => {
	test("o aluno não alcança telas da equipe nem material de turmas em que não está", async ({
		browser,
	}) => {
		test.slow();
		const instructor = await createAccount(browser, "Igor Dono", "instrutor");
		const paths = await buildTurma(instructor);
		const student = await createAccount(browser, "Alan de Fora");

		const nav = student.page.getByRole("navigation", {
			name: "Navegação da área",
		});
		await expect(nav.getByRole("link", { name: "Início" })).toBeVisible();
		await expect(nav.getByRole("link", { name: "Turmas" })).toHaveCount(0);
		await expect(nav.getByRole("link", { name: "Fichários" })).toHaveCount(0);
		await expect(nav.getByRole("link", { name: "Usuários" })).toHaveCount(0);

		for (const path of [
			"/area/turmas",
			"/area/ficharios",
			"/area/usuarios",
			paths.turmaPath,
			paths.ficharioPath,
			paths.fichaPath,
			paths.editorPath,
			"/area/turmas/nao-e-um-id",
		]) {
			await expectNotFound(student.page, path);
		}

		await student.context.close();
		await instructor.context.close();
	});

	test("o instrutor não alcança a administração, a turma nem o rascunho de um colega", async ({
		browser,
	}) => {
		test.slow();
		const owner = await createAccount(browser, "Olga Dona", "instrutor");
		const paths = await buildTurma(owner);
		const colleague = await createAccount(browser, "Caio Colega", "instrutor");
		const page = colleague.page;

		await expectNotFound(page, "/area/usuarios");
		await expectNotFound(page, paths.turmaPath);
		await expectNotFound(page, paths.editorPath);

		// A biblioteca é compartilhada: ele lê a versão publicada, sem editar.
		await page.goto(paths.fichaPath);
		await expect(
			page.getByRole("heading", { level: 1, name: "Buchi Awase" }),
		).toBeVisible();
		await expect(page.getByRole("link", { name: "Editar ficha" })).toHaveCount(
			0,
		);
		await expect(
			page.getByRole("heading", { name: "Meu progresso" }),
		).toHaveCount(0);

		await page.goto(paths.ficharioPath);
		await expect(page.getByRole("heading", { name: "Nova ficha" })).toHaveCount(
			0,
		);
		await expect(
			page.getByRole("heading", { name: "Excluir fichário" }),
		).toHaveCount(0);

		await colleague.context.close();
		await owner.context.close();
	});

	test("o convite por e-mail vale uma vez, e o revogado deixa de valer", async ({
		browser,
	}) => {
		test.slow();
		const instructor = await createAccount(
			browser,
			"Nina Convida",
			"instrutor",
		);
		const page = instructor.page;
		await page.goto("/area/turmas");
		await page.getByLabel("Nome").fill("Turma dos convites");
		await page.getByRole("button", { name: "Criar turma" }).click();
		await page.waitForURL(/\/area\/turmas\/[0-9a-f-]{36}$/);

		const first = await createAccount(browser, "Bia Primeira");
		const sent = (await emailsTo(first.email)).length;
		await page.getByLabel("E-mails").fill(first.email.toUpperCase());
		await page.getByRole("button", { name: "Enviar convites" }).click();
		await expect(formStatus(page)).toHaveText("1 convite enviado.");
		const { email, link } = await linkFromEmail(first.email, sent + 1);
		expect(email.subject).toBe(
			"Convite para a turma Turma dos convites | Grupo Kodon Amazon Taiko",
		);

		// O link repassado não serve a quem tem conta com outro e-mail.
		const second = await createAccount(browser, "Beto Segundo");
		await second.page.goto(link);
		await expect(
			second.page.getByText("Este convite foi enviado para outro e-mail."),
		).toBeVisible();
		await expect(
			second.page.getByRole("button", { name: "Entrar na turma" }),
		).toHaveCount(0);

		// Dali ela sai da conta e, ao entrar de novo, volta ao mesmo convite.
		await second.page
			.getByRole("button", { name: "Sair e usar outra conta" })
			.click();
		await second.page.getByRole("link", { name: "Já tenho conta" }).click();
		await second.page.getByLabel("E-mail").fill(second.email);
		await second.page.getByLabel("Senha").fill(PASSWORD);
		await second.page.getByRole("button", { name: "Entrar" }).click();
		await second.page.waitForURL(new URL(link).pathname);
		await expect(
			second.page.getByText("Este convite foi enviado para outro e-mail."),
		).toBeVisible();

		await first.page.goto(link);
		await first.page.getByRole("button", { name: "Entrar na turma" }).click();
		// O convite e a turma têm o mesmo título: só a URL prova que a entrada terminou.
		await first.page.waitForURL(/\/area\/turmas\/[0-9a-f-]{36}$/);
		await expect(
			first.page.getByRole("heading", { level: 1, name: "Turma dos convites" }),
		).toBeVisible();

		await second.page.goto(link);
		await expect(
			second.page.getByText("Este convite já foi usado."),
		).toBeVisible();
		await expect(
			second.page.getByRole("button", { name: "Entrar na turma" }),
		).toHaveCount(0);

		// Um link gerado e revogado em seguida não deixa ninguém entrar.
		await page.getByRole("button", { name: "Gerar link" }).click();
		const revokedLink = await page.getByLabel("Link de convite").inputValue();
		await page.getByRole("button", { name: "Revogar convite de Link" }).click();
		await expect(
			page
				.getByRole("region", { name: "Convites" })
				.getByText("Revogado", { exact: true }),
		).toBeVisible();

		await second.page.goto(revokedLink);
		await expect(
			second.page.getByText("Este convite foi cancelado."),
		).toBeVisible();

		await first.context.close();
		await second.context.close();
		await instructor.context.close();
	});
});

test.describe("área: administração de usuários", () => {
	test("o admin muda um papel e bloqueia uma conta, com efeito imediato", async ({
		browser,
	}) => {
		test.slow();
		const admin = await createAccount(browser, "Ada Admin", "admin");
		const target = await createAccount(browser, "Pedro Promovido");
		const page = admin.page;

		await page
			.getByRole("navigation", { name: "Navegação da área" })
			.getByRole("link", { name: "Usuários" })
			.click();
		await page.getByLabel("Buscar por nome ou e-mail").fill(target.email);
		await page.getByRole("button", { name: "Buscar" }).click();
		// Dentro do conteúdo: a navegação da área também é uma lista.
		await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(1);

		await page.getByLabel("Papel de Pedro Promovido").selectOption("instrutor");
		await page.getByRole("button", { name: "Mudar papel" }).click();
		await expect(formStatus(page)).toHaveText("Salvo.");

		// Vale na requisição seguinte do usuário, sem sair e entrar de novo.
		await target.page.reload();
		await expect(
			target.page
				.getByRole("navigation", { name: "Navegação da área" })
				.getByRole("link", { name: "Turmas" }),
		).toBeVisible();

		await page
			.getByRole("button", { name: "Bloquear Pedro Promovido" })
			.click();
		await expect(page.getByText("Bloqueada", { exact: true })).toBeVisible();

		await target.page.goto("/area");
		await expect(target.page).toHaveURL(/\/entrar/);
		await signIn(target.page, target.email);
		await expect(formAlert(target.page)).toHaveText(
			"Esta conta está bloqueada. Fale com o grupo.",
		);

		await page
			.getByRole("button", { name: "Desbloquear Pedro Promovido" })
			.click();
		await expect(page.getByText("Ativa", { exact: true })).toBeVisible();

		// O admin não mexe na própria conta.
		await page.getByLabel("Buscar por nome ou e-mail").fill(admin.email);
		await page.getByRole("button", { name: "Buscar" }).click();
		await expect(page.getByText("sua conta")).toBeVisible();
		await expect(page.getByRole("button", { name: "Mudar papel" })).toHaveCount(
			0,
		);

		await target.context.close();
		await admin.context.close();
	});
});

test.describe("área: em japonês", () => {
	test("cadastro, e-mail e área seguem o idioma", async ({ browser }) => {
		const context = await browser.newContext();
		const page = await context.newPage();
		const email = uniqueEmail("hanako");

		await page.goto("/ja/cadastro");
		await expect(page.locator("html")).toHaveAttribute("lang", "ja");
		await page.getByLabel("お名前").fill("Hanako");
		await page.getByLabel("メールアドレス").fill(email);
		await page.getByLabel("パスワード").fill(PASSWORD);
		await page.getByRole("button", { name: "アカウント作成" }).click();
		await expect(
			page.getByRole("heading", { name: "メールをご確認ください" }),
		).toBeVisible();

		const sent = await linkFromEmail(email);
		expect(sent.email.subject).toBe("メールアドレスの確認 | 鼓動アマゾン太鼓");

		await page.goto(sent.link);
		await expect(page).toHaveURL("/ja/area");
		await expect(
			page.getByRole("heading", { level: 1, name: "Hanako さん、こんにちは" }),
		).toBeVisible();
		await expect(
			page
				.getByRole("navigation", { name: "エリアのナビゲーション" })
				.getByRole("link", { name: "アカウント" }),
		).toBeVisible();

		await page.getByRole("button", { name: "ログアウト" }).click();
		await expect(page).toHaveURL("/ja");

		await context.close();
	});
});
