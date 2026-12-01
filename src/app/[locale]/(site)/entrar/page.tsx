import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { signInAction } from "@/actions/auth";
import { localizedPath } from "@/actions/support";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import { AuthShell, Field } from "@/components/area/primitives";
import { buttonPrimary, inlineLink, textLink } from "@/components/area/styles";
import { Link } from "@/i18n/navigation";
import { safeNextPath } from "@/lib/auth/area-guard";
import { getActor } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("auth.signIn");
	return { title: t("title"), robots: { index: false } };
}

export default async function SignInPage({
	searchParams,
}: PageProps<"/[locale]/entrar">) {
	const { next, senha } = await searchParams;
	const nextPath = safeNextPath(next);
	if (await getActor()) {
		redirect(nextPath ?? (await localizedPath("/area")));
	}

	const t = await getTranslations("auth");
	const query = nextPath ? { next: nextPath } : undefined;

	return (
		<AuthShell label={t("label")} title={t("signIn.title")}>
			{senha === "alterada" && (
				<p role="status" className="mb-4 text-sm text-secondary">
					{t("signIn.passwordChanged")}
				</p>
			)}
			<ActionForm action={signInAction} className="space-y-4">
				{nextPath && <input type="hidden" name="next" value={nextPath} />}
				<Field
					label={t("email")}
					name="email"
					type="email"
					autoComplete="email"
					required
				/>
				<Field
					label={t("password")}
					name="password"
					type="password"
					autoComplete="current-password"
					required
				/>
				<SubmitButton className={`${buttonPrimary} w-full`}>
					{t("signIn.submit")}
				</SubmitButton>
			</ActionForm>
			<p className="mt-4 text-sm">
				<Link href="/recuperar-senha" className={textLink}>
					{t("signIn.forgot")}
				</Link>
			</p>
			<p className="mt-2 text-sm text-muted-foreground">
				{t("signIn.noAccount")}{" "}
				<Link href={{ pathname: "/cadastro", query }} className={inlineLink}>
					{t("signIn.createAccount")}
				</Link>
			</p>
		</AuthShell>
	);
}
