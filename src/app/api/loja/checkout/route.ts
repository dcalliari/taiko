import { NuvemshopError } from "@/lib/nuvemshop/client";
import { credsFromEnv } from "@/lib/nuvemshop/config";
import { parseCheckoutRequest, startCheckout } from "@/lib/storefront/checkout";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };

/**
 * O navegador informa de onde a requisição partiu em Sec-Fetch-Site, e a
 * página não consegue forjar esse cabeçalho. Outro site não pode usar o
 * navegador de um visitante para criar pedidos aqui.
 */
function isCrossSite(request: Request): boolean {
	const site = request.headers.get("sec-fetch-site");
	return site !== null && site !== "same-origin";
}

/**
 * Entrega o carrinho ao checkout hospedado da Nuvemshop.
 *
 * Respostas: 200 { kind: "redirect", url } para seguir ao pagamento,
 * 200 { kind: "preview" } no modo MOCK, 409 { kind: "unavailable", shortages }
 * quando o estoque não cobre o carrinho, 400 { error } para corpo inválido e
 * 502 { error } quando a Nuvemshop falha.
 */
export async function POST(request: Request) {
	if (isCrossSite(request)) {
		return Response.json(
			{ error: "forbidden" },
			{ status: 403, headers: HEADERS },
		);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json(
			{ error: "invalid_payload" },
			{ status: 400, headers: HEADERS },
		);
	}

	const parsed = parseCheckoutRequest(body);
	if (!parsed.ok) {
		return Response.json(
			{ error: parsed.error },
			{ status: 400, headers: HEADERS },
		);
	}

	try {
		const outcome = await startCheckout(parsed.request, credsFromEnv());
		return Response.json(outcome, {
			status: outcome.kind === "unavailable" ? 409 : 200,
			headers: HEADERS,
		});
	} catch (error) {
		// O detalhe fica no log do servidor; quem compra vê só que não deu certo.
		if (error instanceof NuvemshopError && error.status === 403) {
			console.error(
				"[loja] checkout recusado: o token não tem o scope write_draft_orders (docs/nuvemshop.md)",
			);
		} else {
			console.error("[loja] falha no checkout", error);
		}
		return Response.json(
			{ error: "checkout_failed" },
			{ status: 502, headers: HEADERS },
		);
	}
}
