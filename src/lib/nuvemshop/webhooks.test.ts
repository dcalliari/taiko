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

/** Signs a body the way Nuvemshop does. */
function sign(body: string, secret: string = SECRET): string {
	return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

describe("verifyHmac", () => {
	const body = '{"store_id":123,"event":"order/paid","id":9}';

	it("accepts the signature of the exact body", async () => {
		expect(await verifyHmac(body, sign(body), SECRET)).toBe(true);
	});

	it("accepts a body with accents, signed as UTF-8", async () => {
		const accented = '{"note":"São João ação 鼓動"}';
		expect(await verifyHmac(accented, sign(accented), SECRET)).toBe(true);
	});

	it("refuses a body changed after it was signed", async () => {
		expect(await verifyHmac(`${body} `, sign(body), SECRET)).toBe(false);
	});

	it("refuses a signature made with another secret", async () => {
		expect(await verifyHmac(body, sign(body, "other"), SECRET)).toBe(false);
	});

	it("refuses a missing or malformed signature", async () => {
		expect(await verifyHmac(body, null, SECRET)).toBe(false);
		expect(await verifyHmac(body, "", SECRET)).toBe(false);
		expect(await verifyHmac(body, "not-hex", SECRET)).toBe(false);
		expect(await verifyHmac(body, sign(body).slice(2), SECRET)).toBe(false);
	});

	it("refuses everything while the secret is not configured", async () => {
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

	it("answers 401 to an unsigned or forged notification", async () => {
		const body = '{"store_id":123,"event":"order/paid"}';
		expect(await receiveWebhook(body, null, CONFIG)).toEqual({ status: 401 });
		expect(await receiveWebhook(body, sign(body, "forged"), CONFIG)).toEqual({
			status: 401,
		});
	});

	it("answers 400 to a signed body that is not a JSON object", async () => {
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
	])("%s invalidates the catalog", async (event) => {
		expect(await receive({ store_id: 123, event, id: 9 })).toEqual({
			status: 200,
			event,
			storeId: "123",
			resourceId: 9,
			invalidatesCatalog: true,
		});
	});

	it("acknowledges other events without touching the catalog", async () => {
		const outcome = await receive({ store_id: 123, event: "app/uninstalled" });
		expect(outcome).toMatchObject({ status: 200, invalidatesCatalog: false });
	});

	it("acknowledges the privacy webhooks, which carry no event name", async () => {
		const outcome = await receive({ store_id: 123, customer: { id: 1 } });
		expect(outcome).toEqual({
			status: 200,
			event: null,
			storeId: "123",
			resourceId: null,
			invalidatesCatalog: false,
		});
	});

	it("acknowledges but ignores a notification about another store", async () => {
		const outcome = await receive({ store_id: 999, event: "product/updated" });
		expect(outcome).toMatchObject({
			status: 200,
			storeId: "999",
			invalidatesCatalog: false,
		});
	});

	it("never invalidates while this site has no store configured", async () => {
		const outcome = await receive(
			{ store_id: 123, event: "product/updated" },
			{ secret: SECRET, storeId: null },
		);
		expect(outcome).toMatchObject({ status: 200, invalidatesCatalog: false });
	});
});

describe("webhookUrl", () => {
	it("is the receiver path on the public site", () => {
		expect(webhookUrl("https://kodon.example")).toBe(
			"https://kodon.example/api/webhooks",
		);
		expect(webhookUrl("https://kodon.example/")).toBe(
			"https://kodon.example/api/webhooks",
		);
		expect(webhookUrl("https://localhostel.example")).toBe(
			"https://localhostel.example/api/webhooks",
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
	])("refuses %s, which Nuvemshop would not call", (siteUrl) => {
		expect(() => webhookUrl(siteUrl)).toThrow("public HTTPS");
	});
});

describe("syncWebhooks", () => {
	const RECEIVER = "https://kodon.example/api/webhooks";

	it("registers every event on a store that has none", async () => {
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

	it("does nothing when run again", async () => {
		const { requests } = stubFetch(
			jsonResponse(
				WEBHOOK_EVENTS.map((event, i) => ({ id: i + 1, event, url: RECEIVER })),
			),
		);

		const report = await syncWebhooks(TEST_CREDS, RECEIVER);

		expect(report.unchanged).toEqual(WEBHOOK_EVENTS);
		expect(requests).toHaveLength(1);
	});

	it("moves an event from a previous domain instead of duplicating it", async () => {
		const others = WEBHOOK_EVENTS.filter((e) => e !== "order/paid");
		const { requests } = stubFetch(
			jsonResponse([
				{
					id: 50,
					event: "order/paid",
					url: "https://old.example/api/webhooks",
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

	it("stops at the first failure, so the report never hides a gap", async () => {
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
