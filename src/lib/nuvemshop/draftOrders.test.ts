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

describe("createDraftOrder", () => {
	it("creates an unpaid draft with the variants and the contact", async () => {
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

	it("leaves the phone out when there is none", async () => {
		const { requests } = stubFetch(
			jsonResponse({ id: 1, checkout_url: "https://loja.example/c" }),
		);

		await createDraftOrder(
			TEST_CREDS,
			[{ variantId: 1, quantity: 1 }],
			CONTACT,
		);

		expect(requests[0].body).not.toHaveProperty("contact_phone");
	});

	it("falls back to the abandoned checkout URL", async () => {
		stubFetch(
			jsonResponse({
				id: 1,
				abandoned_checkout_url: "https://loja.example/abandoned/1",
			}),
		);

		const draft = await createDraftOrder(
			TEST_CREDS,
			[{ variantId: 1, quantity: 1 }],
			CONTACT,
		);

		expect(draft.checkoutUrl).toBe("https://loja.example/abandoned/1");
	});

	it("makes a URL without scheme absolute, so the browser leaves the site", async () => {
		stubFetch(jsonResponse({ id: 1, checkout_url: "loja.example/checkout/1" }));

		const draft = await createDraftOrder(
			TEST_CREDS,
			[{ variantId: 1, quantity: 1 }],
			CONTACT,
		);

		expect(draft.checkoutUrl).toBe("https://loja.example/checkout/1");
	});

	it("refuses a checkout URL that is not https", async () => {
		stubFetch(jsonResponse({ id: 1, checkout_url: "http://loja.example/c" }));

		await expect(
			createDraftOrder(TEST_CREDS, [{ variantId: 1, quantity: 1 }], CONTACT),
		).rejects.toThrow("not https");
	});

	it("fails when the answer has no checkout URL", async () => {
		stubFetch(jsonResponse({ id: 1 }));

		await expect(
			createDraftOrder(TEST_CREDS, [{ variantId: 1, quantity: 1 }], CONTACT),
		).rejects.toThrow("without a checkout URL");
	});

	it("surfaces the 403 of a token without the draft orders scope", async () => {
		stubFetch(
			jsonResponse({ code: 403, message: "Forbidden" }, { status: 403 }),
		);

		await expect(
			createDraftOrder(TEST_CREDS, [{ variantId: 1, quantity: 1 }], CONTACT),
		).rejects.toMatchObject({ name: "NuvemshopError", status: 403 });
	});
});
