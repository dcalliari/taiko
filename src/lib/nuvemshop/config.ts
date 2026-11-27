/**
 * Central configuration of the Nuvemshop/Tiendanube API, read from the
 * environment at call time. Server only: none of these variables may be
 * exposed to the browser.
 */

/** Pinned API version: the base URL always carries it. */
export const API_VERSION = "2025-03";

export type Region = "br" | "intl";

function env(name: string): string | undefined {
	const value = process.env[name]?.trim();
	return value ? value : undefined;
}

function region(): Region {
	return env("NUVEMSHOP_REGION") === "intl" ? "intl" : "br";
}

/** API host for the configured region. */
export function apiHost(): string {
	return region() === "intl"
		? "https://api.tiendanube.com"
		: "https://api.nuvemshop.com.br";
}

/** Host of the app authorization pages and of the token exchange. */
export function authHost(): string {
	return region() === "intl"
		? "https://www.tiendanube.com"
		: "https://www.nuvemshop.com.br";
}

/** Resource base URL: {host}/{version}/{store_id}. */
export function apiBase(storeId: string): string {
	return `${apiHost()}/${API_VERSION}/${encodeURIComponent(storeId)}`;
}

/** Public URL of this site, without a trailing slash. */
export function appUrl(): string | null {
	return env("APP_URL")?.replace(/\/+$/, "") ?? null;
}

/**
 * Mandatory User-Agent, "AppName (contact)": without it the API answers 400.
 * The contact is the e-mail, or the site URL when no e-mail is configured.
 */
export function userAgent(): string {
	const name = env("NUVEMSHOP_APP_NAME") ?? "Kodon Taiko";
	const contact = env("NUVEMSHOP_CONTACT_EMAIL") ?? appUrl();
	return contact ? `${name} (${contact})` : name;
}

export interface NuvemshopCreds {
	storeId: string;
	accessToken: string;
}

/**
 * Store credentials from the environment. null when they are not configured,
 * which is the signal for the storefront to run in MOCK mode.
 */
export function credsFromEnv(): NuvemshopCreds | null {
	const storeId = env("NUVEMSHOP_STORE_ID");
	const accessToken = env("NUVEMSHOP_ACCESS_TOKEN");
	if (!storeId || !accessToken) return null;
	return { storeId, accessToken };
}

export function isConfigured(): boolean {
	return credsFromEnv() !== null;
}

export interface NuvemshopAppCreds {
	clientId: string;
	clientSecret: string;
}

/** App credentials (Partners Portal): OAuth and webhook signature. */
export function appCredsFromEnv(): NuvemshopAppCreds | null {
	const clientId = env("NUVEMSHOP_CLIENT_ID");
	const clientSecret = env("NUVEMSHOP_CLIENT_SECRET");
	if (!clientId || !clientSecret) return null;
	return { clientId, clientSecret };
}
