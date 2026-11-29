import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import createIntlMiddleware from "next-intl/middleware";
import { routing } from "@/i18n/routing";
import { loginRedirect } from "@/lib/auth/area-guard";
import { buildCsp } from "@/lib/security/csp";

const handleI18nRouting = createIntlMiddleware(routing);

export function proxy(request: NextRequest) {
	const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
	const csp = buildCsp({
		nonce,
		isDev: process.env.NODE_ENV === "development",
	});

	// O Next lê o nonce do cabeçalho CSP da requisição para aplicá-lo aos
	// scripts que gera.
	request.headers.set("Content-Security-Policy", csp);

	let response = handleI18nRouting(request);

	// Só depois de o idioma estar resolvido: um redirecionamento de idioma
	// (/area para /ja/area) acontece antes, e o login herda o prefixo certo.
	if (!response.headers.has("location")) {
		const login = loginRedirect({
			pathname: request.nextUrl.pathname,
			search: request.nextUrl.search,
			hasSessionCookie: getSessionCookie(request) !== null,
		});
		if (login) {
			response = NextResponse.redirect(new URL(login, request.url));
		}
	}

	response.headers.set("Content-Security-Policy", csp);
	return response;
}

export const config = {
	// Páginas apenas: /api, internos do Next e arquivos (com ponto) ficam de fora.
	matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
