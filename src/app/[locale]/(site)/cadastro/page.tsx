import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { signUpAction } from "@/actions/auth";
import { localizedPath } from "@/actions/support";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import { AuthShell, Field } from "@/components/area/primitives";
import { buttonPrimary, inlineLink } from "@/components/area/styles";
import { Link } from "@/i18n/navigation";
import { safeNextPath } from "@/lib/auth/area-guard";
import { getActor } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("auth.signUp");
	return { title: t("title"), robots: { index: false } };
}

export default async function SignUpPage({
	searchParams,
}: PageProps<"/[locale]/cadastro">) {
	const nextPath = safeNextPath((await searchParams).next);
	if (await getActor()) {
		redirect(nextPath ?? (await localizedPath("/area")));
	}

	const t = await getTranslations("auth");
	const query = nextPath ? { next: nextPath } : undefined;

	return (
		<AuthShell label={t("label")} title={t("signUp.title")}>
			<ActionForm action={signUpAction} className="space-y-4">
				{nextPath && <input type="hidden" name="next" value={nextPath} />}
				<Field
					label={t("name")}
					name="name"
					autoComplete="name"
					maxLength={100}
					required
				/>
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
					autoComplete="new-password"
					minLength={8}
					hint={t("passwordHint")}
					required
				/>
				<SubmitButton className={`${buttonPrimary} w-full`}>
					{t("signUp.submit")}
				</SubmitButton>
			</ActionForm>
			<p className="mt-4 text-sm text-muted-foreground">
				{t("signUp.haveAccount")}{" "}
				<Link href={{ pathname: "/entrar", query }} className={inlineLink}>
					{t("signUp.signIn")}
				</Link>
			</p>
		</AuthShell>
	);
}
