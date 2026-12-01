import { routing } from "@/i18n/routing";

const AREA_PATH = new RegExp(
	`^(/(?:${routing.locales.join("|")}))?/area(?:/|$)`,
);

/**
 * Para onde mandar quem pede uma página da área sem cookie de sessão: o login
 * no mesmo idioma, lembrando o destino. Devolve null quando não há o que fazer.
 *
 * É só uma antecipação, feita no proxy para o destino não se perder. Ter o
 * cookie não prova nada: quem decide o acesso é `requireActor`, em cada página.
 */
export function loginRedirect(request: {
	pathname: string;
	search: string;
	hasSessionCookie: boolean;
}): string | null {
	const match = AREA_PATH.exec(request.pathname);
	if (!match || request.hasSessionCookie) return null;
	const next = encodeURIComponent(`${request.pathname}${request.search}`);
	return `${match[1] ?? ""}/entrar?next=${next}`;
}

/**
 * Destino pós-login vindo da URL. Só caminhos internos: nada de outra origem,
 * de `//host` nem de barra invertida, que navegadores tratam como `/`.
 */
export function safeNextPath(value: unknown): string | null {
	if (typeof value !== "string") return null;
	if (!value.startsWith("/") || value.startsWith("//")) return null;
	if (value.includes("\\") || /[\r\n\t]/.test(value)) return null;
	return value;
}
