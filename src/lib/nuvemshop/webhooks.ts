/**
 * Nuvemshop webhooks: signature check, interpretation and registration.
 *
 * Every notification is signed: the x-linkedstore-hmac-sha256 header carries
 * HMAC-SHA256(raw body, app client secret) in hex. The receiver has to answer
 * 2XX within 3 seconds, and the same notification may arrive more than once
 * and out of order, so handling it must be idempotent.
 * Ref: https://tiendanube.github.io/api-documentation/resources/webhook
 */
import { nsRequest, nsRequestList } from "./client";
import type { NuvemshopCreds } from "./config";
import type { NSWebhook } from "./types";

export const HMAC_HEADER = "x-linkedstore-hmac-sha256";

/** Path of the receiver in this site. */
export const WEBHOOK_PATH = "/api/webhooks";

/** Events whose effect on stock or products must reach the catalog at once. */
const CATALOG_EVENTS: ReadonlySet<string> = new Set([
	"order/created",
	"order/paid",
	"order/cancelled",
	"product/created",
	"product/updated",
	"product/deleted",
]);

/**
 * Events registered through the API. The privacy webhooks (store/redact,
 * customers/redact, customers/data_request) are not in this list: they are
 * URLs filled in the app form in the Partners Portal.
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
 * Checks the signature of a webhook. `rawBody` has to be the body exactly as
 * received, not the JSON serialized again. The comparison runs in constant
 * time inside the crypto implementation.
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
			/** null on the privacy webhooks, which carry no event name. */
			event: string | null;
			storeId: string | null;
			resourceId: number | null;
			/** The cached catalog is stale and has to be dropped. */
			invalidatesCatalog: boolean;
	  };

interface WebhookPayload {
	event?: unknown;
	store_id?: unknown;
	id?: unknown;
}

/**
 * Validates and interprets a received webhook. Notifications about another
 * store are acknowledged, so Nuvemshop stops retrying them, but never
 * invalidate the catalog of this one.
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

/** Receiver URL for a public site URL. Nuvemshop only accepts public HTTPS. */
export function webhookUrl(siteUrl: string): string {
	const url = new URL(WEBHOOK_PATH, siteUrl);
	const local =
		/^(localhost|127(\.\d+){3}|\[::1\])$|\.(local|localhost)$/i.test(
			url.hostname,
		);
	if (url.protocol !== "https:" || local) {
		throw new Error(
			`Webhooks need a public HTTPS URL, got ${url.origin}: Nuvemshop refuses http and localhost`,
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
 * Makes the store notify `url` for every event in WEBHOOK_EVENTS. Safe to run
 * again: an event already pointing to `url` is left alone and one pointing
 * elsewhere (a previous domain) is moved instead of duplicated.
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
