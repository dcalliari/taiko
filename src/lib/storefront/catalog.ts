/**
 * Source of the catalog: the Nuvemshop store when the credentials are set, or
 * the mock catalog (src/data/store-mock.json, placeholder products flagged as
 * provisional) in MOCK mode. Server only in real mode, since it uses the
 * access token; what it returns is already safe to hand to the browser.
 *
 * No caching here: the caller wraps `loadCatalog` in the cache of its runtime
 * and drops it when a webhook reports a change.
 */
import mockData from "../../data/store-mock.json";
import type { NuvemshopCreds } from "../nuvemshop/config";
import { listAllProducts } from "../nuvemshop/products";
import {
	adaptMockCatalog,
	adaptProduct,
	type MockCatalog,
	type UIProduct,
} from "./catalogAdapter";

export const MOCK_PRODUCTS: UIProduct[] = adaptMockCatalog(
	mockData as MockCatalog,
);

export interface Catalog {
	products: UIProduct[];
	/** The products are the mock catalog, not a real store. */
	mock: boolean;
}

export async function loadCatalog(
	creds: NuvemshopCreds | null,
): Promise<Catalog> {
	if (!creds) return { products: MOCK_PRODUCTS, mock: true };
	const products = await listAllProducts(creds);
	return { products: products.map(adaptProduct), mock: false };
}
