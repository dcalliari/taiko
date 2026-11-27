import { afterEach, describe, expect, it, vi } from "vitest";
import { getProduct, listAllProducts } from "./products";
import { jsonResponse, stubFetch, TEST_CREDS } from "./testing";

afterEach(() => {
	vi.unstubAllGlobals();
});

const NEXT = { link: '<https://api.example/products?page=2>; rel="next"' };

describe("listAllProducts", () => {
	it("asks for published products in the largest page", async () => {
		const { requests } = stubFetch(jsonResponse([{ id: 1 }]));

		await listAllProducts(TEST_CREDS);

		expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({
			per_page: "200",
			page: "1",
			published: "true",
		});
	});

	it("follows the pagination until there is no next page", async () => {
		const { requests } = stubFetch(
			jsonResponse([{ id: 1 }, { id: 2 }], { headers: NEXT }),
			jsonResponse([{ id: 3 }], { headers: NEXT }),
			jsonResponse([{ id: 4 }]),
		);

		const products = await listAllProducts(TEST_CREDS);

		expect(products.map((p) => p.id)).toEqual([1, 2, 3, 4]);
		expect(requests.map((r) => r.url.searchParams.get("page"))).toEqual([
			"1",
			"2",
			"3",
		]);
	});

	it("returns an empty catalog for a store without products", async () => {
		stubFetch(
			jsonResponse(
				{ code: 404, description: "Last page is 0" },
				{ status: 404 },
			),
		);

		expect(await listAllProducts(TEST_CREDS)).toEqual([]);
	});
});

describe("getProduct", () => {
	it("reads one product by id", async () => {
		const { requests } = stubFetch(jsonResponse({ id: 55 }));

		expect(await getProduct(TEST_CREDS, 55)).toEqual({ id: 55 });
		expect(requests[0].url.pathname).toBe("/2025-03/123/products/55");
	});

	it("is null for a product removed from the store", async () => {
		stubFetch(
			jsonResponse({ code: 404, message: "Not Found" }, { status: 404 }),
		);

		expect(await getProduct(TEST_CREDS, 55)).toBeNull();
	});

	it("fails on other errors instead of reporting the product as missing", async () => {
		stubFetch(jsonResponse({ message: "Unauthorized" }, { status: 401 }));

		await expect(getProduct(TEST_CREDS, 55)).rejects.toMatchObject({
			status: 401,
		});
	});
});
