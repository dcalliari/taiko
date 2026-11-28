/**
 * Checkout: do carrinho enviado pelo navegador até a URL do checkout hospedado.
 *
 * Do que o navegador manda só se aproveita quais variações e quantas: os
 * preços vêm da Nuvemshop quando ela monta o Draft Order, e o estoque de cada
 * linha é lido AO VIVO (sem cache) logo antes, porque uma variação pode ter
 * esgotado enquanto estava no carrinho.
 */
import { MAX_CART_LINES, MAX_LINE_QTY, type Shortage } from "@/lib/cart/cart";
import type { NuvemshopCreds } from "@/lib/nuvemshop/config";
import { createDraftOrder } from "@/lib/nuvemshop/draftOrders";
import { getProduct } from "@/lib/nuvemshop/products";
import { MOCK_PRODUCTS } from "./catalog";
import { variantStock } from "./catalogAdapter";

export interface CheckoutLine {
	productId: string;
	variantId: string;
	qty: number;
}

export interface CheckoutContact {
	firstName: string;
	lastName: string;
	email: string;
	phone?: string;
}

export interface CheckoutRequest {
	lines: CheckoutLine[];
	contact: CheckoutContact;
}

export type CheckoutRequestError =
	| "invalid_payload"
	| "empty_cart"
	| "too_many_lines"
	| "invalid_line"
	| "invalid_contact";

export type ParsedCheckoutRequest =
	| { ok: true; request: CheckoutRequest }
	| { ok: false; error: CheckoutRequestError };

const MAX_ID_LENGTH = 200;
export const MAX_NAME_LENGTH = 100;
export const MAX_EMAIL_LENGTH = 254;
export const MAX_PHONE_LENGTH = 30;

function parseLine(raw: unknown): CheckoutLine | null {
	if (typeof raw !== "object" || raw === null) return null;
	const { productId, variantId, qty } = raw as Record<string, unknown>;
	if (
		typeof productId !== "string" ||
		productId === "" ||
		productId.length > MAX_ID_LENGTH ||
		typeof variantId !== "string" ||
		variantId === "" ||
		variantId.length > MAX_ID_LENGTH ||
		typeof qty !== "number" ||
		!Number.isInteger(qty) ||
		qty < 1 ||
		qty > MAX_LINE_QTY
	) {
		return null;
	}
	return { productId, variantId, qty };
}

function text(value: unknown, maxLength: number): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : null;
}

function parseContact(raw: unknown): CheckoutContact | null {
	if (typeof raw !== "object" || raw === null) return null;
	const c = raw as Record<string, unknown>;
	const firstName = text(c.firstName, MAX_NAME_LENGTH);
	const lastName = text(c.lastName, MAX_NAME_LENGTH);
	const email = text(c.email, MAX_EMAIL_LENGTH);
	if (!firstName || !lastName || !email) return null;
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;

	const contact: CheckoutContact = { firstName, lastName, email };
	if (c.phone !== undefined && c.phone !== null && c.phone !== "") {
		const phone = text(c.phone, MAX_PHONE_LENGTH);
		if (!phone) return null;
		contact.phone = phone;
	}
	return contact;
}

/** Valida o corpo do pedido de checkout. Linhas da mesma variação se somam. */
export function parseCheckoutRequest(body: unknown): ParsedCheckoutRequest {
	if (typeof body !== "object" || body === null) {
		return { ok: false, error: "invalid_payload" };
	}
	const { lines: rawLines, contact: rawContact } = body as Record<
		string,
		unknown
	>;
	if (!Array.isArray(rawLines)) return { ok: false, error: "invalid_payload" };
	if (rawLines.length === 0) return { ok: false, error: "empty_cart" };
	if (rawLines.length > MAX_CART_LINES) {
		return { ok: false, error: "too_many_lines" };
	}

	const merged = new Map<string, CheckoutLine>();
	for (const raw of rawLines) {
		const line = parseLine(raw);
		if (!line) return { ok: false, error: "invalid_line" };
		const previous = merged.get(line.variantId);
		if (previous && previous.productId !== line.productId) {
			return { ok: false, error: "invalid_line" };
		}
		const qty = (previous?.qty ?? 0) + line.qty;
		if (qty > MAX_LINE_QTY) return { ok: false, error: "invalid_line" };
		merged.set(line.variantId, { ...line, qty });
	}

	const contact = parseContact(rawContact);
	if (!contact) return { ok: false, error: "invalid_contact" };
	return { ok: true, request: { lines: [...merged.values()], contact } };
}

