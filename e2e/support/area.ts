import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import {
	type Browser,
	type BrowserContext,
	expect,
	type Page,
} from "@playwright/test";
import { emailFile } from "../../playwright.config";
import { testPassword } from "../../src/lib/auth/test-password";

/** Apoio dos fluxos da área autenticada: contas, e-mails e papéis. */

const run = promisify(execFile);

/** Uma por processo de teste: cada conta é criada e usada no mesmo teste. */
export const PASSWORD = testPassword();

interface SentEmail {
	to: string;
	subject: string;
	text: string;
}

/** Endereço único por teste: os testes rodam em paralelo no mesmo banco. */
export function uniqueEmail(prefix: string): string {
	return `${prefix}-${randomUUID().slice(0, 8)}@teste.local`;
}

/** E-mails que o servidor sob teste "enviou" para um endereço. */
export async function emailsTo(address: string): Promise<SentEmail[]> {
	const content = await readFile(emailFile, "utf8").catch(() => "");
	return content
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line) as SentEmail)
		.filter((email) => email.to === address);
}

/** Espera chegar o e-mail de número `count` para o endereço e devolve o link dele. */
export async function linkFromEmail(
	address: string,
	count = 1,
): Promise<{ email: SentEmail; link: string }> {
	await expect
		.poll(async () => (await emailsTo(address)).length, { timeout: 15_000 })
		.toBeGreaterThanOrEqual(count);
	const email = (await emailsTo(address))[count - 1];
	const link = email.text.match(/https?:\/\/\S+/)?.[0];
	if (!link) throw new Error(`o e-mail para ${address} não tem link`);
	return { email, link };
}

/**
 * A confirmação que um formulário da área mostra depois de enviado. Só o filho
 * direto do formulário: dentro do editor de ficha há também o player, que
 * mostra o andamento em um elemento com o mesmo papel.
 */
export function formStatus(page: Page) {
	return page.locator('form > [role="status"]');
}

/**
 * O erro que um formulário da área mostra depois de enviado. Dentro do
 * formulário: o Next mantém na página um anunciador de rota que também tem
 * papel de alerta.
 */
export function formAlert(page: Page) {
	return page.locator('form > [role="alert"]');
}

/** Preenche e envia o formulário de cadastro, até a tela "confira seu e-mail". */
export async function fillSignUp(
	page: Page,
	account: { name: string; email: string },
) {
	await page.getByLabel("Nome").fill(account.name);
	await page.getByLabel("E-mail").fill(account.email);
	await page.getByLabel("Senha").fill(PASSWORD);
	await page.getByRole("button", { name: "Criar conta" }).click();
	await expect(
		page.getByRole("heading", { name: "Confira seu e-mail" }),
	).toBeVisible();
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
	await page.goto("/entrar");
	await page.getByLabel("E-mail").fill(email);
	await page.getByLabel("Senha").fill(password);
	await page.getByRole("button", { name: "Entrar" }).click();
}

/** Define o papel pelo mesmo script que cria o primeiro admin em produção. */
export async function setRole(email: string, role: string) {
	await run("node", ["scripts/set-role.mjs", email, role]);
}

export interface Account {
	name: string;
	email: string;
	context: BrowserContext;
	page: Page;
}

/**
 * Cria uma conta pela interface (cadastro e confirmação por e-mail), em um
 * contexto de navegador próprio, e a deixa logada no início da área.
 */
export async function createAccount(
	browser: Browser,
	name: string,
	role: "aluno" | "instrutor" | "admin" = "aluno",
): Promise<Account> {
	const email = uniqueEmail(role);
	const context = await browser.newContext();
	const page = await context.newPage();

	await page.goto("/cadastro");
	await fillSignUp(page, { name, email });
	const { link } = await linkFromEmail(email);
	await page.goto(link);
	if (role !== "aluno") {
		// O papel é lido do banco a cada requisição: basta recarregar o início.
		await setRole(email, role);
		await page.goto("/area");
	}
	await expect(
		page.getByRole("heading", { level: 1, name: `Olá, ${name}` }),
	).toBeVisible();

	return { name, email, context, page };
}
