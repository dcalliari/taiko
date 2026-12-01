import { afterEach, describe, expect, it, vi } from "vitest";

async function loadEnv() {
	vi.resetModules();
	return (await import("./env")).env;
}

describe("env", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("expõe as variáveis quando a configuração é válida", async () => {
		const env = await loadEnv();

		expect(env.NEXT_PUBLIC_SITE_URL).toBe("https://kodon.test");
		expect(env.DATABASE_URL).toMatch(/^postgres:\/\//);
	});

	it("recusa iniciar sem DATABASE_URL", async () => {
		vi.stubEnv("DATABASE_URL", "");

		await expect(loadEnv()).rejects.toThrow(/Invalid environment variables/);
	});

	it("recusa um segredo de sessão curto", async () => {
		vi.stubEnv("BETTER_AUTH_SECRET", "curto-demais");

		await expect(loadEnv()).rejects.toThrow(/Invalid environment variables/);
	});

	it("aceita o segredo de exemplo só fora de produção", async () => {
		vi.stubEnv(
			"BETTER_AUTH_SECRET",
			"apenas-desenvolvimento-troque-em-producao",
		);
		await expect(loadEnv()).resolves.toBeDefined();

		vi.stubEnv("NODE_ENV", "production");
		await expect(loadEnv()).rejects.toThrow(/Invalid environment variables/);
	});

	it("liga o limite de requisições quando nada é dito", async () => {
		expect((await loadEnv()).AUTH_RATE_LIMIT).toBe("on");
	});

	describe("e-mail pelo Resend", () => {
		// O t3-env imprime o detalhe e lança um erro genérico: o detalhe é a
		// mensagem que quem configura lê.
		async function refusal() {
			const error = vi.spyOn(console, "error").mockImplementation(() => {});
			await expect(loadEnv()).rejects.toThrow(/Invalid environment variables/);
			const printed = JSON.stringify(error.mock.calls);
			error.mockRestore();
			return printed;
		}

		it("aceita a configuração completa", async () => {
			vi.stubEnv("EMAIL_TRANSPORT", "resend");
			vi.stubEnv("RESEND_API_KEY", "re_teste");
			vi.stubEnv("EMAIL_FROM", "Kodon Taiko <nao-responda@kodon.test>");

			const env = await loadEnv();
			expect(env.EMAIL_TRANSPORT).toBe("resend");
			expect(env.EMAIL_FROM).toBe("Kodon Taiko <nao-responda@kodon.test>");
		});

		it("aceita o remetente só com o endereço", async () => {
			vi.stubEnv("EMAIL_TRANSPORT", "resend");
			vi.stubEnv("RESEND_API_KEY", "re_teste");
			vi.stubEnv("EMAIL_FROM", "nao-responda@kodon.test");

			await expect(loadEnv()).resolves.toBeDefined();
		});

		it("recusa a chave sem o remetente", async () => {
			vi.stubEnv("EMAIL_TRANSPORT", "resend");
			vi.stubEnv("RESEND_API_KEY", "re_teste");

			expect(await refusal()).toContain(
				"RESEND_API_KEY e EMAIL_FROM precisam ser definidos juntos",
			);
		});

		it("recusa o remetente sem a chave, mesmo sem escolher o transporte", async () => {
			vi.stubEnv("EMAIL_FROM", "nao-responda@kodon.test");

			expect(await refusal()).toContain(
				"RESEND_API_KEY e EMAIL_FROM precisam ser definidos juntos",
			);
		});

		it("recusa o transporte sem a chave e o remetente", async () => {
			vi.stubEnv("EMAIL_TRANSPORT", "resend");

			expect(await refusal()).toContain(
				"EMAIL_TRANSPORT=resend exige RESEND_API_KEY e EMAIL_FROM",
			);
		});

		it("recusa um remetente que não é endereço de e-mail", async () => {
			vi.stubEnv("EMAIL_TRANSPORT", "resend");
			vi.stubEnv("RESEND_API_KEY", "re_teste");
			vi.stubEnv("EMAIL_FROM", "Kodon Taiko");

			expect(await refusal()).toContain("Nome <endereco@dominio>");
		});

		it("a chave e o remetente não escolhem o transporte sozinhos", async () => {
			vi.stubEnv("RESEND_API_KEY", "re_teste");
			vi.stubEnv("EMAIL_FROM", "nao-responda@kodon.test");

			expect((await loadEnv()).EMAIL_TRANSPORT).toBeUndefined();
		});
	});

	it("recusa uma URL de site inválida", async () => {
		vi.stubEnv("NEXT_PUBLIC_SITE_URL", "kodon.test");

		await expect(loadEnv()).rejects.toThrow(/Invalid environment variables/);
	});
});
