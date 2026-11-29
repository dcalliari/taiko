import { expect, type Page, test } from "@playwright/test";
import { createAccount, fillSignUp, linkFromEmail } from "./support/area";
import { expectNoViolations } from "./support/axe";

/** Mensagens do navegador sobre recursos barrados pela CSP. */
function watchCsp(page: Page): string[] {
	const violations: string[] = [];
	page.on("console", (message) => {
		if (message.text().includes("Content Security Policy")) {
			violations.push(message.text());
		}
	});
	return violations;
}

test.describe("área: acessibilidade (WCAG 2.1 AA)", () => {
	for (const path of [
		"/entrar",
		"/ja/entrar",
		"/cadastro",
		"/recuperar-senha",
		"/verificar-email",
		// Sem token: o estado de link inválido.
		"/redefinir-senha",
		"/convite/um-convite-que-nao-existe",
	]) {
		test(`sem violações em ${path}`, async ({ page }) => {
			await page.goto(path);
			await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

			await expectNoViolations(page);
		});
	}

	test("sem violações nas telas do instrutor, do aluno e do admin", async ({
		browser,
	}) => {
		test.slow();

		const instructor = await createAccount(
			browser,
			"Ivo Instrutor",
			"instrutor",
		);
		const teacher = instructor.page;
		const csp = watchCsp(teacher);
		await expectNoViolations(teacher);

		// Uma turma com convites dos dois tipos.
		await teacher.goto("/area/turmas");
		await expectNoViolations(teacher);
		await teacher.getByLabel("Nome").fill("Turma acessível");
		await teacher.getByRole("button", { name: "Criar turma" }).click();
		await teacher.waitForURL(/\/area\/turmas\/[0-9a-f-]{36}$/);
		const turmaPath = new URL(teacher.url()).pathname;
		await teacher.getByRole("button", { name: "Gerar link" }).click();
		const inviteLink = await teacher.getByLabel("Link de convite").inputValue();
		await teacher.getByLabel("E-mails").fill("convidada@teste.local");
		await teacher.getByRole("button", { name: "Enviar convites" }).click();
		await expect(teacher.getByText("1 convite enviado.")).toBeVisible();

		// Um fichário com uma ficha publicada e um rascunho por cima.
		await teacher.goto("/area/ficharios");
		await teacher.getByLabel("Título").fill("Fichário acessível");
		await teacher.getByRole("button", { name: "Criar fichário" }).click();
		await teacher.waitForURL(/\/area\/ficharios\/[0-9a-f-]{36}$/);
		const ficharioPath = new URL(teacher.url()).pathname;
		await teacher
			.getByRole("region", { name: "Nova ficha" })
			.getByLabel("Título")
			.fill("Miyake");
		await teacher.getByRole("button", { name: "Criar ficha" }).click();
		await teacher.waitForURL(/\/editar$/);
		const editorPath = new URL(teacher.url()).pathname;
		const fichaPath = editorPath.replace(/\/editar$/, "");
		await teacher
			.getByLabel("Texto da ficha")
			.fill("título: Miyake\nDON KON DON KON");
		await teacher.getByRole("button", { name: "Publicar versão 1" }).click();
		await expect(teacher.getByText("Versão 1 publicada.")).toBeVisible();
		// Com uma versão no histórico e a prévia aberta.
		await teacher.goto(`${editorPath}?versao=1`);
		await expect(
			teacher.getByRole("region", { name: "Versão 1" }),
		).toBeVisible();
		await expectNoViolations(teacher);

		await teacher.goto(ficharioPath);
		await teacher
			.getByRole("button", { name: "Publicar em Turma acessível" })
			.click();
		await expect(
			teacher
				.getByRole("region", { name: "Publicado nas turmas" })
				.getByText("Publicado", { exact: true }),
		).toBeVisible();
		await teacher.getByText("Organizar").click();
		await expectNoViolations(teacher);

		await teacher.goto("/area/ficharios");
		await expectNoViolations(teacher);

		// O aluno entra pelo convite e marca o progresso.
		const studentContext = await browser.newContext();
		const student = await studentContext.newPage();
		const studentEmail = `acessivel-${Date.now()}@teste.local`;
		await student.goto(inviteLink);
		await expectNoViolations(student);
		await student.getByRole("link", { name: "Criar conta" }).click();
		await fillSignUp(student, { name: "Aiko Aluna", email: studentEmail });
		await student.goto((await linkFromEmail(studentEmail)).link);
		await expectNoViolations(student);
		await student.getByRole("button", { name: "Entrar na turma" }).click();
		await expect(
			student.getByRole("heading", { level: 1, name: "Turma acessível" }),
		).toBeVisible();
		await expectNoViolations(student);

		await student.goto(ficharioPath);
		await expectNoViolations(student);
		await student.goto(fichaPath);
		await student.getByRole("button", { name: "Praticando" }).click();
		await expect(
			student.getByRole("button", { name: "Praticando" }),
		).toHaveAttribute("aria-pressed", "true");
		await expectNoViolations(student);
		await student.goto("/area");
		await expectNoViolations(student);
		await student.goto("/area/conta");
		await expectNoViolations(student);

		// A turma completa, como o instrutor a vê: alunos, convites e progresso.
		await teacher.goto(turmaPath);
		await expect(
			teacher.getByRole("row", { name: /Aiko Aluna/ }),
		).toBeVisible();
		await expectNoViolations(teacher);
		await teacher.goto(`/ja${turmaPath}`);
		await expect(teacher.locator("html")).toHaveAttribute("lang", "ja");
		await expectNoViolations(teacher);
		// No celular a tabela de progresso rola dentro da própria região.
		await teacher.setViewportSize({ width: 390, height: 844 });
		await teacher.goto(turmaPath);
		await expectNoViolations(teacher);
		expect(
			await teacher.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);

		const admin = await createAccount(browser, "Ada Admin", "admin");
		await admin.page.goto("/area/usuarios");
		await expect(
			admin.page.getByRole("heading", { level: 1, name: "Usuários" }),
		).toBeVisible();
		await expectNoViolations(admin.page);

		expect(csp).toEqual([]);

		await admin.context.close();
		await studentContext.close();
		await instructor.context.close();
	});
});
