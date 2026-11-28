/**
 * O catálogo como as páginas o leem: com cache no modo real, para a vitrine
 * não depender da API da Nuvemshop a cada acesso.
 *
 * O cache dura pouco e os webhooks de pedido e de produto o descartam na hora
 * (src/app/api/nuvemshop/webhooks/route.ts), então estoque e preço chegam à
 * vitrine em segundos. O checkout não passa por aqui: ele lê o estoque ao vivo.
 */
import { unstable_cache } from "next/cache";
import { credsFromEnv } from "@/lib/nuvemshop/config";
import { type Catalog, loadCatalog } from "./catalog";
import type { UIProduct } from "./catalogAdapter";

/** Tag do cache do catálogo, descartada pelos webhooks. */
export const CATALOG_TAG = "store-catalog";

/** Atraso máximo da vitrine quando nenhum webhook chega. */
const REVALIDATE_SECONDS = 60;

const loadStoreCatalog = unstable_cache(
	// O id da loja entra só para compor a chave: trocar de loja não pode
	// servir o catálogo da anterior. O token nunca é argumento, senão iria
	// para a chave do cache.
	async (_storeId: string) => loadCatalog(credsFromEnv()),
	["store-catalog"],
	{ tags: [CATALOG_TAG], revalidate: REVALIDATE_SECONDS },
);

export async function getCatalog(): Promise<Catalog> {
	const creds = credsFromEnv();
	// O catálogo mock já está em memória: não há o que guardar.
	return creds ? loadStoreCatalog(creds.storeId) : loadCatalog(null);
}

export interface ProductLookup {
	/** null quando o handle não existe no catálogo. */
	product: UIProduct | null;
	mock: boolean;
}

/** Um produto pelo handle da URL. */
export async function getProductByHandle(
	handle: string,
): Promise<ProductLookup> {
	const { products, mock } = await getCatalog();
	return { product: products.find((p) => p.handle === handle) ?? null, mock };
}
