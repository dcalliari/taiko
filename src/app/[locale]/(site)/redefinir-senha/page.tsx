import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { resetPasswordAction } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import { AuthShell, Field } from "@/components/area/primitives";
import { buttonOutline, buttonPrimary } from "@/components/area/styles";
import { Link } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("auth.reset");
	return { title: t("title"), robots: { index: false } };
}

export default async function ResetPasswordPage({
	searchParams,
}: PageProps<"/[locale]/redefinir-senha">) {
	const { token, error } = await searchParams;
	const t = await getTranslations("auth");

	// O link do e-mail passa pela API de autenticação, que devolve o token
	// válido na URL ou um erro quando ele expirou ou já foi usado.
	if (typeof token !== "string" || error) {
		return (
			<AuthShell label={t("label")} title={t("reset.title")}>
				<p role="alert" className="text-destructive">
					{t("reset.invalid")}
				</p>
				<Link href="/recuperar-senha" className={`${buttonOutline} mt-6`}>
					{t("reset.requestNew")}
				</Link>
			</AuthShell>
		);
	}

	return (
		<AuthShell label={t("label")} title={t("reset.title")}>
			<ActionForm action={resetPasswordAction} className="space-y-4">
				<input type="hidden" name="token" value={token} />
				<Field
					label={t("reset.newPassword")}
					name="password"
					type="password"
					autoComplete="new-password"
					minLength={8}
					hint={t("passwordHint")}
					required
				/>
				<SubmitButton className={`${buttonPrimary} w-full`}>
					{t("reset.submit")}
				</SubmitButton>
			</ActionForm>
		</AuthShell>
	);
}
