import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_CART_LINES, MAX_LINE_QTY } from "../cart/cart";
import {
	jsonResponse,
	type RecordedRequest,
	stubFetch,
	TEST_CREDS,
} from "../nuvemshop/testing";
import type { NSProduct, NSVariant } from "../nuvemshop/types";
import { MOCK_PRODUCTS } from "./catalog";
import {
	type CheckoutRequest,
	findShortages,
	parseCheckoutRequest,
	startCheckout,
} from "./checkout";

afterEach(() => {
	vi.unstubAllGlobals();
});

const CONTACT = {
	firstName: "Aiko",
	lastName: "Tanaka",
	email: "aiko@example.com",
};

function variant(id: number, overrides: Partial<NSVariant> = {}): NSVariant {
	return {
		id,
		product_id: 10,
		price: "89.90",
		promotional_price: null,
		stock_management: true,
		stock: 5,
		sku: null,
		values: [],
		...overrides,
	};
}

function product(
	id: number,
	variants: NSVariant[],
	published = true,
): NSProduct {
	return {
		id,
		name: { pt: "Produto" },
		description: {},
		handle: { pt: `produto-${id}` },
		attributes: [],
		variants,
		images: [],
		categories: [],
		published,
	};
}

describe("parseCheckoutRequest", () => {
	const line = { productId: "10", variantId: "501", qty: 2 };

	it("accepts lines and contact, trimming the text", () => {
		const parsed = parseCheckoutRequest({
			lines: [line],
			contact: {
				firstName: " Aiko ",
				lastName: "Tanaka",
				email: " aiko@example.com ",
				phone: "(91) 99999-0000",
			},
		});

		expect(parsed).toEqual({
			ok: true,
			request: {
				lines: [line],
				contact: { ...CONTACT, phone: "(91) 99999-0000" },
			},
		});
	});

	it("keeps only what the server needs from each line", () => {
		const parsed = parseCheckoutRequest({
			lines: [{ ...line, priceCents: 1, name: { pt: "Barato" } }],
			contact: CONTACT,
		});

		expect(parsed.ok && parsed.request.lines).toEqual([line]);
	});

	it("merges lines of the same variant", () => {
		const parsed = parseCheckoutRequest({
			lines: [line, { ...line, qty: 3 }],
			contact: CONTACT,
		});

		expect(parsed.ok && parsed.request.lines).toEqual([{ ...line, qty: 5 }]);
	});

	it("treats an empty phone as no phone", () => {
		const parsed = parseCheckoutRequest({
			lines: [line],
			contact: { ...CONTACT, phone: "" },
		});

		expect(parsed.ok && parsed.request.contact).toEqual(CONTACT);
	});

	it.each([
		["invalid_payload", null],
		["invalid_payload", "text"],
		["invalid_payload", { contact: CONTACT }],
		["empty_cart", { lines: [], contact: CONTACT }],
		[
			"too_many_lines",
			{
				lines: Array.from({ length: MAX_CART_LINES + 1 }, (_, i) => ({
					...line,
					variantId: String(i + 1),
				})),
				contact: CONTACT,
			},
		],
		["invalid_line", { lines: [{ ...line, qty: 0 }], contact: CONTACT }],
		["invalid_line", { lines: [{ ...line, qty: 1.5 }], contact: CONTACT }],
		["invalid_line", { lines: [{ ...line, qty: "2" }], contact: CONTACT }],
		[
			"invalid_line",
			{ lines: [{ ...line, qty: MAX_LINE_QTY + 1 }], contact: CONTACT },
		],
		[
			"invalid_line",
			{ lines: [{ ...line, variantId: 501 }], contact: CONTACT },
		],
		["invalid_line", { lines: [{ ...line, productId: "" }], contact: CONTACT }],
		[
			"invalid_line",
			{
				lines: [line, { ...line, qty: MAX_LINE_QTY }],
				contact: CONTACT,
			},
		],
		[
			"invalid_line",
			{ lines: [line, { ...line, productId: "11" }], contact: CONTACT },
		],
		["invalid_contact", { lines: [line] }],
		[
			"invalid_contact",
			{ lines: [line], contact: { ...CONTACT, email: "aiko" } },
		],
		[
			"invalid_contact",
			{ lines: [line], contact: { ...CONTACT, firstName: "  " } },
		],
		[
			"invalid_contact",
			{ lines: [line], contact: { ...CONTACT, lastName: "" } },
		],
		[
			"invalid_contact",
			{ lines: [line], contact: { ...CONTACT, firstName: "a".repeat(101) } },
		],
		[
			"invalid_contact",
			{ lines: [line], contact: { ...CONTACT, phone: 91999 } },
		],
	])("answers %s", (error, body) => {
		expect(parseCheckoutRequest(body)).toEqual({ ok: false, error });
	});
});

