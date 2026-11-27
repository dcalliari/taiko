/**
 * Checkout: from the cart sent by the browser to the hosted checkout URL.
 *
 * Nothing sent by the browser is trusted beyond which variants and how many:
 * prices come from Nuvemshop when it builds the Draft Order, and the stock of
 * every line is read LIVE (no cache) right before, because a variant may have
 * sold out while it sat in the cart.
 */
import { MAX_CART_LINES, MAX_LINE_QTY, type Shortage } from "../cart/cart";
import type { NuvemshopCreds } from "../nuvemshop/config";
import { createDraftOrder } from "../nuvemshop/draftOrders";
import { getProduct } from "../nuvemshop/products";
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
const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MAX_PHONE_LENGTH = 30;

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

/** Validates the body of the checkout request. Lines of one variant merge. */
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

/** Lines the mock catalog cannot deliver, so the demo follows the real flow. */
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

/** Nuvemshop ids are positive integers; a mock id left in a cart is not. */
function numericId(id: string): number | null {
	if (!/^[1-9]\d{0,15}$/.test(id)) return null;
	const value = Number(id);
	return Number.isSafeInteger(value) ? value : null;
}

/**
 * Lines that cannot be bought in the wanted quantity, read live from the
 * API: product removed or unpublished, variant removed or without price, or
 * less stock than asked.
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
	/** Send the customer to the hosted checkout. */
	| { kind: "redirect"; url: string }
	/** MOCK mode: there is no store to pay at. */
	| { kind: "preview" }
	/** Some lines cannot be delivered: the cart has to be adjusted first. */
	| { kind: "unavailable"; shortages: Shortage[] };

/**
 * Checks the stock live and hands the cart over to the hosted checkout.
 * `creds` null = MOCK mode. API failures surface as NuvemshopError.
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
			// findShortages already rejected every non numeric id.
			variantId: Number(l.variantId),
			quantity: l.qty,
		})),
		request.contact,
	);
	return { kind: "redirect", url: checkoutUrl };
}
