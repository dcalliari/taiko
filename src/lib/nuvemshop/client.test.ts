import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	MAX_RETRIES,
	NuvemshopError,
	nsRequest,
	nsRequestList,
} from "./client";
import { jsonResponse, stubFetch, TEST_CREDS } from "./testing";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

/** Leva a requisição até o fim enquanto o relógio falso pula as esperas. */
async function settle<T>(promise: Promise<T>): Promise<T> {
	// Tratada desde já: ela pode rejeitar com os timers ainda rodando.
	promise.catch(() => {});
	await vi.runAllTimersAsync();
	return promise;
}

describe("nsRequest", () => {
	it("envia os cabeçalhos obrigatórios e a query para a URL versionada da loja", async () => {
		const { requests } = stubFetch(jsonResponse([{ id: 1 }]));

		const result = await nsRequest(TEST_CREDS, "/products", {
			query: { page: 2, published: true, q: undefined },
		});

		expect(result.data).toEqual([{ id: 1 }]);
		expect(requests).toHaveLength(1);
		expect(requests[0].method).toBe("GET");
		expect(requests[0].url.toString()).toBe(
			"https://api.nuvemshop.com.br/2025-03/123/products?page=2&published=true",
		);
		expect(requests[0].headers).toEqual({
			Authentication: "bearer test-token",
			"User-Agent": "Kodon Taiko (https://kodon.test)",
			Accept: "application/json",
		});
	});

	it("envia o corpo em JSON com o tipo de conteúdo", async () => {
		const { requests } = stubFetch(jsonResponse({ id: 9 }, { status: 201 }));

		await nsRequest(TEST_CREDS, "/webhooks", {
			method: "POST",
			body: { event: "order/paid" },
		});

		expect(requests[0].body).toEqual({ event: "order/paid" });
		expect(requests[0].headers["Content-Type"]).toBe(
			"application/json; charset=utf-8",
		);
	});

	it("lê os cabeçalhos de paginação", async () => {
		stubFetch(
			jsonResponse([], {
				headers: {
					"x-total-count": "431",
					link: '<https://api.nuvemshop.com.br/2025-03/123/products?page=2>; rel="next"',
				},
			}),
		);

		const result = await nsRequest(TEST_CREDS, "/products");

		expect(result.totalCount).toBe(431);
		expect(result.hasNextPage).toBe(true);
	});

	it("espera o que o limite de requisições pede e repete depois de um 429", async () => {
		const { requests } = stubFetch(
			jsonResponse(
				{},
				{ status: 429, headers: { "x-rate-limit-reset": "700" } },
			),
			jsonResponse({ ok: true }),
		);

		const promise = nsRequest(TEST_CREDS, "/draft_orders", {
			method: "POST",
			body: {},
		});
		await vi.advanceTimersByTimeAsync(699);
		expect(requests).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);

		expect((await promise).data).toEqual({ ok: true });
		expect(requests).toHaveLength(2);
	});

	it("repete uma leitura depois de erro do servidor ou falha de rede", async () => {
		const { requests } = stubFetch(
			jsonResponse({}, { status: 503 }),
			new TypeError("fetch failed"),
			jsonResponse({ id: 7 }),
		);

		const result = await settle(nsRequest(TEST_CREDS, "/products/7"));

		expect(result.data).toEqual({ id: 7 });
		expect(requests).toHaveLength(3);
	});

	it("nunca repete uma escrita depois de erro do servidor: ela pode ter sido aplicada", async () => {
		const { requests } = stubFetch(jsonResponse({}, { status: 500 }));

		await expect(
			settle(
				nsRequest(TEST_CREDS, "/draft_orders", { method: "POST", body: {} }),
			),
		).rejects.toMatchObject({ name: "NuvemshopError", status: 500 });
		expect(requests).toHaveLength(1);
	});

	it("nunca repete uma escrita depois de falha de rede", async () => {
		const { requests } = stubFetch(new TypeError("fetch failed"));

		await expect(
			settle(
				nsRequest(TEST_CREDS, "/draft_orders", { method: "POST", body: {} }),
			),
		).rejects.toThrow("fetch failed");
		expect(requests).toHaveLength(1);
	});

	it("desiste depois das repetições e informa status e corpo", async () => {
		const { requests } = stubFetch(
			...Array.from({ length: MAX_RETRIES + 1 }, () =>
				jsonResponse({ description: "Too Many Requests" }, { status: 429 }),
			),
		);

		const error = await settle(nsRequest(TEST_CREDS, "/products")).catch(
			(e: unknown) => e,
		);

		expect(error).toBeInstanceOf(NuvemshopError);
		expect((error as NuvemshopError).status).toBe(429);
		expect((error as NuvemshopError).body).toContain("Too Many Requests");
		expect(requests).toHaveLength(MAX_RETRIES + 1);
	});

	it("não repete um erro do cliente", async () => {
		const { requests } = stubFetch(
			jsonResponse({ code: 403, message: "Forbidden" }, { status: 403 }),
		);

		await expect(nsRequest(TEST_CREDS, "/draft_orders")).rejects.toMatchObject({
			status: 403,
		});
		expect(requests).toHaveLength(1);
	});

	it("mantém o token da loja fora do erro", async () => {
		stubFetch(jsonResponse({ message: "Unauthorized" }, { status: 401 }));

		const error = await nsRequest(TEST_CREDS, "/products").catch(
			(e: unknown) => e,
		);

		expect(JSON.stringify(error)).not.toContain("test-token");
		expect(String(error)).not.toContain("test-token");
	});

	it("limita cada tentativa com um tempo máximo", async () => {
		const { fetchMock } = stubFetch(jsonResponse({}));

		await nsRequest(TEST_CREDS, "/products");

		expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
	});
});

describe("nsRequestList", () => {
	it("trata o 404 'Last page is 0' como lista vazia", async () => {
		stubFetch(
			jsonResponse(
				{ code: 404, message: "Not Found", description: "Last page is 0" },
				{ status: 404 },
			),
		);

		const result = await nsRequestList(TEST_CREDS, "/products");

		expect(result).toEqual({ data: [], totalCount: 0, hasNextPage: false });
	});

	it("continua falhando em qualquer outro 404", async () => {
		stubFetch(
			jsonResponse({ code: 404, message: "Not Found" }, { status: 404 }),
		);

		await expect(nsRequestList(TEST_CREDS, "/products")).rejects.toBeInstanceOf(
			NuvemshopError,
		);
	});
});
