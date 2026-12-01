import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/area/primitives";
import { buttonOutline } from "@/components/area/styles";
import { Link } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("auth.verify");
	return { title: t("title"), robots: { index: false } };
}

export default async function VerifyEmailPage() {
	const t = await getTranslations("auth");

	return (
		<AuthShell label={t("label")} title={t("verify.title")}>
			<p className="text-muted-foreground">{t("verify.description")}</p>
			<p className="mt-3 text-sm text-muted-foreground">{t("verify.hint")}</p>
			<Link href="/entrar" className={`${buttonOutline} mt-6`}>
				{t("verify.signIn")}
			</Link>
		</AuthShell>
	);
}