describe("findShortages (live stock)", () => {
	it("is empty when every line can be delivered", async () => {
		const { requests } = stubFetch(
			jsonResponse(product(10, [variant(501, { stock: 2 }), variant(502)])),
		);

		const shortages = await findShortages(TEST_CREDS, [
			{ productId: "10", variantId: "501", qty: 2 },
			{ productId: "10", variantId: "502", qty: 1 },
		]);

		expect(shortages).toEqual([]);
		// Two variants of one product cost a single request.
		expect(requests).toHaveLength(1);
		expect(requests[0].url.pathname).toBe("/2025-03/123/products/10");
	});

	it("reports how many are left when there is less stock than asked", async () => {
		stubFetch(jsonResponse(product(10, [variant(501, { stock: 1 })])));

		expect(
			await findShortages(TEST_CREDS, [
				{ productId: "10", variantId: "501", qty: 3 },
			]),
		).toEqual([{ productId: "10", variantId: "501", availableQty: 1 }]);
	});

	it("never runs short of a variant with unlimited stock", async () => {
		stubFetch(
			jsonResponse(
				product(10, [variant(501, { stock: null, stock_management: false })]),
			),
		);

		expect(
			await findShortages(TEST_CREDS, [
				{ productId: "10", variantId: "501", qty: 50 },
			]),
		).toEqual([]);
	});

	it.each([
		[
			"a sold out variant",
			jsonResponse(product(10, [variant(501, { stock: 0 })])),
		],
		[
			"a variant removed from the product",
			jsonResponse(product(10, [variant(999)])),
		],
		[
			"a variant without price",
			jsonResponse(product(10, [variant(501, { price: null })])),
		],
		[
			"an unpublished product",
			jsonResponse(product(10, [variant(501)], false)),
		],
		[
			"a product removed from the store",
			jsonResponse({ code: 404, message: "Not Found" }, { status: 404 }),
		],
	])("reports %s as gone", async (_, response) => {
		stubFetch(response);

		expect(
			await findShortages(TEST_CREDS, [
				{ productId: "10", variantId: "501", qty: 1 },
			]),
		).toEqual([{ productId: "10", variantId: "501", availableQty: 0 }]);
	});

	it("reports a mock line left in the cart as gone, without asking the API", async () => {
		const { requests } = stubFetch();

		expect(
			await findShortages(TEST_CREDS, [
				{ productId: "bone-kodon", variantId: "bone-kodon", qty: 1 },
			]),
		).toEqual([
			{ productId: "bone-kodon", variantId: "bone-kodon", availableQty: 0 },
		]);
		expect(requests).toHaveLength(0);
	});

	it("fails, instead of emptying the cart, when the API is down", async () => {
		stubFetch(jsonResponse({ message: "Unauthorized" }, { status: 401 }));

		await expect(
			findShortages(TEST_CREDS, [
				{ productId: "10", variantId: "501", qty: 1 },
			]),
		).rejects.toMatchObject({ status: 401 });
	});
});

describe("startCheckout", () => {
	const request: CheckoutRequest = {
		lines: [
			{ productId: "10", variantId: "501", qty: 2 },
			{ productId: "20", variantId: "601", qty: 1 },
		],
		contact: CONTACT,
	};

	/** Answers the read of product 10 or 20, whichever is asked. */
	const productRead = (stockOf501: number) => (r: RecordedRequest) =>
		jsonResponse(
			r.url.pathname.endsWith("/products/10")
				? product(10, [variant(501, { stock: stockOf501 })])
				: product(20, [variant(601)]),
		);

	it("checks the stock live, creates the draft order and redirects", async () => {
		const { requests } = stubFetch(
			productRead(5),
			productRead(5),
			jsonResponse({
				id: 77,
				checkout_url: "https://loja.example/checkout/77",
			}),
		);

		const outcome = await startCheckout(request, TEST_CREDS);

		expect(outcome).toEqual({
			kind: "redirect",
			url: "https://loja.example/checkout/77",
		});
		expect(requests[2].method).toBe("POST");
		expect(requests[2].url.pathname).toBe("/2025-03/123/draft_orders");
		expect(requests[2].body).toMatchObject({
			contact_email: "aiko@example.com",
			products: [
				{ variant_id: 501, quantity: 2 },
				{ variant_id: 601, quantity: 1 },
			],
		});
	});

	it("creates no order when a line cannot be delivered", async () => {
		const { requests } = stubFetch(productRead(1), productRead(1));

		const outcome = await startCheckout(request, TEST_CREDS);

		expect(outcome).toEqual({
			kind: "unavailable",
			shortages: [{ productId: "10", variantId: "501", availableQty: 1 }],
		});
		expect(requests.every((r) => r.method === "GET")).toBe(true);
	});

	describe("MOCK mode", () => {
		const inStock = MOCK_PRODUCTS.flatMap((p) =>
			p.variants.map((v) => ({ p, v })),
		).find(({ v }) => v.stock !== null && v.stock > 0);
		const soldOut = MOCK_PRODUCTS.flatMap((p) =>
			p.variants.map((v) => ({ p, v })),
		).find(({ v }) => v.stock === 0);
		if (!inStock || !soldOut) throw new Error("mock catalog lost its fixtures");

		it("ends in a preview, without calling Nuvemshop", async () => {
			const { requests } = stubFetch();

			const outcome = await startCheckout(
				{
					lines: [{ productId: inStock.p.id, variantId: inStock.v.id, qty: 1 }],
					contact: CONTACT,
				},
				null,
			);

			expect(outcome).toEqual({ kind: "preview" });
			expect(requests).toHaveLength(0);
		});

		it("applies the stock of the mock catalog, like the real flow", async () => {
			const outcome = await startCheckout(
				{
					lines: [
						{
							productId: inStock.p.id,
							variantId: inStock.v.id,
							qty: (inStock.v.stock ?? 0) + 1,
						},
						{ productId: soldOut.p.id, variantId: soldOut.v.id, qty: 1 },
						{ productId: "unknown", variantId: "unknown", qty: 1 },
					],
					contact: CONTACT,
				},
				null,
			);

			expect(outcome).toEqual({
				kind: "unavailable",
				shortages: [
					{
						productId: inStock.p.id,
						variantId: inStock.v.id,
						availableQty: inStock.v.stock,
					},
					{ productId: soldOut.p.id, variantId: soldOut.v.id, availableQty: 0 },
					{ productId: "unknown", variantId: "unknown", availableQty: 0 },
				],
			});
		});
	});
});
