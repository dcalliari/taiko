import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import ProductDetail from "@/components/store/ProductDetail";
import StoreUnavailable from "@/components/store/StoreUnavailable";
import { pageMetadata } from "@/lib/seo";
import { getProductByHandle } from "@/lib/storefront/cachedCatalog";
import { localize } from "@/lib/storefront/catalogAdapter";
import { productPath } from "@/lib/storefront/paths";

type ProductPageProps = PageProps<"/[locale]/loja/produto/[handle]">;

/** O handle como está no catálogo: o segmento da URL pode vir codificado. */
function decodeHandle(segment: string): string {
	try {
		return decodeURIComponent(segment);
	} catch {
		return segment;
	}
}

export async function generateMetadata({
	params,
}: ProductPageProps): Promise<Metadata> {
	const { handle } = await params;
	const locale = await getLocale();
	const t = await getTranslations();
	const lookup = await getProductByHandle(decodeHandle(handle));
	if (!lookup?.product) return { title: t("store.label") };

	const name = localize(lookup.product.name, locale);
	return {
		title: name,
		...pageMetadata({
			locale,
			pathname: productPath(lookup.product.handle),
			title: `${name} | ${t("meta.siteName")}`,
			description:
				localize(lookup.product.description, locale) || t("store.description"),
			siteName: t("meta.siteName"),
		}),
		// Produto fictício do catálogo provisório não vai para buscador.
		...(lookup.mock ? { robots: { index: false } } : {}),
	};
}

export default async function ProductPage({ params }: ProductPageProps) {
	const { handle } = await params;
	const lookup = await getProductByHandle(decodeHandle(handle));

	if (!lookup) return <StoreUnavailable />;
	if (!lookup.product) notFound();
	return <ProductDetail product={lookup.product} />;
}
