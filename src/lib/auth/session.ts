import { toCookieOptions } from "better-auth/cookies";
import { cookies, headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import {
	type AuthCallResult,
	type AuthEndpoint,
	callAuthEndpoint,
	currentActor,
	type SignedInActor,
} from "./create-auth";
import { auth } from "./index";

/** Quem está logado nesta requisição, ou null. Uma leitura por requisição. */
export const getActor = cache(async (): Promise<SignedInActor | null> => {
	return currentActor(auth, await headers());
});

/**
 * Exige sessão. Toda página e toda ação da área começa por aqui: o proxy só
 * antecipa o redirecionamento de quem não tem cookie, e não vale como checagem.
 */
export async function requireActor(): Promise<SignedInActor> {
	const actor = await getActor();
	if (!actor) {
		return redirect({ href: "/entrar", locale: await getLocale() });
	}
	return actor;
}

/**
 * Chama a autenticação a partir de uma ação do servidor, com as mesmas
 * proteções de uma requisição HTTP (veja `callAuthEndpoint`), e grava na
 * resposta os cookies de sessão que ela emitir.
 */
export async function authRequest(
	path: AuthEndpoint,
	body: Record<string, unknown> = {},
): Promise<AuthCallResult> {
	const { result, cookies: issued } = await callAuthEndpoint(
		auth,
		path,
		body,
		await headers(),
	);
	const jar = await cookies();
	for (const [name, cookie] of issued) {
		jar.set(name, cookie.value, toCookieOptions(cookie));
	}
	return result;
}
