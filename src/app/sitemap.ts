import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { absoluteUrl, languageAlternates } from "@/lib/seo";
import { getCatalogOrNull } from "@/lib/storefront/cachedCatalog";
import { productPath } from "@/lib/storefront/paths";

// Os produtos mudam sem novo build: o sitemap é montado a cada pedido, sobre
// o catálogo em cache.
export const dynamic = "force-dynamic";

// Rotas públicas indexáveis, sem prefixo de idioma. Página nova entra aqui.
const pathnames = ["/", "/loja"];

/** Páginas de produto da loja real. O catálogo provisório não é indexado. */
async function productPathnames(): Promise<string[]> {
	const catalog = await getCatalogOrNull();
	if (!catalog || catalog.mock) return [];
	return catalog.products.map((product) => productPath(product.handle));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	return [...pathnames, ...(await productPathnames())].flatMap((pathname) =>
		routing.locales.map((locale) => ({
			url: absoluteUrl(locale, pathname),
			alternates: { languages: languageAlternates(pathname) },
		})),
	);
}
