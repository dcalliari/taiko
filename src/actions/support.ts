import { getLocale, getTranslations } from "next-intl/server";
import type { FormState } from "@/components/area/ActionForm";
import { getPathname, redirect } from "@/i18n/navigation";
import {
	AccessDeniedError,
	InvalidInputError,
	InvalidInviteError,
	NotFoundError,
} from "@/lib/area/errors";
import { siteUrl } from "@/lib/seo";

/** Apoio comum das ações do servidor. Este arquivo não é uma ação. */

export function field(formData: FormData, name: string): string {
	const value = formData.get(name);
	return typeof value === "string" ? value : "";
}

/** Redireciona para uma rota interna, no idioma da requisição. */
export async function goTo(href: string): Promise<never> {
	return redirect({ href, locale: await getLocale() });
}

/** Caminho de uma rota interna com o prefixo de idioma da requisição. */
export async function localizedPath(href: string): Promise<string> {
	return getPathname({ href, locale: await getLocale() });
}

export async function absoluteLocalizedUrl(href: string): Promise<string> {
	return `${siteUrl}${await localizedPath(href)}`;
}

/**
 * Traduz um erro de domínio em mensagem para o formulário. Qualquer outro
 * erro, inclusive o redirecionamento do Next, segue adiante.
 */
export async function areaFailure(error: unknown): Promise<FormState> {
	const t = await getTranslations("area.errors");
	if (error instanceof AccessDeniedError) return { error: t("denied") };
	if (error instanceof NotFoundError) return { error: t("notFound") };
	if (error instanceof InvalidInviteError) return { error: t("invalid") };
	if (error instanceof InvalidInputError) {
		return {
			error: error.reason === "no_changes" ? t("noChanges") : t("invalid"),
		};
	}
	throw error;
}
