import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubFetch, TEST_CREDS } from "./testing";
import {
	receiveWebhook,
	syncWebhooks,
	verifyHmac,
	WEBHOOK_EVENTS,
	webhookUrl,
} from "./webhooks";

afterEach(() => {
	vi.unstubAllGlobals();
});

const SECRET = "app-secret";
const CONFIG = { secret: SECRET, storeId: "123" };

/** Assina um corpo do jeito que a Nuvemshop assina. */
function sign(body: string, secret: string = SECRET): string {
	return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

describe("verifyHmac", () => {
	const body = '{"store_id":123,"event":"order/paid","id":9}';

	it("aceita a assinatura do corpo exato", async () => {
		expect(await verifyHmac(body, sign(body), SECRET)).toBe(true);
	});

	it("aceita um corpo com acentos, assinado em UTF-8", async () => {
		const accented = '{"note":"São João ação 鼓動"}';
		expect(await verifyHmac(accented, sign(accented), SECRET)).toBe(true);
	});

	it("recusa um corpo alterado depois de assinado", async () => {
		expect(await verifyHmac(`${body} `, sign(body), SECRET)).toBe(false);
	});

	it("recusa uma assinatura feita com outro secret", async () => {
		expect(await verifyHmac(body, sign(body, "other"), SECRET)).toBe(false);
	});

	it("recusa assinatura ausente ou malformada", async () => {
		expect(await verifyHmac(body, null, SECRET)).toBe(false);
		expect(await verifyHmac(body, "", SECRET)).toBe(false);
		expect(await verifyHmac(body, "not-hex", SECRET)).toBe(false);
		expect(await verifyHmac(body, sign(body).slice(2), SECRET)).toBe(false);
	});

	it("recusa tudo enquanto o secret não está configurado", async () => {
		expect(await verifyHmac(body, sign(body, ""), "")).toBe(false);
		expect(await verifyHmac(body, sign(body), undefined)).toBe(false);
	});
});

describe("receiveWebhook", () => {
	function receive(
		payload: unknown,
		config: { secret: string; storeId: string | null } = CONFIG,
	) {
		const body = JSON.stringify(payload);
		return receiveWebhook(body, sign(body), config);
	}

	it("responde 401 a uma notificação sem assinatura ou forjada", async () => {
		const body = '{"store_id":123,"event":"order/paid"}';
		expect(await receiveWebhook(body, null, CONFIG)).toEqual({ status: 401 });
		expect(await receiveWebhook(body, sign(body, "forged"), CONFIG)).toEqual({
			status: 401,
		});
	});

	it("responde 400 a um corpo assinado que não é um objeto JSON", async () => {
		for (const body of ["not json", "null", "42"]) {
			expect(await receiveWebhook(body, sign(body), CONFIG)).toEqual({
				status: 400,
			});
		}
	});

	it.each([
		"order/created",
		"order/paid",
		"order/cancelled",
		"product/created",
		"product/updated",
		"product/deleted",
	])("%s descarta o catálogo", async (event) => {
		expect(await receive({ store_id: 123, event, id: 9 })).toEqual({
			status: 200,
			event,
			storeId: "123",
			resourceId: 9,
			invalidatesCatalog: true,
		});
	});

	it("confirma os outros eventos sem mexer no catálogo", async () => {
		const outcome = await receive({ store_id: 123, event: "app/uninstalled" });
		expect(outcome).toMatchObject({ status: 200, invalidatesCatalog: false });
	});

	it("confirma os webhooks de privacidade, que não trazem nome de evento", async () => {
		const outcome = await receive({ store_id: 123, customer: { id: 1 } });
		expect(outcome).toEqual({
			status: 200,
			event: null,
			storeId: "123",
			resourceId: null,
			invalidatesCatalog: false,
		});
	});

	it("confirma mas ignora uma notificação de outra loja", async () => {
		const outcome = await receive({ store_id: 999, event: "product/updated" });
		expect(outcome).toMatchObject({
			status: 200,
			storeId: "999",
			invalidatesCatalog: false,
		});
	});

	it("nunca descarta o catálogo enquanto o site não tem loja configurada", async () => {
		const outcome = await receive(
			{ store_id: 123, event: "product/updated" },
			{ secret: SECRET, storeId: null },
		);
		expect(outcome).toMatchObject({ status: 200, invalidatesCatalog: false });
	});
});

describe("webhookUrl", () => {
	it("é o caminho do receptor no site público", () => {
		expect(webhookUrl("https://kodon.example")).toBe(
			"https://kodon.example/api/nuvemshop/webhooks",
		);
		expect(webhookUrl("https://kodon.example/")).toBe(
			"https://kodon.example/api/nuvemshop/webhooks",
		);
		expect(webhookUrl("https://localhostel.example")).toBe(
			"https://localhostel.example/api/nuvemshop/webhooks",
		);
	});

	it.each([
		"http://kodon.example",
		"http://localhost:3000",
		"https://localhost:3000",
		"https://127.0.0.1",
		"https://[::1]:3000",
		"https://kodon.local",
		"https://kodon.localhost",
	])("recusa %s, que a Nuvemshop não chamaria", (siteUrl) => {
		expect(() => webhookUrl(siteUrl)).toThrow("HTTPS pública");
	});
});

describe("syncWebhooks", () => {
	const RECEIVER = "https://kodon.example/api/nuvemshop/webhooks";

	it("registra todos os eventos em uma loja que não tem nenhum", async () => {
		const { requests } = stubFetch(
			jsonResponse({ description: "Last page is 0" }, { status: 404 }),
			...WEBHOOK_EVENTS.map(() => jsonResponse({ id: 1 }, { status: 201 })),
		);

		const report = await syncWebhooks(TEST_CREDS, RECEIVER);

		expect(report.created).toEqual(WEBHOOK_EVENTS);
		expect(report.updated).toEqual([]);
		expect(report.unchanged).toEqual([]);
		const posts = requests.slice(1);
		expect(posts.every((r) => r.method === "POST")).toBe(true);
		expect(posts.map((r) => r.body)).toEqual(
			WEBHOOK_EVENTS.map((event) => ({ event, url: RECEIVER })),
		);
	});

	it("não faz nada quando é rodada de novo", async () => {
		const { requests } = stubFetch(
			jsonResponse(
				WEBHOOK_EVENTS.map((event, i) => ({ id: i + 1, event, url: RECEIVER })),
			),
		);

		const report = await syncWebhooks(TEST_CREDS, RECEIVER);

		expect(report.unchanged).toEqual(WEBHOOK_EVENTS);
		expect(requests).toHaveLength(1);
	});

	it("move um evento de um domínio anterior em vez de duplicá-lo", async () => {
		const others = WEBHOOK_EVENTS.filter((e) => e !== "order/paid");
		const { requests } = stubFetch(
			jsonResponse([
				{
					id: 50,
					event: "order/paid",
					url: "https://old.example/api/nuvemshop/webhooks",
				},
				...others.map((event, i) => ({ id: i + 1, event, url: RECEIVER })),
			]),
			jsonResponse({ id: 50 }),
		);

		const report = await syncWebhooks(TEST_CREDS, RECEIVER);

		expect(report.updated).toEqual(["order/paid"]);
		expect(report.created).toEqual([]);
		expect(requests[1].method).toBe("PUT");
		expect(requests[1].url.pathname).toBe("/2025-03/123/webhooks/50");
		expect(requests[1].body).toEqual({ event: "order/paid", url: RECEIVER });
	});

	it("para na primeira falha, para o relatório nunca esconder um buraco", async () => {
		stubFetch(
			jsonResponse([]),
			jsonResponse({ id: 1 }, { status: 201 }),
			jsonResponse({ url: ["is invalid"] }, { status: 422 }),
		);

		await expect(syncWebhooks(TEST_CREDS, RECEIVER)).rejects.toMatchObject({
			status: 422,
		});
	});
});
