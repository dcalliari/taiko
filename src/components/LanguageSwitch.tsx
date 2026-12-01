"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { languageTag, routing } from "@/i18n/routing";

const languageLabels = { pt: "PT", ja: "JP" } as const;

/** Alternância de idioma do cabeçalho: mantém a página atual. */
export default function LanguageSwitch() {
	const t = useTranslations("a11y");
	const locale = useLocale();
	const pathname = usePathname();

	return (
		// biome-ignore lint/a11y/useSemanticElements: fieldset é para controles de formulário; aqui são links
		<div
			role="group"
			aria-label={t("language")}
			className="flex items-center gap-1 text-sm font-heading font-semibold"
		>
			{routing.locales.map((targetLocale, index) => (
				<span key={targetLocale} className="flex items-center gap-1">
					{index > 0 && (
						<span className="text-muted-foreground" aria-hidden="true">
							|
						</span>
					)}
					{/*
					 * Navegação completa de propósito: recarregar a página renova
					 * o cookie de idioma no servidor e descarta o cache do
					 * roteador, que guarda redirecionamentos calculados com o
					 * idioma anterior.
					 */}
					<a
						href={`/${targetLocale}${pathname === "/" ? "" : pathname}`}
						hrefLang={languageTag[targetLocale]}
						aria-current={locale === targetLocale ? "true" : undefined}
						className={`px-2 py-1 transition-colors ${
							locale === targetLocale
								? "text-primary"
								: "text-muted-foreground hover:text-primary"
						}`}
					>
						{languageLabels[targetLocale]}
					</a>
				</span>
			))}
		</div>
	);
}
