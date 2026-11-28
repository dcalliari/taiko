import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** Aviso no lugar da vitrine quando a Nuvemshop não responde. */
export default async function StoreUnavailable() {
	const t = await getTranslations("store");

	return (
		<section className="container mx-auto px-4 py-24 text-center">
			<h1 className="heading-section text-primary-foreground mb-4">
				{t("unavailable.title")}
			</h1>
			<p className="mb-8 text-lg text-muted-foreground">
				{t("unavailable.description")}
			</p>
			<Link href="/" className="text-primary underline hover:text-primary/90">
				{t("backHome")}
			</Link>
		</section>
	);
}
