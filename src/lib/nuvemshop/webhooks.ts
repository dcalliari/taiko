/**
 * Webhooks da Nuvemshop: conferência da assinatura, interpretação e registro.
 *
 * Toda notificação é assinada: o cabeçalho x-linkedstore-hmac-sha256 traz
 * HMAC-SHA256(corpo cru, client secret do app) em hexadecimal. Quem recebe tem
 * de responder 2XX em até 3 segundos, e a mesma notificação pode chegar mais
 * de uma vez e fora de ordem, então tratá-la precisa ser idempotente.
 * Ref.: https://tiendanube.github.io/api-documentation/resources/webhook
 */
import { nsRequest, nsRequestList } from "./client";
import type { NuvemshopCreds } from "./config";
import type { NSWebhook } from "./types";

export const HMAC_HEADER = "x-linkedstore-hmac-sha256";

/** Caminho do receptor neste site. */
export const WEBHOOK_PATH = "/api/nuvemshop/webhooks";

/** Eventos cujo efeito em estoque ou produto precisa chegar logo à vitrine. */
const CATALOG_EVENTS: ReadonlySet<string> = new Set([
	"order/created",
	"order/paid",
	"order/cancelled",
	"product/created",
	"product/updated",
	"product/deleted",
]);

/**
 * Eventos registrados pela API. Os webhooks de privacidade (store/redact,
 * customers/redact, customers/data_request) não entram nesta lista: são URLs
 * preenchidas no cadastro do app, no Portal de Parceiros.
 */
export const WEBHOOK_EVENTS: readonly string[] = [
	...CATALOG_EVENTS,
	"app/uninstalled",
];

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
	if (hex.length === 0 || hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) {
		return null;
	}
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i++) {
		bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	}
	return bytes;
}

/**
 * Confere a assinatura de um webhook. `rawBody` tem de ser o corpo exatamente
 * como chegou, não o JSON serializado de novo. A comparação roda em tempo
 * constante, dentro da implementação de criptografia.
 */
export async function verifyHmac(
	rawBody: string,
	signature: string | null | undefined,
	secret: string | null | undefined,
): Promise<boolean> {
	if (!secret || !signature) return false;
	const expected = hexToBytes(signature.trim());
	if (!expected) return false;

	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["verify"],
	);
	return crypto.subtle.verify("HMAC", key, expected, encoder.encode(rawBody));
}

export type WebhookOutcome =
	| { status: 401 | 400 }
	| {
			status: 200;
			/** null nos webhooks de privacidade, que não trazem nome de evento. */
			event: string | null;
			storeId: string | null;
			resourceId: number | null;
			/** O catálogo em cache ficou velho e precisa ser descartado. */
			invalidatesCatalog: boolean;
	  };

interface WebhookPayload {
	event?: unknown;
	store_id?: unknown;
	id?: unknown;
}

/**
 * Valida e interpreta um webhook recebido. Notificação de outra loja é
 * confirmada, para a Nuvemshop parar de reenviar, mas nunca descarta o
 * catálogo desta.
 */
export async function receiveWebhook(
	rawBody: string,
	signature: string | null | undefined,
	config: { secret: string | null | undefined; storeId: string | null },
): Promise<WebhookOutcome> {
	if (!(await verifyHmac(rawBody, signature, config.secret))) {
		return { status: 401 };
	}

	let payload: WebhookPayload;
	try {
		const parsed: unknown = JSON.parse(rawBody);
		if (typeof parsed !== "object" || parsed === null) return { status: 400 };
		payload = parsed;
	} catch {
		return { status: 400 };
	}

	const event = typeof payload.event === "string" ? payload.event : null;
	const storeId =
		typeof payload.store_id === "number" || typeof payload.store_id === "string"
			? String(payload.store_id)
			: null;
	const ownStore = config.storeId !== null && storeId === config.storeId;

	return {
		status: 200,
		event,
		storeId,
		resourceId: typeof payload.id === "number" ? payload.id : null,
		invalidatesCatalog: ownStore && event !== null && CATALOG_EVENTS.has(event),
	};
}

/** URL do receptor para um endereço do site. A Nuvemshop só chama HTTPS público. */
export function webhookUrl(siteUrl: string): string {
	const url = new URL(WEBHOOK_PATH, siteUrl);
	const local =
		/^(localhost|127(\.\d+){3}|\[::1\])$|\.(local|localhost)$/i.test(
			url.hostname,
		);
	if (url.protocol !== "https:" || local) {
		throw new Error(
			`Webhooks precisam de uma URL HTTPS pública, e ${url.origin} não é: a Nuvemshop recusa http e localhost`,
		);
	}
	return url.toString();
}

export interface WebhookSyncReport {
	url: string;
	created: string[];
	updated: string[];
	unchanged: string[];
}

/**
 * Faz a loja notificar `url` em todos os eventos de WEBHOOK_EVENTS. Pode ser
 * rodada de novo: evento que já aponta para `url` fica como está, e o que
 * aponta para outro endereço (um domínio anterior) é movido, não duplicado.
 */
export async function syncWebhooks(
	creds: NuvemshopCreds,
	url: string,
): Promise<WebhookSyncReport> {
	const { data: existing } = await nsRequestList<NSWebhook>(
		creds,
		"/webhooks",
		{ per_page: 200 },
	);
	const report: WebhookSyncReport = {
		url,
		created: [],
		updated: [],
		unchanged: [],
	};

	for (const event of WEBHOOK_EVENTS) {
		const registered = existing.filter((w) => w.event === event);
		if (registered.some((w) => w.url === url)) {
			report.unchanged.push(event);
		} else if (registered.length > 0) {
			await nsRequest(creds, `/webhooks/${registered[0].id}`, {
				method: "PUT",
				body: { event, url },
			});
			report.updated.push(event);
		} else {
			await nsRequest(creds, "/webhooks", {
				method: "POST",
				body: { event, url },
			});
			report.created.push(event);
		}
	}
	return report;
}
