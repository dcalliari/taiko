/**
 * Origem do catálogo: a loja Nuvemshop quando há credenciais, ou o catálogo
 * provisório (src/data/store-mock.json, produtos fictícios sinalizados como
 * provisórios) no modo MOCK. No modo real roda só no servidor, porque usa o
 * token da loja; o que devolve já pode ir para o navegador.
 *
 * Sem cache aqui: quem serve as páginas usa `getCatalog`, de ./cachedCatalog.
 */
import mockData from "@/data/store-mock.json";
import type { NuvemshopCreds } from "@/lib/nuvemshop/config";
import { listAllProducts } from "@/lib/nuvemshop/products";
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
	/** Os produtos são o catálogo provisório, não uma loja real. */
	mock: boolean;
}

export async function loadCatalog(
	creds: NuvemshopCreds | null,
): Promise<Catalog> {
	if (!creds) return { products: MOCK_PRODUCTS, mock: true };
	const products = await listAllProducts(creds);
	return { products: products.map(adaptProduct), mock: false };
}
