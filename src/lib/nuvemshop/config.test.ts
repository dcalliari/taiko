import { afterEach, describe, expect, it, vi } from "vitest";
import {
	apiBase,
	appCredsFromEnv,
	appUrl,
	authHost,
	credsFromEnv,
	isConfigured,
	userAgent,
} from "./config";

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("credsFromEnv", () => {
	it("is null without the store variables, which means MOCK mode", () => {
		vi.stubEnv("NUVEMSHOP_STORE_ID", "");
		vi.stubEnv("NUVEMSHOP_ACCESS_TOKEN", "");
		expect(credsFromEnv()).toBeNull();
		expect(isConfigured()).toBe(false);
	});

	it("is null when only one of the two is set", () => {
		vi.stubEnv("NUVEMSHOP_STORE_ID", "123");
		vi.stubEnv("NUVEMSHOP_ACCESS_TOKEN", "");
		expect(credsFromEnv()).toBeNull();
	});

	it("reads the pair, ignoring stray whitespace from a pasted value", () => {
		vi.stubEnv("NUVEMSHOP_STORE_ID", " 123 ");
		vi.stubEnv("NUVEMSHOP_ACCESS_TOKEN", "tok\n");
		expect(credsFromEnv()).toEqual({ storeId: "123", accessToken: "tok" });
		expect(isConfigured()).toBe(true);
	});
});

describe("hosts", () => {
	it("default to the Brazilian API with the pinned version", () => {
		vi.stubEnv("NUVEMSHOP_REGION", "");
		expect(apiBase("123")).toBe("https://api.nuvemshop.com.br/2025-03/123");
		expect(authHost()).toBe("https://www.nuvemshop.com.br");
	});

	it("switch to Tiendanube with NUVEMSHOP_REGION=intl", () => {
		vi.stubEnv("NUVEMSHOP_REGION", "intl");
		expect(apiBase("123")).toBe("https://api.tiendanube.com/2025-03/123");
		expect(authHost()).toBe("https://www.tiendanube.com");
	});
});

describe("userAgent", () => {
	it("identifies the app with the contact e-mail", () => {
		vi.stubEnv("NUVEMSHOP_APP_NAME", "Kodon Loja");
		vi.stubEnv("NUVEMSHOP_CONTACT_EMAIL", "loja@example.com");
		expect(userAgent()).toBe("Kodon Loja (loja@example.com)");
	});

	it("falls back to the site URL as contact", () => {
		vi.stubEnv("NUVEMSHOP_APP_NAME", "");
		vi.stubEnv("NUVEMSHOP_CONTACT_EMAIL", "");
		vi.stubEnv("APP_URL", "https://kodon.example/");
		expect(userAgent()).toBe("Kodon Taiko (https://kodon.example)");
	});
});

describe("appUrl", () => {
	it("drops the trailing slash", () => {
		vi.stubEnv("APP_URL", "https://kodon.example//");
		expect(appUrl()).toBe("https://kodon.example");
	});

	it("is null when unset", () => {
		vi.stubEnv("APP_URL", "");
		expect(appUrl()).toBeNull();
	});
});

describe("appCredsFromEnv", () => {
	it("needs both the client id and the secret", () => {
		vi.stubEnv("NUVEMSHOP_CLIENT_ID", "42");
		vi.stubEnv("NUVEMSHOP_CLIENT_SECRET", "");
		expect(appCredsFromEnv()).toBeNull();
		vi.stubEnv("NUVEMSHOP_CLIENT_SECRET", "s3cret");
		expect(appCredsFromEnv()).toEqual({
			clientId: "42",
			clientSecret: "s3cret",
		});
	});
});
