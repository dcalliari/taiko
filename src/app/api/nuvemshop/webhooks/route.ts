import { revalidateTag } from "next/cache";
import { env } from "@/env";
import { HMAC_HEADER, receiveWebhook } from "@/lib/nuvemshop/webhooks";
import { CATALOG_TAG } from "@/lib/storefront/cachedCatalog";

export const dynamic = "force-dynamic";

/** As notificações são JSON pequeno; o que passar disto não é da Nuvemshop. */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * Receptor dos webhooks da Nuvemshop. Confere a assinatura sobre o corpo cru
 * e, nos eventos de pedido e de produto desta loja, descarta o catálogo em
 * cache para a vitrine refletir estoque e preço já no próximo acesso.
 *
 * O site não guarda dado de cliente, então os webhooks de privacidade
 * (store/redact, customers/redact, customers/data_request) são só confirmados.
 */
export async function POST(request: Request) {
	if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
		return Response.json({ error: "payload_too_large" }, { status: 413 });
	}
	const rawBody = await request.text();
	if (rawBody.length > MAX_BODY_BYTES) {
		return Response.json({ error: "payload_too_large" }, { status: 413 });
	}

	const outcome = await receiveWebhook(
		rawBody,
		request.headers.get(HMAC_HEADER),
		{
			secret: env.NUVEMSHOP_CLIENT_SECRET,
			storeId: env.NUVEMSHOP_STORE_ID ?? null,
		},
	);
	if (outcome.status !== 200) {
		return Response.json(
			{
				error: outcome.status === 401 ? "invalid_signature" : "invalid_payload",
			},
			{ status: outcome.status },
		);
	}

	if (outcome.invalidatesCatalog) {
		// expire 0: estoque vendido não pode aparecer disponível nem mais uma vez.
		revalidateTag(CATALOG_TAG, { expire: 0 });
	}
	if (outcome.event === "app/uninstalled") {
		console.error(
			`[nuvemshop] o app foi desinstalado da loja ${outcome.storeId}: o token deixou de valer`,
		);
	} else {
		console.info(
			`[nuvemshop] webhook ${outcome.event ?? "de privacidade"} da loja ${outcome.storeId}`,
		);
	}
	return Response.json({ ok: true });
}
