import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createState, exchangeCode, installUrl, isSameState } from "./oauth";
import { jsonResponse, stubFetch } from "./testing";

beforeEach(() => {
	vi.stubEnv("NUVEMSHOP_REGION", "br");
	vi.stubEnv("NUVEMSHOP_CLIENT_ID", "4242");
	vi.stubEnv("NUVEMSHOP_CLIENT_SECRET", "app-secret");
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe("state", () => {
	it("is random and long enough not to be guessed", () => {
		const a = createState();
		const b = createState();
		expect(a).toMatch(/^[0-9a-f]{64}$/);
		expect(a).not.toBe(b);
	});

	it("only matches the exact value that was sent", () => {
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
	it("points to the authorization page of the app, carrying the state", () => {
		expect(installUrl("abc123")).toBe(
			"https://www.nuvemshop.com.br/apps/4242/authorize?state=abc123",
		);
	});

	it("fails clearly when the app is not configured", () => {
		vi.stubEnv("NUVEMSHOP_CLIENT_ID", "");
		expect(() => installUrl("abc")).toThrow("NUVEMSHOP_CLIENT_ID");
	});
});

describe("exchangeCode", () => {
	it("posts the code with the app credentials as JSON", async () => {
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

	it("fails when the code is refused, without leaking the secret", async () => {
		stubFetch(jsonResponse({ error: "invalid_grant" }, { status: 400 }));

		const error = await exchangeCode("expired").catch((e: unknown) => e);

		expect(String(error)).toContain("invalid_grant");
		expect(String(error)).not.toContain("app-secret");
	});

	it("fails when the answer is 200 but carries no token", async () => {
		stubFetch(jsonResponse({ error: "invalid_grant" }));

		await expect(exchangeCode("used")).rejects.toThrow("no token");
	});
});
