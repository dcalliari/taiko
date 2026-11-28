import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import StoreCatalog from "@/components/store/StoreCatalog";
import StoreUnavailable from "@/components/store/StoreUnavailable";
import { pageMetadata } from "@/lib/seo";
import { getCatalogOrNull } from "@/lib/storefront/cachedCatalog";

export async function generateMetadata(): Promise<Metadata> {
	const locale = await getLocale();
	const t = await getTranslations();

	return {
		title: t("store.label"),
		...pageMetadata({
			locale,
			pathname: "/loja",
			title: `${t("store.label")} | ${t("meta.siteName")}`,
			description: t("store.description"),
			siteName: t("meta.siteName"),
		}),
	};
}

export default async function StorePage() {
	const catalog = await getCatalogOrNull();

	return catalog ? (
		<StoreCatalog products={catalog.products} />
	) : (
		<StoreUnavailable />
	);
}
