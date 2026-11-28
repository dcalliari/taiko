import { afterEach, describe, expect, it, vi } from "vitest";
import { stubEnv } from "./testing";

/** `env` é validado uma vez, na carga: cada cenário recarrega os módulos. */
async function loadConfig(vars: Record<string, string> = {}) {
	stubEnv(vars);
	return import("./config");
}

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("credsFromEnv", () => {
	it("é null sem as variáveis da loja, o que significa modo MOCK", async () => {
		const { credsFromEnv } = await loadConfig();

		expect(credsFromEnv()).toBeNull();
	});

	it("lê o par loja e token", async () => {
		const { credsFromEnv } = await loadConfig({
			NUVEMSHOP_STORE_ID: "123",
			NUVEMSHOP_ACCESS_TOKEN: "tok",
		});

		expect(credsFromEnv()).toEqual({ storeId: "123", accessToken: "tok" });
	});

	it.each<Record<string, string>>([
		{ NUVEMSHOP_STORE_ID: "123" },
		{ NUVEMSHOP_ACCESS_TOKEN: "tok" },
	])("recusa iniciar com a loja pela metade: só %o", async (vars) => {
		await expect(loadConfig(vars)).rejects.toThrow(
			/Invalid environment variables/,
		);
	});

	it("recusa um id de loja que não é numérico", async () => {
		await expect(
			loadConfig({
				NUVEMSHOP_STORE_ID: "minha-loja",
				NUVEMSHOP_ACCESS_TOKEN: "tok",
			}),
		).rejects.toThrow(/Invalid environment variables/);
	});
});

describe("hosts", () => {
	it("usam a API brasileira, com a versão fixada, por padrão", async () => {
		const { apiBase, authHost } = await loadConfig();

		expect(apiBase("123")).toBe("https://api.nuvemshop.com.br/2025-03/123");
		expect(authHost()).toBe("https://www.nuvemshop.com.br");
	});

	it("trocam para a Tiendanube com NUVEMSHOP_REGION=intl", async () => {
		const { apiBase, authHost } = await loadConfig({
			NUVEMSHOP_REGION: "intl",
		});

		expect(apiBase("123")).toBe("https://api.tiendanube.com/2025-03/123");
		expect(authHost()).toBe("https://www.tiendanube.com");
	});
});

describe("userAgent", () => {
	it("identifica o app com o e-mail de contato", async () => {
		const { userAgent } = await loadConfig({
			NUVEMSHOP_APP_NAME: "Kodon Loja",
			NUVEMSHOP_CONTACT_EMAIL: "loja@example.com",
		});

		expect(userAgent()).toBe("Kodon Loja (loja@example.com)");
	});

	it("usa o endereço do site como contato quando não há e-mail", async () => {
		const { userAgent } = await loadConfig();

		expect(userAgent()).toBe("Kodon Taiko (https://kodon.test)");
	});
});

describe("appCredsFromEnv", () => {
	it("precisa do client id e do secret", async () => {
		const half = await loadConfig({ NUVEMSHOP_CLIENT_ID: "42" });
		expect(half.appCredsFromEnv()).toBeNull();

		const full = await loadConfig({
			NUVEMSHOP_CLIENT_ID: "42",
			NUVEMSHOP_CLIENT_SECRET: "s3cret",
		});
		expect(full.appCredsFromEnv()).toEqual({
			clientId: "42",
			clientSecret: "s3cret",
		});
	});
});
