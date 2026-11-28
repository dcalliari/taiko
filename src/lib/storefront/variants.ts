/**
 * Escolha de variação: o cliente escolhe um valor por opção (tamanho, cor...)
 * e a combinação resolve para uma variação. Uma seleção é a lista das chaves
 * escolhidas, uma por opção do produto, com null na opção ainda sem escolha.
 */
import type { UIProduct, UIVariant } from "./catalogAdapter";

export type Selection = (string | null)[];

function matches(variant: UIVariant, selection: Selection): boolean {
	return selection.every(
		(key, i) => key === null || variant.values[i]?.key === key,
	);
}

/** A variação de uma seleção completa; null enquanto faltar alguma opção. */
export function findVariant(
	product: UIProduct,
	selection: Selection,
): UIVariant | null {
	if (selection.length !== product.options.length || selection.includes(null)) {
		return null;
	}
	return product.variants.find((v) => matches(v, selection)) ?? null;
}

/**
 * Se escolher `key` na opção `optionIndex` ainda leva a uma variação que pode
 * ser comprada, dado o que está escolhido nas outras opções.
 */
export function isValueAvailable(
	product: UIProduct,
	selection: Selection,
	optionIndex: number,
	key: string,
): boolean {
	const candidate = product.options.map((_, i) =>
		i === optionIndex ? key : (selection[i] ?? null),
	);
	return product.variants.some((v) => v.available && matches(v, candidate));
}

/** Seleção inicial: a primeira variação que pode ser comprada, se houver. */
export function defaultSelection(product: UIProduct): Selection {
	const variant =
		product.variants.find((v) => v.available) ?? product.variants[0];
	return product.options.map((_, i) => variant?.values[i]?.key ?? null);
}