function shortage(line: CheckoutLine, availableQty: number): Shortage {
	return {
		productId: line.productId,
		variantId: line.variantId,
		availableQty,
	};
}

/** Linhas que o catálogo mock não entrega, para a demonstração seguir o fluxo real. */
function findMockShortages(lines: CheckoutLine[]): Shortage[] {
	return lines.flatMap((line) => {
		const variant = MOCK_PRODUCTS.find(
			(p) => p.id === line.productId,
		)?.variants.find((v) => v.id === line.variantId);
		if (!variant?.available) return [shortage(line, 0)];
		return variant.stock !== null && variant.stock < line.qty
			? [shortage(line, variant.stock)]
			: [];
	});
}

/** Ids da Nuvemshop são inteiros positivos; um id do mock esquecido num carrinho não é. */
function numericId(id: string): number | null {
	if (!/^[1-9]\d{0,15}$/.test(id)) return null;
	const value = Number(id);
	return Number.isSafeInteger(value) ? value : null;
}

/**
 * Linhas que não podem ser compradas na quantidade pedida, lidas ao vivo da
 * API: produto removido ou despublicado, variação removida ou sem preço, ou
 * menos estoque do que o pedido.
 */
export async function findShortages(
	creds: NuvemshopCreds,
	lines: CheckoutLine[],
): Promise<Shortage[]> {
	const productIds = [...new Set(lines.map((l) => numericId(l.productId)))];
	const live = new Map(
		await Promise.all(
			productIds.map(
				async (id) =>
					[id, id === null ? null : await getProduct(creds, id)] as const,
			),
		),
	);

	return lines.flatMap((line) => {
		const product = live.get(numericId(line.productId));
		const variantId = numericId(line.variantId);
		const variant = product?.published
			? product.variants.find((v) => v.id === variantId)
			: undefined;
		if (!variant || !(Number(variant.price) > 0)) return [shortage(line, 0)];
		const stock = variantStock(variant);
		return stock !== null && stock < line.qty ? [shortage(line, stock)] : [];
	});
}

export type CheckoutOutcome =
	/** Mandar o cliente para o checkout hospedado. */
	| { kind: "redirect"; url: string }
	/** Modo MOCK: não há loja onde pagar. */
	| { kind: "preview" }
	/** Há linhas que não podem ser entregues: o carrinho precisa de ajuste antes. */
	| { kind: "unavailable"; shortages: Shortage[] };

/**
 * Confere o estoque ao vivo e entrega o carrinho ao checkout hospedado.
 * `creds` null = modo MOCK. Falha da API sobe como NuvemshopError.
 */
export async function startCheckout(
	request: CheckoutRequest,
	creds: NuvemshopCreds | null,
): Promise<CheckoutOutcome> {
	const shortages = creds
		? await findShortages(creds, request.lines)
		: findMockShortages(request.lines);
	if (shortages.length > 0) return { kind: "unavailable", shortages };
	if (!creds) return { kind: "preview" };

	const { checkoutUrl } = await createDraftOrder(
		creds,
		request.lines.map((l) => ({
			// findShortages já recusou todo id que não é numérico.
			variantId: Number(l.variantId),
			quantity: l.qty,
		})),
		request.contact,
	);
	return { kind: "redirect", url: checkoutUrl };
}
