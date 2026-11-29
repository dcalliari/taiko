import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import ClearCart from "@/components/store/ClearCart";
import { Link } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("store.orderConfirmed");

	return { title: t("title"), robots: { index: false } };
}

/**
 * Destino do link de volta depois da compra. O pagamento é confirmado no
 * checkout hospedado da Nuvemshop, não aqui: chegar a esta página não prova
 * que houve pedido, por isso ela não mostra dado nenhum de compra.
 */
export default async function OrderConfirmedPage() {
	const t = await getTranslations("store.orderConfirmed");

	return (
		<section className="container mx-auto px-4 py-24 text-center">
			<ClearCart />
			<span className="inline-block text-primary font-heading font-semibold uppercase tracking-widest text-sm mb-4">
				{t("label")}
			</span>
			<h1 className="heading-section text-primary-foreground mb-6">
				{t("title")}
			</h1>
			<p className="mx-auto mb-10 max-w-xl text-lg text-muted-foreground">
				{t("description")}
			</p>
			<Link
				href="/loja"
				className="inline-block px-8 py-4 bg-primary text-primary-foreground font-heading font-bold uppercase tracking-wider text-sm hover:bg-primary/90 transition-colors"
			>
				{t("back")}
			</Link>
		</section>
	);
}
