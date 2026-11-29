import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubEnv } from "@/lib/nuvemshop/testing";

const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({
	revalidateTag,
	unstable_cache: (fn: unknown) => fn,
}));

const SECRET = "app-secret";
const STORE = {
	NUVEMSHOP_CLIENT_SECRET: SECRET,
	NUVEMSHOP_STORE_ID: "123",
	NUVEMSHOP_ACCESS_TOKEN: "store-token",
};

function sign(body: string, secret = SECRET) {
	return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

function webhook(body: string, headers: Record<string, string> = {}) {
	return new Request("https://kodon.test/api/nuvemshop/webhooks", {
		method: "POST",
		body,
		headers: { "x-linkedstore-hmac-sha256": sign(body), ...headers },
	});
}

async function receive(request: Request, vars: Record<string, string> = STORE) {
	stubEnv(vars);
	const { POST } = await import("./route");
	return POST(request);
}

describe("POST /api/nuvemshop/webhooks", () => {
	beforeEach(() => {
		vi.spyOn(console, "info").mockImplementation(() => {});
		vi.spyOn(console, "error").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		revalidateTag.mockReset();
		vi.unstubAllEnvs();
	});

	it("descarta o catálogo em cache quando um produto da loja muda", async () => {
		const response = await receive(
			webhook('{"store_id":123,"event":"product/updated","id":9}'),
		);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(revalidateTag).toHaveBeenCalledExactlyOnceWith("store-catalog", {
			expire: 0,
		});
	});

	it("descarta o catálogo quando um pedido mexe no estoque", async () => {
		await receive(webhook('{"store_id":123,"event":"order/paid","id":4}'));

		expect(revalidateTag).toHaveBeenCalledOnce();
	});

	it("recusa uma notificação sem assinatura válida e não toca no cache", async () => {
		const body = '{"store_id":123,"event":"product/updated","id":9}';

		const response = await receive(
			webhook(body, { "x-linkedstore-hmac-sha256": sign(body, "forged") }),
		);

		expect(response.status).toBe(401);
		expect(revalidateTag).not.toHaveBeenCalled();
	});

	it("recusa tudo enquanto o secret do app não está configurado", async () => {
		const response = await receive(
			webhook('{"store_id":123,"event":"product/updated"}'),
			{},
		);

		expect(response.status).toBe(401);
	});

	it("confirma sem tocar no cache a notificação de outra loja", async () => {
		const response = await receive(
			webhook('{"store_id":999,"event":"product/updated","id":9}'),
		);

		expect(response.status).toBe(200);
		expect(revalidateTag).not.toHaveBeenCalled();
	});

	it("confirma os webhooks de privacidade", async () => {
		const response = await receive(
			webhook('{"store_id":123,"customer":{"id":1}}'),
		);

		expect(response.status).toBe(200);
		expect(revalidateTag).not.toHaveBeenCalled();
	});

	it("registra em erro a desinstalação do app, que invalida o token", async () => {
		const response = await receive(
			webhook('{"store_id":123,"event":"app/uninstalled"}'),
		);

		expect(response.status).toBe(200);
		expect(console.error).toHaveBeenCalledWith(
			expect.stringContaining("desinstalado"),
		);
	});

	it("responde 400 a um corpo assinado que não é JSON", async () => {
		const response = await receive(webhook("not json"));

		expect(response.status).toBe(400);
	});

	it("recusa um corpo grande demais para ser uma notificação", async () => {
		const response = await receive(webhook("x".repeat(64 * 1024 + 1)));

		expect(response.status).toBe(413);
		expect(revalidateTag).not.toHaveBeenCalled();
	});
});
