/**
 * Cart state: lines, the actions that change them and the totals. Pure, with
 * no React and no storage, so the rules are testable on their own.
 *
 * A line is one variant. It keeps a snapshot of what the customer saw (name,
 * option labels, price, image) and the stock known at that moment, which caps
 * the quantity. The snapshot is refreshed from the catalog with `sync`; the
 * amount actually charged is always computed by Nuvemshop at checkout.
 */
import type {
	LocalizedText,
	UIProduct,
	UIVariant,
} from "../storefront/catalogAdapter";

/** Quantity cap of a line whose variant has unlimited stock. */
export const MAX_LINE_QTY = 99;
/** Cap on distinct variants in one cart. */
export const MAX_CART_LINES = 30;

export interface CartLine {
	productId: string;
	variantId: string;
	handle: string;
	name: LocalizedText;
	/** Labels of the chosen option values, in option order. */
	options: LocalizedText[];
	priceCents: number;
	image: string | null;
	/** Stock of the variant when the line was last refreshed; null = unlimited. */
	stock: number | null;
	qty: number;
}

/** What is left of a variant that cannot be delivered in the wanted amount. */
export interface Shortage {
	productId: string;
	variantId: string;
	/** 0 = the variant is gone. */
	availableQty: number;
}

export type CartAction =
	| { type: "add"; line: Omit<CartLine, "qty">; qty: number }
	| { type: "setQty"; variantId: string; qty: number }
	| { type: "remove"; variantId: string }
	| { type: "clear" }
	| { type: "applyShortages"; shortages: Shortage[] }
	| { type: "sync"; products: UIProduct[] };

function maxQty(stock: number | null): number {
	return Math.min(stock ?? MAX_LINE_QTY, MAX_LINE_QTY);
}

function clampQty(qty: number, stock: number | null): number {
	return Math.max(0, Math.min(Math.trunc(qty), maxQty(stock)));
}

/** The cart line of a variant, as the product page adds it. */
export function lineFromVariant(
	product: UIProduct,
	variant: UIVariant,
): Omit<CartLine, "qty"> {
	return {
		productId: product.id,
		variantId: variant.id,
		handle: product.handle,
		name: product.name,
		options: variant.values.map((v) => v.label),
		priceCents: variant.priceCents,
		image: variant.image ?? product.images[0]?.src ?? null,
		stock: variant.stock,
	};
}

function sameLine(a: CartLine, b: CartLine): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/** Applies `update` to every line; 0 quantity drops the line. */
function mapLines(
	state: CartLine[],
	update: (line: CartLine) => CartLine,
): CartLine[] {
	let changed = false;
	const next: CartLine[] = [];
	for (const line of state) {
		const updated = update(line);
		if (updated.qty <= 0) {
			changed = true;
		} else if (updated === line || sameLine(updated, line)) {
			next.push(line);
		} else {
			changed = true;
			next.push(updated);
		}
	}
	// The same array when nothing changed: subscribers compare by reference.
	return changed ? next : state;
}

export function cartReducer(state: CartLine[], action: CartAction): CartLine[] {
	switch (action.type) {
		case "add": {
			const { line } = action;
			const existing = state.find((l) => l.variantId === line.variantId);
			if (!existing) {
				const qty = clampQty(action.qty, line.stock);
				if (qty <= 0 || state.length >= MAX_CART_LINES) return state;
				return [...state, { ...line, qty }];
			}
			return mapLines(state, (l) =>
				l === existing
					? { ...line, qty: clampQty(l.qty + action.qty, line.stock) }
					: l,
			);
		}
		case "setQty":
			return mapLines(state, (l) =>
				l.variantId === action.variantId
					? { ...l, qty: clampQty(action.qty, l.stock) }
					: l,
			);
		case "remove":
			return mapLines(state, (l) =>
				l.variantId === action.variantId ? { ...l, qty: 0 } : l,
			);
		case "clear":
			return state.length === 0 ? state : [];
		case "applyShortages": {
			const left = new Map(
				action.shortages.map((s) => [s.variantId, s.availableQty]),
			);
			return mapLines(state, (l) => {
				const stock = left.get(l.variantId);
				return stock === undefined
					? l
					: { ...l, stock, qty: clampQty(l.qty, stock) };
			});
		}
		case "sync": {
			const variants = new Map(
				action.products.flatMap((p) =>
					p.variants.map((v) => [v.id, { product: p, variant: v }] as const),
				),
			);
			return mapLines(state, (l) => {
				const found = variants.get(l.variantId);
				if (!found?.variant.available) return { ...l, qty: 0 };
				const fresh = lineFromVariant(found.product, found.variant);
				return { ...fresh, qty: clampQty(l.qty, fresh.stock) };
			});
		}
		default:
			return state;
	}
}

export interface CartTotals {
	/** Number of units, over all lines. */
	count: number;
	subtotalCents: number;
}

export function cartTotals(lines: readonly CartLine[]): CartTotals {
	return lines.reduce<CartTotals>(
		(totals, l) => ({
			count: totals.count + l.qty,
			subtotalCents: totals.subtotalCents + l.priceCents * l.qty,
		}),
		{ count: 0, subtotalCents: 0 },
	);
}

function isText(value: unknown): value is LocalizedText {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		Object.values(value).every((v) => typeof v === "string")
	);
}

function parseLine(raw: unknown): CartLine | null {
	if (typeof raw !== "object" || raw === null) return null;
	const l = raw as Record<string, unknown>;
	const stock = l.stock ?? null;
	if (
		typeof l.productId !== "string" ||
		typeof l.variantId !== "string" ||
		typeof l.handle !== "string" ||
		!isText(l.name) ||
		!Array.isArray(l.options) ||
		!l.options.every(isText) ||
		typeof l.priceCents !== "number" ||
		!Number.isInteger(l.priceCents) ||
		l.priceCents < 0 ||
		(l.image !== null && typeof l.image !== "string") ||
		(stock !== null &&
			(typeof stock !== "number" || !Number.isInteger(stock))) ||
		typeof l.qty !== "number"
	) {
		return null;
	}
	const qty = clampQty(l.qty, stock);
	if (qty <= 0) return null;
	return {
		productId: l.productId,
		variantId: l.variantId,
		handle: l.handle,
		name: l.name,
		options: l.options,
		priceCents: l.priceCents,
		image: l.image,
		stock,
		qty,
	};
}

/**
 * Lines read back from storage, which is outside our control (old format,
 * edited by hand, another tab): whatever is not a valid line is dropped.
 */
export function parseCart(raw: unknown): CartLine[] {
	if (!Array.isArray(raw)) return [];
	const lines = new Map<string, CartLine>();
	for (const item of raw) {
		const line = parseLine(item);
		if (line && !lines.has(line.variantId)) lines.set(line.variantId, line);
	}
	return [...lines.values()].slice(0, MAX_CART_LINES);
}
