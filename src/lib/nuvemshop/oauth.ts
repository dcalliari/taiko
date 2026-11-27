/**
 * Nuvemshop OAuth 2 (server side).
 * Flow: the merchant opens the install URL, authorizes the app and comes back
 * to {APP_URL}/api/auth/callback with ?code=...&state=...; the code is then
 * exchanged for the access token. The code is valid for 5 minutes and the
 * token does not expire: it is replaced when the app is installed again.
 * Ref: https://tiendanube.github.io/api-documentation/authentication
 */
import { REQUEST_TIMEOUT_MS } from "./client";
import { appCredsFromEnv, authHost } from "./config";

export interface TokenResponse {
	access_token: string;
	token_type: string;
	scope: string;
	/** Same value as the store id. */
	user_id: number;
}

/** Random value for the `state` parameter (CSRF protection of the callback). */
export function createState(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares the state sent with the one that came back, in constant time. */
export function isSameState(
	expected: string | null | undefined,
	received: string | null | undefined,
): boolean {
	if (!expected || !received || expected.length !== received.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < expected.length; i++) {
		diff |= expected.charCodeAt(i) ^ received.charCodeAt(i);
	}
	return diff === 0;
}

/**
 * URL the merchant opens to install the app. The redirect target is the one
 * registered for the app in the Partners Portal, not a parameter.
 */
export function installUrl(state: string): string {
	const app = appCredsFromEnv();
	if (!app) throw new Error("NUVEMSHOP_CLIENT_ID/SECRET missing");
	const url = new URL(
		`${authHost()}/apps/${encodeURIComponent(app.clientId)}/authorize`,
	);
	url.searchParams.set("state", state);
	return url.toString();
}

/** Exchanges the `code` received in the callback for the access token. */
export async function exchangeCode(code: string): Promise<TokenResponse> {
	const app = appCredsFromEnv();
	if (!app) throw new Error("NUVEMSHOP_CLIENT_ID/SECRET missing");

	const res = await fetch(`${authHost()}/apps/authorize/token`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			client_id: app.clientId,
			client_secret: app.clientSecret,
			grant_type: "authorization_code",
			code,
		}),
		cache: "no-store",
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	});

	const text = await res.text();
	if (!res.ok) {
		throw new Error(`OAuth token exchange failed (${res.status}): ${text}`);
	}
	const token = JSON.parse(text) as Partial<TokenResponse>;
	// An invalid code can be answered with 200 and an error object.
	if (!token.access_token || !token.user_id) {
		throw new Error(`OAuth token exchange returned no token: ${text}`);
	}
	return token as TokenResponse;
}
