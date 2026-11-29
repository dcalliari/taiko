import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubEnv, stubFetch } from "@/lib/nuvemshop/testing";

const DEV = {
	NODE_ENV: "development",
	NUVEMSHOP_CLIENT_ID: "4242",
	NUVEMSHOP_CLIENT_SECRET: "app-secret",
};

const STATE = "a".repeat(64);

function callbackRequest({
	code = "the-code",
	state = STATE,
	cookieState = STATE,
}: {
	code?: string | null;
	state?: string | null;
	cookieState?: string | null;
} = {}) {
	const url = new URL("http://localhost:3000/api/nuvemshop/callback");
	if (code) url.searchParams.set("code", code);
	if (state) url.searchParams.set("state", state);
	return new NextRequest(url, {
		headers: cookieState
			? { cookie: `nuvemshop_oauth_state=${cookieState}` }
			: {},
	});
}

async function callback(request: NextRequest, vars = DEV) {
	stubEnv(vars);
	const { GET } = await import("./route");
	return GET(request);
}

const TOKEN = {
	access_token: "store-token",
	token_type: "bearer",
	scope: "read_products,write_draft_orders",
	user_id: 987,
};

describe("GET /api/nuvemshop/callback", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	it("troca o código pelo token e mostra os valores para o .env.local", async () => {
		const { requests } = stubFetch(jsonResponse(TOKEN));

		const response = await callback(callbackRequest());

		expect(response.status).toBe(200);
		const text = await response.text();
		expect(text).toContain("NUVEMSHOP_STORE_ID=987");
		expect(text).toContain("NUVEMSHOP_ACCESS_TOKEN=store-token");
		expect(text).toContain("read_products,write_draft_orders");
		expect(requests[0].body).toMatchObject({ code: "the-code" });
	});

	it("não deixa a resposta com o token em cache nem em buscador", async () => {
		stubFetch(jsonResponse(TOKEN));

		const response = await callback(callbackRequest());

		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(response.headers.get("referrer-policy")).toBe("no-referrer");
		expect(response.headers.get("x-robots-tag")).toBe("noindex");
	});

	it("apaga o cookie do state depois de usado", async () => {
		stubFetch(jsonResponse(TOKEN));

		const response = await callback(callbackRequest());

		expect(response.headers.get("set-cookie")).toMatch(
			/nuvemshop_oauth_state=;.*Max-Age=0/,
		);
	});

	it.each([
		["sem o cookie de quem iniciou", { cookieState: null }],
		["com um state diferente do enviado", { state: "b".repeat(64) }],
		["sem state", { state: null }],
	])("recusa o retorno %s, sem gastar o código", async (_case, overrides) => {
		const { requests } = stubFetch();

		const response = await callback(callbackRequest(overrides));

		expect(response.status).toBe(403);
		expect(await response.text()).toContain("/api/nuvemshop/install");
		expect(requests).toHaveLength(0);
	});

	it("responde 400 quando a Nuvemshop não manda o código", async () => {
		const { requests } = stubFetch();

		const response = await callback(callbackRequest({ code: null }));

		expect(response.status).toBe(400);
		expect(requests).toHaveLength(0);
	});

	it("responde 502, sem vazar o detalhe, quando a troca do código falha", async () => {
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		stubFetch(jsonResponse({ error: "invalid_grant" }, { status: 400 }));

		const response = await callback(callbackRequest());

		expect(response.status).toBe(502);
		const text = await response.text();
		expect(text).not.toContain("invalid_grant");
		expect(text).not.toContain("app-secret");
		expect(logged).toHaveBeenCalled();
	});

	it("fica desligado em produção e não troca o código", async () => {
		const { requests } = stubFetch();

		const response = await callback(callbackRequest(), {
			...DEV,
			NODE_ENV: "production",
		});

		expect(response.status).toBe(404);
		expect(await response.text()).not.toContain("NUVEMSHOP_ACCESS_TOKEN");
		expect(requests).toHaveLength(0);
	});
});
