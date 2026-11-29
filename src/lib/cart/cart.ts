/**
 * Estado do carrinho: as linhas, as ações que as alteram e os totais. Puro,
 * sem React e sem armazenamento, para as regras serem testáveis sozinhas.
 *
 * Uma linha é uma variação. Ela guarda um retrato do que o cliente viu (nome,
 * opções, preço, foto) e o estoque conhecido naquele momento, que limita a
 * quantidade. O retrato é renovado a partir do catálogo com `sync`; o valor de
 * fato cobrado é sempre calculado pela Nuvemshop no checkout.
 */
import type {
	LocalizedText,
	UIProduct,
	UIVariant,
} from "@/lib/storefront/catalogAdapter";

/** Teto de quantidade de uma linha cuja variação tem estoque ilimitado. */
export const MAX_LINE_QTY = 99;
/** Teto de variações diferentes em um carrinho. */
export const MAX_CART_LINES = 30;

/** Uma opção escolhida, ex.: Tamanho = G. */
export interface CartLineOption {
	name: LocalizedText;
	value: LocalizedText;
}

export interface CartLine {
	productId: string;
	variantId: string;
	handle: string;
	name: LocalizedText;
	/** O valor escolhido em cada opção do produto, na ordem das opções. */
	options: CartLineOption[];
	priceCents: number;
	image: string | null;
	/** Estoque da variação na última atualização da linha; null = ilimitado. */
	stock: number | null;
	qty: number;
}

/** O que sobrou de uma variação que não pode ser entregue na quantidade pedida. */
export interface Shortage {
	productId: string;
	variantId: string;
	/** 0 = a variação acabou. */
	availableQty: number;
}

export type CartAction =
	| { type: "add"; line: Omit<CartLine, "qty">; qty: number }
	| { type: "setQty"; variantId: string; qty: number }
	| { type: "remove"; variantId: string }
	| { type: "clear" }
	| { type: "applyShortages"; shortages: Shortage[] }
	| {
			type: "sync";
			products: UIProduct[];
			/**
			 * `products` é o catálogo inteiro: linha de produto que não está nele
			 * sai do carrinho. Com false, só as linhas desses produtos são tocadas.
			 */
			complete: boolean;
	  };

function maxQty(stock: number | null): number {
	return Math.min(stock ?? MAX_LINE_QTY, MAX_LINE_QTY);
}

function clampQty(qty: number, stock: number | null): number {
	return Math.max(0, Math.min(Math.trunc(qty), maxQty(stock)));
}

/** A linha de carrinho de uma variação, como a página do produto adiciona. */
export function lineFromVariant(
	product: UIProduct,
	variant: UIVariant,
): Omit<CartLine, "qty"> {
	return {
		productId: product.id,
		variantId: variant.id,
		handle: product.handle,
		name: product.name,
		options: variant.values.map((value, i) => ({
			name: product.options[i]?.name ?? {},
			value: value.label,
		})),
		priceCents: variant.priceCents,
		image: variant.image ?? product.images[0]?.src ?? null,
		stock: variant.stock,
	};
}

function sameLine(a: CartLine, b: CartLine): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/** Aplica `update` a cada linha; quantidade 0 tira a linha. */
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
	// O mesmo array quando nada mudou: quem assina compara por referência.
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
			const products = new Map(action.products.map((p) => [p.id, p]));
			return mapLines(state, (l) => {
				const product = products.get(l.productId);
				if (!product) return action.complete ? { ...l, qty: 0 } : l;
				const variant = product.variants.find((v) => v.id === l.variantId);
				if (!variant?.available) return { ...l, qty: 0 };
				const fresh = lineFromVariant(product, variant);
				return { ...fresh, qty: clampQty(l.qty, fresh.stock) };
			});
		}
		default:
			return state;
	}
}

export interface CartTotals {
	/** Número de unidades, somando todas as linhas. */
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

function isOption(value: unknown): value is CartLineOption {
	if (typeof value !== "object" || value === null) return false;
	const option = value as Record<string, unknown>;
	return isText(option.name) && isText(option.value);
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
		!l.options.every(isOption) ||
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
 * Linhas lidas de volta do armazenamento, que está fora do nosso controle
 * (formato antigo, editado à mão, outra aba): o que não for uma linha válida
 * é descartado.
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
