/**
 * Configuração da API Nuvemshop/Tiendanube, lida de `env`. Só no servidor:
 * nenhuma destas variáveis pode chegar ao navegador.
 */
import { env } from "@/env";

/** Versão da API fixada: a URL base sempre a carrega. */
export const API_VERSION = "2025-03";

/** Host da API da região configurada. */
export function apiHost(): string {
	return env.NUVEMSHOP_REGION === "intl"
		? "https://api.tiendanube.com"
		: "https://api.nuvemshop.com.br";
}

/** Host das páginas de autorização do app e da troca do código pelo token. */
export function authHost(): string {
	return env.NUVEMSHOP_REGION === "intl"
		? "https://www.tiendanube.com"
		: "https://www.nuvemshop.com.br";
}

/** URL base dos recursos: {host}/{versão}/{store_id}. */
export function apiBase(storeId: string): string {
	return `${apiHost()}/${API_VERSION}/${encodeURIComponent(storeId)}`;
}

/**
 * User-Agent obrigatório, "NomeDoApp (contato)": sem ele a API responde 400.
 * O contato é o e-mail ou, na falta dele, o endereço do site.
 */
export function userAgent(): string {
	const contact = env.NUVEMSHOP_CONTACT_EMAIL ?? env.NEXT_PUBLIC_SITE_URL;
	return `${env.NUVEMSHOP_APP_NAME} (${contact})`;
}

export interface NuvemshopCreds {
	storeId: string;
	accessToken: string;
}

/**
 * Credenciais da loja. null quando não estão configuradas, que é o sinal para
 * a vitrine rodar em modo MOCK.
 */
export function credsFromEnv(): NuvemshopCreds | null {
	const storeId = env.NUVEMSHOP_STORE_ID;
	const accessToken = env.NUVEMSHOP_ACCESS_TOKEN;
	if (!storeId || !accessToken) return null;
	return { storeId, accessToken };
}

export interface NuvemshopAppCreds {
	clientId: string;
	clientSecret: string;
}

/** Credenciais do app (Portal de Parceiros): OAuth e assinatura dos webhooks. */
export function appCredsFromEnv(): NuvemshopAppCreds | null {
	const clientId = env.NUVEMSHOP_CLIENT_ID;
	const clientSecret = env.NUVEMSHOP_CLIENT_SECRET;
	if (!clientId || !clientSecret) return null;
	return { clientId, clientSecret };
}
