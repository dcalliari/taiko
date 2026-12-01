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

	it("recusa uma URL de site inválida", async () => {
		vi.stubEnv("NEXT_PUBLIC_SITE_URL", "kodon.test");

		await expect(loadEnv()).rejects.toThrow(/Invalid environment variables/);
	});
});
