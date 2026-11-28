import { NextResponse } from "next/server";
import { env } from "@/env";
import { createState, installUrl, STATE_COOKIE } from "@/lib/nuvemshop/oauth";
import { installDisabledResponse } from "../responses";

export const dynamic = "force-dynamic";

/** Validade do `state`: o tempo de entrar na loja e autorizar o app. */
const STATE_MAX_AGE_SECONDS = 600;

/**
 * Inicia a instalação do app na loja: guarda um `state` em cookie e manda o
 * lojista para a página de autorização da Nuvemshop. O retorno é conferido em
 * ../callback/route.ts.
 */
export function GET() {
	if (env.NODE_ENV === "production") return installDisabledResponse();

	const state = createState();
	let url: string;
	try {
		url = installUrl(state);
	} catch {
		return new Response(
			"Defina NUVEMSHOP_CLIENT_ID e NUVEMSHOP_CLIENT_SECRET no .env.local e reinicie o servidor (docs/nuvemshop.md).",
			{
				status: 503,
				headers: { "Content-Type": "text/plain; charset=utf-8" },
			},
		);
	}

	const response = NextResponse.redirect(url);
	response.cookies.set(STATE_COOKIE, state, {
		httpOnly: true,
		// Lax: o retorno é uma navegação vinda da Nuvemshop e precisa levar o cookie.
		sameSite: "lax",
		path: "/api/nuvemshop",
		maxAge: STATE_MAX_AGE_SECONDS,
	});
	return response;
}
