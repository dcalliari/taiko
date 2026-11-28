import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import CheckoutForm from "@/components/store/CheckoutForm";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("store.checkoutPage");

	return { title: t("title"), robots: { index: false } };
}

export default function CheckoutPage() {
	return <CheckoutForm />;
}
