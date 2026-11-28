import { afterEach, describe, expect, it, vi } from "vitest";
import { createDraftOrder } from "./draftOrders";
import { jsonResponse, stubFetch, TEST_CREDS } from "./testing";

afterEach(() => {
	vi.unstubAllGlobals();
});

const CONTACT = {
	firstName: "Aiko",
	lastName: "Tanaka",
	email: "aiko@example.com",
};

const ONE_ITEM = [{ variantId: 1, quantity: 1 }];

describe("createDraftOrder", () => {
	it("cria um rascunho não pago com as variações e o contato", async () => {
		const { requests } = stubFetch(
			jsonResponse(
				{ id: 77, checkout_url: "https://loja.example/checkout/v3/start/77" },
				{ status: 201 },
			),
		);

		const draft = await createDraftOrder(
			TEST_CREDS,
			[
				{ variantId: 501, quantity: 2 },
				{ variantId: 502, quantity: 1 },
			],
			{ ...CONTACT, phone: "(91) 99999-0000" },
		);

		expect(draft).toEqual({
			id: 77,
			checkoutUrl: "https://loja.example/checkout/v3/start/77",
		});
		expect(requests[0].method).toBe("POST");
		expect(requests[0].url.pathname).toBe("/2025-03/123/draft_orders");
		expect(requests[0].body).toEqual({
			contact_name: "Aiko",
			contact_lastname: "Tanaka",
			contact_email: "aiko@example.com",
			contact_phone: "(91) 99999-0000",
			payment_status: "unpaid",
			products: [
				{ variant_id: 501, quantity: 2 },
				{ variant_id: 502, quantity: 1 },
			],
		});
	});

	it("deixa o telefone de fora quando não há", async () => {
		const { requests } = stubFetch(
			jsonResponse({ id: 1, checkout_url: "https://loja.example/c" }),
		);

		await createDraftOrder(TEST_CREDS, ONE_ITEM, CONTACT);

		expect(requests[0].body).not.toHaveProperty("contact_phone");
	});

	it("recorre à URL de checkout abandonado", async () => {
		stubFetch(
			jsonResponse({
				id: 1,
				abandoned_checkout_url: "https://loja.example/abandoned/1",
			}),
		);

		const draft = await createDraftOrder(TEST_CREDS, ONE_ITEM, CONTACT);

		expect(draft.checkoutUrl).toBe("https://loja.example/abandoned/1");
	});

	it("torna absoluta uma URL sem esquema, para o navegador sair do site", async () => {
		stubFetch(jsonResponse({ id: 1, checkout_url: "loja.example/checkout/1" }));

		const draft = await createDraftOrder(TEST_CREDS, ONE_ITEM, CONTACT);

		expect(draft.checkoutUrl).toBe("https://loja.example/checkout/1");
	});

	it("recusa uma URL de checkout que não é https", async () => {
		stubFetch(jsonResponse({ id: 1, checkout_url: "http://loja.example/c" }));

		await expect(
			createDraftOrder(TEST_CREDS, ONE_ITEM, CONTACT),
		).rejects.toThrow("não é https");
	});

	it("falha quando a resposta não traz URL de checkout", async () => {
		stubFetch(jsonResponse({ id: 1 }));

		await expect(
			createDraftOrder(TEST_CREDS, ONE_ITEM, CONTACT),
		).rejects.toThrow("sem URL de checkout");
	});

	it("deixa subir o 403 de um token sem o scope de draft orders", async () => {
		stubFetch(
			jsonResponse({ code: 403, message: "Forbidden" }, { status: 403 }),
		);

		await expect(
			createDraftOrder(TEST_CREDS, ONE_ITEM, CONTACT),
		).rejects.toMatchObject({ name: "NuvemshopError", status: 403 });
	});
});
