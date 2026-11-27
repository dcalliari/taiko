/**
 * Variant selection: the customer picks one value per option (size,
 * colour...) and that combination resolves to a variant. A selection is the
 * list of chosen value keys, one per product option, with null for an option
 * still to choose.
 */
import type { UIProduct, UIVariant } from "./catalogAdapter";

export type Selection = (string | null)[];

function matches(variant: UIVariant, selection: Selection): boolean {
	return selection.every(
		(key, i) => key === null || variant.values[i]?.key === key,
	);
}

/** The variant of a complete selection; null while an option is missing. */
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
 * Whether choosing `key` for the option at `optionIndex` can still lead to a
 * variant that can be bought, given what is chosen for the other options.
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

/** Starting selection: the first variant that can be bought, if any. */
export function defaultSelection(product: UIProduct): Selection {
	const variant =
		product.variants.find((v) => v.available) ?? product.variants[0];
	return product.options.map((_, i) => variant?.values[i]?.key ?? null);
}
