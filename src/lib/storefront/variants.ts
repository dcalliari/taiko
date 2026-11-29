/**
 * Escolha de variação: o cliente escolhe um valor por opção (tamanho, cor...)
 * e a combinação resolve para uma variação. Uma seleção é a lista das chaves
 * escolhidas, uma por opção do produto, com null na opção ainda sem escolha.
 */
import type { UIProduct, UIVariant } from "./catalogAdapter";

export type Selection = (string | null)[];

function selectionOf(product: UIProduct, variant: UIVariant): Selection {
	return product.options.map((_, i) => variant.values[i]?.key ?? null);
}

/** A variação de uma seleção completa; null enquanto faltar alguma opção. */
export function findVariant(
	product: UIProduct,
	selection: Selection,
): UIVariant | null {
	if (selection.length !== product.options.length || selection.includes(null)) {
		return null;
	}
	return (
		product.variants.find((v) =>
			selection.every((key, i) => v.values[i]?.key === key),
		) ?? null
	);
}

/** Se alguma variação que pode ser comprada tem `key` na opção `optionIndex`. */
export function isValueAvailable(
	product: UIProduct,
	optionIndex: number,
	key: string,
): boolean {
	return product.variants.some(
		(v) => v.available && v.values[optionIndex]?.key === key,
	);
}

/** Seleção inicial: a primeira variação que pode ser comprada, se houver. */
export function defaultSelection(product: UIProduct): Selection {
	const variant =
		product.variants.find((v) => v.available) ?? product.variants[0];
	return variant ? selectionOf(product, variant) : [];
}

/**
 * A seleção depois de o cliente escolher `key` na opção `optionIndex`.
 *
 * Nem toda combinação existe ou tem estoque, então as outras opções se
 * ajustam: vale a variação disponível com esse valor que mais preserva o que
 * já estava escolhido. Assim a seleção nunca para em uma combinação que não
 * pode ser comprada enquanto houver alguma com o valor pedido.
 */
export function chooseValue(
	product: UIProduct,
	selection: Selection,
	optionIndex: number,
	key: string,
): Selection {
	let best: UIVariant | null = null;
	let bestKept = -1;
	for (const variant of product.variants) {
		if (!variant.available || variant.values[optionIndex]?.key !== key) {
			continue;
		}
		const kept = selection.filter(
			(chosen, i) => i !== optionIndex && variant.values[i]?.key === chosen,
		).length;
		if (kept > bestKept) {
			best = variant;
			bestKept = kept;
		}
	}
	return best
		? selectionOf(product, best)
		: selection.map((chosen, i) => (i === optionIndex ? key : chosen));
}
