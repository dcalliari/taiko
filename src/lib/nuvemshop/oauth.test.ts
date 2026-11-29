import { afterEach, describe, expect, it, vi } from "vitest";
import { createState, isSameState } from "./oauth";
import { jsonResponse, stubEnv, stubFetch } from "./testing";

const APP = {
	NUVEMSHOP_CLIENT_ID: "4242",
	NUVEMSHOP_CLIENT_SECRET: "app-secret",
};

/** O módulo com o app configurado (ou não): `env` é lido na carga. */
async function loadOauth(vars: Record<string, string> = APP) {
	stubEnv(vars);
	return import("./oauth");
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe("state", () => {
	it("é aleatório e longo o bastante para não ser adivinhado", () => {
		const a = createState();
		const b = createState();
		expect(a).toMatch(/^[0-9a-f]{64}$/);
		expect(a).not.toBe(b);
	});

	it("só confere com o valor exato que foi enviado", () => {
		const state = createState();
		expect(isSameState(state, state)).toBe(true);
		expect(isSameState(state, createState())).toBe(false);
		expect(isSameState(state, state.slice(1))).toBe(false);
		expect(isSameState(state, null)).toBe(false);
		expect(isSameState(undefined, undefined)).toBe(false);
		expect(isSameState("", "")).toBe(false);
	});
});

describe("installUrl", () => {
	it("aponta para a página de autorização do app, levando o state", async () => {
		const { installUrl } = await loadOauth();

		expect(installUrl("abc123")).toBe(
			"https://www.nuvemshop.com.br/apps/4242/authorize?state=abc123",
		);
	});

	it("falha com clareza quando o app não está configurado", async () => {
		const { installUrl } = await loadOauth({});

		expect(() => installUrl("abc")).toThrow("NUVEMSHOP_CLIENT_ID");
	});
});

describe("exchangeCode", () => {
	it("envia o código com as credenciais do app, em JSON", async () => {
		const { exchangeCode } = await loadOauth();
		const { requests } = stubFetch(
			jsonResponse({
				access_token: "store-token",
				token_type: "bearer",
				scope: "read_products,write_draft_orders",
				user_id: 987,
			}),
		);

		const token = await exchangeCode("the-code");

		expect(token.access_token).toBe("store-token");
		expect(token.user_id).toBe(987);
		expect(requests[0].method).toBe("POST");
		expect(requests[0].url.toString()).toBe(
			"https://www.nuvemshop.com.br/apps/authorize/token",
		);
		expect(requests[0].body).toEqual({
			client_id: "4242",
			client_secret: "app-secret",
			grant_type: "authorization_code",
			code: "the-code",
		});
	});

	it("falha quando o código é recusado, sem vazar o secret", async () => {
		const { exchangeCode } = await loadOauth();
		stubFetch(jsonResponse({ error: "invalid_grant" }, { status: 400 }));

		const error = await exchangeCode("expired").catch((e: unknown) => e);

		expect(String(error)).toContain("invalid_grant");
		expect(String(error)).not.toContain("app-secret");
	});

	it("falha quando a resposta é 200 mas não traz token", async () => {
		const { exchangeCode } = await loadOauth();
		stubFetch(jsonResponse({ error: "invalid_grant" }));

		await expect(exchangeCode("used")).rejects.toThrow("não devolveu token");
	});

	it("falha antes de chamar a Nuvemshop quando o app não está configurado", async () => {
		const { exchangeCode } = await loadOauth({});
		const { requests } = stubFetch();

		await expect(exchangeCode("code")).rejects.toThrow("NUVEMSHOP_CLIENT_ID");
		expect(requests).toHaveLength(0);
	});
});
