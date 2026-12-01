import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requestPasswordResetAction } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import { AuthShell, Field } from "@/components/area/primitives";
import { buttonPrimary, textLink } from "@/components/area/styles";
import { Link } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("auth.forgot");
	return { title: t("title"), robots: { index: false } };
}

export default async function ForgotPasswordPage() {
	const t = await getTranslations("auth");

	return (
		<AuthShell label={t("label")} title={t("forgot.title")}>
			<p className="mb-4 text-sm text-muted-foreground">
				{t("forgot.description")}
			</p>
			<ActionForm action={requestPasswordResetAction} className="space-y-4">
				<Field
					label={t("email")}
					name="email"
					type="email"
					autoComplete="email"
					required
				/>
				<SubmitButton className={`${buttonPrimary} w-full`}>
					{t("forgot.submit")}
				</SubmitButton>
			</ActionForm>
			<p className="mt-4 text-sm">
				<Link href="/entrar" className={textLink}>
					{t("forgot.back")}
				</Link>
			</p>
		</AuthShell>
	);
}
