/**
 * Checkout handoff through a DRAFT ORDER.
 *
 * Nuvemshop has no headless checkout: the supported path for an own
 * storefront is to create a Draft Order with the items and the contact and
 * send the customer to the HOSTED checkout it returns, where address,
 * shipping and payment happen.
 *
 * The address is not sent: the creation does not keep `shipping_address` and
 * the hosted checkout asks for the postal code anyway, since that is where
 * shipping is quoted.
 *
 * Needs the `write_draft_orders` scope, otherwise the API answers 403.
 * Ref: https://tiendanube.github.io/api-documentation/resources/draft-order
 */
import { nsRequest } from "./client";
import type { NuvemshopCreds } from "./config";
import type { NSDraftOrder } from "./types";

export interface DraftOrderItem {
	variantId: number;
	quantity: number;
}

export interface DraftOrderContact {
	firstName: string;
	lastName: string;
	email: string;
	phone?: string;
}

export interface DraftOrderCheckout {
	id: number;
	/** Absolute URL of the hosted checkout. */
	checkoutUrl: string;
}

/** The documentation shows these URLs without a scheme. */
function absoluteHttpsUrl(raw: string): string {
	const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
	if (url.protocol !== "https:") {
		throw new Error("Draft order checkout URL is not https");
	}
	return url.toString();
}

export async function createDraftOrder(
	creds: NuvemshopCreds,
	items: DraftOrderItem[],
	contact: DraftOrderContact,
): Promise<DraftOrderCheckout> {
	const body: Record<string, unknown> = {
		contact_name: contact.firstName,
		contact_lastname: contact.lastName,
		contact_email: contact.email,
		payment_status: "unpaid",
		products: items.map((item) => ({
			variant_id: item.variantId,
			quantity: item.quantity,
		})),
	};
	if (contact.phone) body.contact_phone = contact.phone;

	const { data } = await nsRequest<NSDraftOrder>(creds, "/draft_orders", {
		method: "POST",
		body,
	});

	const url = data?.checkout_url || data?.abandoned_checkout_url;
	if (!url) throw new Error("Draft order answered without a checkout URL");
	return { id: data.id, checkoutUrl: absoluteHttpsUrl(url) };
}
