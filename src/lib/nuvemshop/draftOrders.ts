/**
 * Passagem para o checkout por DRAFT ORDER.
 *
 * A Nuvemshop não tem checkout headless: o caminho suportado para uma vitrine
 * própria é criar um Draft Order com os itens e o contato e mandar o cliente
 * para o checkout HOSPEDADO que ela devolve, onde ficam endereço, frete e
 * pagamento.
 *
 * O endereço não é enviado: a criação não guarda `shipping_address` e o
 * checkout hospedado pede o CEP de qualquer forma, porque é lá que o frete é
 * cotado.
 *
 * Exige o scope `write_draft_orders`; sem ele a API responde 403.
 * Ref.: https://tiendanube.github.io/api-documentation/resources/draft-order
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
	/** URL absoluta do checkout hospedado. */
	checkoutUrl: string;
}

/** A documentação mostra estas URLs sem o esquema. */
function absoluteHttpsUrl(raw: string): string {
	const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
	if (url.protocol !== "https:") {
		throw new Error("A URL de checkout do draft order não é https");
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
	if (!url) throw new Error("O draft order veio sem URL de checkout");
	return { id: data.id, checkoutUrl: absoluteHttpsUrl(url) };
}
