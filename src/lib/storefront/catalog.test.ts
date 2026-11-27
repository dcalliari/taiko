import { afterEach, describe, expect, it, vi } from "vitest";
import mockData from "../../data/store-mock.json";
import { jsonResponse, stubFetch, TEST_CREDS } from "../nuvemshop/testing";
import { loadCatalog, MOCK_PRODUCTS } from "./catalog";
import { localize } from "./catalogAdapter";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("loadCatalog", () => {
	it("serves the mock catalog, without any request, in MOCK mode", async () => {
		const { requests } = stubFetch();

		const catalog = await loadCatalog(null);

		expect(catalog.mock).toBe(true);
		expect(catalog.products).toBe(MOCK_PRODUCTS);
		expect(requests).toHaveLength(0);
	});

	it("serves the products of the store when there are credentials", async () => {
		stubFetch(
			jsonResponse([
				{
					id: 10,
					name: { pt: "Camiseta Kodon" },
					description: { pt: "<p>Algodão.</p>" },
					handle: { pt: "camiseta-kodon" },
					attributes: [],
					variants: [
						{
							id: 501,
							product_id: 10,
							price: "89.90",
							promotional_price: null,
							stock: 4,
							sku: null,
							values: [],
						},
					],
					images: [],
					categories: [],
					published: true,
				},
			]),
		);

		const catalog = await loadCatalog(TEST_CREDS);

		expect(catalog.mock).toBe(false);
		expect(catalog.products).toHaveLength(1);
		expect(catalog.products[0]).toMatchObject({
			id: "10",
			priceCents: 8990,
			totalStock: 4,
			provisional: false,
		});
	});
});

describe("mock catalog (src/data/store-mock.json)", () => {
	it("is flagged as provisional, so the UI can say the data is a placeholder", () => {
		expect(mockData.provisional).toBe(true);
		expect(MOCK_PRODUCTS.every((p) => p.provisional)).toBe(true);
	});

	it("has every product sellable, priced, categorized and named in pt and ja", () => {
		expect(MOCK_PRODUCTS.length).toBeGreaterThan(0);
		for (const product of MOCK_PRODUCTS) {
			expect(product.available, product.handle).toBe(true);
			expect(product.priceCents, product.handle).toBeGreaterThan(0);
			expect(product.categories, product.handle).toHaveLength(1);
			expect(product.images[0].src, product.handle).toMatch(/^https:\/\//);
			for (const language of ["pt", "ja"]) {
				expect(product.name[language], product.handle).toBeTruthy();
				expect(product.description[language], product.handle).toBeTruthy();
				expect(localize(product.categories[0].name, language)).toBeTruthy();
			}
		}
	});

	it("has unique handles and variant ids", () => {
		const handles = MOCK_PRODUCTS.map((p) => p.handle);
		const variantIds = MOCK_PRODUCTS.flatMap((p) =>
			p.variants.map((v) => v.id),
		);
		expect(new Set(handles).size).toBe(handles.length);
		expect(new Set(variantIds).size).toBe(variantIds.length);
	});

	it("exercises variations, stock above 1 and a sold out variant", () => {
		const variants = MOCK_PRODUCTS.flatMap((p) => p.variants);
		expect(MOCK_PRODUCTS.some((p) => p.options.length > 0)).toBe(true);
		expect(variants.some((v) => (v.stock ?? 0) > 1)).toBe(true);
		expect(variants.some((v) => v.stock === 0)).toBe(true);
		expect(variants.some((v) => v.stock === null)).toBe(true);
	});
});
