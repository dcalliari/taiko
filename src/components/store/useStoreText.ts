"use client";

import { useFormatter, useLocale } from "next-intl";
import type { CartLine } from "@/lib/cart/cart";
import { type LocalizedText, localize } from "@/lib/storefront/catalogAdapter";

/** Formata centavos como preço em reais, no idioma da página. */
export function useFormatPrice() {
	const format = useFormatter();
	return (cents: number) =>
		format.number(cents / 100, { style: "currency", currency: "BRL" });
}

/** Escolhe o texto do catálogo no idioma da página. */
export function useLocalize() {
	const locale = useLocale();
	return (text: LocalizedText | null | undefined) => localize(text, locale);
}

/** Texto das opções escolhidas de uma linha, ex.: "Tamanho: G · Cor: Preto". */
export function useLineOptions() {
	const text = useLocalize();
	return (line: CartLine) =>
		line.options
			.map((option) => `${text(option.name)}: ${text(option.value)}`)
			.join(" · ");
}
