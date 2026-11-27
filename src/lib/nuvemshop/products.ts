/**
 * Product reads (server side).
 * Ref: https://tiendanube.github.io/api-documentation/resources/product
 */
import { NuvemshopError, nsRequest, nsRequestList } from "./client";
import type { NuvemshopCreds } from "./config";
import type { NSProduct, ProductQuery } from "./types";

/** Largest page the API accepts. */
export const MAX_PER_PAGE = 200;
/** Safety stop for the pagination loop (5000 products). */
const MAX_PAGES = 25;

export async function listProducts(
	creds: NuvemshopCreds,
	query: ProductQuery = {},
) {
	return nsRequestList<NSProduct>(creds, "/products", {
		per_page: query.per_page ?? MAX_PER_PAGE,
		page: query.page ?? 1,
		published: query.published ?? true,
	});
}

/** Every published product of the store, following the pagination. */
export async function listAllProducts(
	creds: NuvemshopCreds,
): Promise<NSProduct[]> {
	const all: NSProduct[] = [];
	for (let page = 1; page <= MAX_PAGES; page++) {
		const { data, hasNextPage } = await listProducts(creds, { page });
		all.push(...data);
		if (!hasNextPage || data.length === 0) break;
	}
	return all;
}

/** One product, straight from the API. null when it no longer exists. */
export async function getProduct(
	creds: NuvemshopCreds,
	id: number,
): Promise<NSProduct | null> {
	try {
		const { data } = await nsRequest<NSProduct>(creds, `/products/${id}`);
		return data;
	} catch (e) {
		if (e instanceof NuvemshopError && e.status === 404) return null;
		throw e;
	}
}
