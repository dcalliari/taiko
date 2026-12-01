import { createTranslator } from "next-intl";
import ja from "@/i18n/locales/ja.json";
import pt from "@/i18n/locales/pt.json";
import type { Locale } from "@/i18n/routing";
import type { EmailMessage } from "./transport";

const messages = { pt, ja };

type Body = Omit<EmailMessage, "to">;

// Os e-mails saem de rotas de API e de retornos de chamada da biblioteca de
// autenticação, fora do ciclo de renderização: o tradutor é montado direto
// dos arquivos de idioma, sem depender da requisição.
function translator(locale: Locale) {
	return createTranslator({
		locale,
		messages: messages[locale],
		namespace: "email",
	});
}

function compose(locale: Locale, subject: string, paragraphs: string[]): Body {
	const groupName = translator(locale)("groupName");
	return {
		subject: `${subject} | ${groupName}`,
		text: [...paragraphs, groupName].join("\n\n"),
	};
}

export function verificationEmail(
	locale: Locale,
	data: { name: string; url: string },
): Body {
	const t = translator(locale);
	return compose(locale, t("verification.subject"), [
		t("verification.greeting", { name: data.name }),
		t("verification.body"),
		data.url,
		t("verification.ignore"),
	]);
}

export function passwordResetEmail(
	locale: Locale,
	data: { name: string; url: string },
): Body {
	const t = translator(locale);
	return compose(locale, t("passwordReset.subject"), [
		t("passwordReset.greeting", { name: data.name }),
		t("passwordReset.body"),
		data.url,
		t("passwordReset.ignore"),
	]);
}

export function inviteEmail(
	locale: Locale,
	data: {
		turmaName: string;
		instructorName: string;
		url: string;
		validDays: number;
	},
): Body {
	const t = translator(locale);
	return compose(locale, t("invite.subject", { turma: data.turmaName }), [
		t("invite.body", {
			instructor: data.instructorName,
			turma: data.turmaName,
		}),
		t("invite.action"),
		data.url,
		t("invite.validity", { days: data.validDays }),
	]);
}
