/**
 * OAuth 2 da Nuvemshop (no servidor).
 * Fluxo: o lojista abre a URL de instalação, autoriza o app e volta para
 * /api/nuvemshop/callback com ?code=...&state=...; o código é então trocado
 * pelo token da loja. O código vale 5 minutos e o token não expira: ele é
 * substituído quando o app é instalado de novo.
 * Ref.: https://tiendanube.github.io/api-documentation/authentication
 */
import { REQUEST_TIMEOUT_MS } from "./client";
import { appCredsFromEnv, authHost } from "./config";

export interface TokenResponse {
	access_token: string;
	token_type: string;
	scope: string;
	/** Mesmo valor do id da loja. */
	user_id: number;
}

/** Cookie que guarda o `state` entre a ida à Nuvemshop e o retorno. */
export const STATE_COOKIE = "nuvemshop_oauth_state";

/** Valor aleatório do parâmetro `state` (proteção do retorno contra CSRF). */
export function createState(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compara o state enviado com o que voltou, em tempo constante. */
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
 * URL que o lojista abre para instalar o app. O destino do retorno é o
 * cadastrado para o app no Portal de Parceiros, não um parâmetro.
 */
export function installUrl(state: string): string {
	const app = appCredsFromEnv();
	if (!app) throw new Error("NUVEMSHOP_CLIENT_ID/SECRET não configurados");
	const url = new URL(
		`${authHost()}/apps/${encodeURIComponent(app.clientId)}/authorize`,
	);
	url.searchParams.set("state", state);
	return url.toString();
}

/** Troca o `code` recebido no retorno pelo token da loja. */
export async function exchangeCode(code: string): Promise<TokenResponse> {
	const app = appCredsFromEnv();
	if (!app) throw new Error("NUVEMSHOP_CLIENT_ID/SECRET não configurados");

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
		throw new Error(`A troca do código falhou (${res.status}): ${text}`);
	}
	const token = JSON.parse(text) as Partial<TokenResponse>;
	// Um código inválido pode ser respondido com 200 e um objeto de erro.
	if (!token.access_token || !token.user_id) {
		throw new Error(`A troca do código não devolveu token: ${text}`);
	}
	return token as TokenResponse;
}
