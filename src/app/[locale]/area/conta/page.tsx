import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { changePasswordAction, updateNameAction } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import { Field, PageHeader, Section } from "@/components/area/primitives";
import { buttonPrimary, cardClass } from "@/components/area/styles";
import { requireActor } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("area.account");
	return { title: t("title") };
}

export default async function AccountPage() {
	const actor = await requireActor();
	const t = await getTranslations();

	return (
		<>
			<PageHeader
				label={t("area.account.label")}
				title={t("area.account.title")}
				description={`${actor.email} · ${t("area.account.role")}: ${t(`area.roles.${actor.role}`)}`}
			/>

			<Section title={t("area.account.profileTitle")}>
				<ActionForm
					action={updateNameAction}
					className={`${cardClass} max-w-xl space-y-4`}
				>
					<Field
						label={t("auth.name")}
						name="name"
						defaultValue={actor.name}
						autoComplete="name"
						maxLength={100}
						required
					/>
					<SubmitButton className={buttonPrimary}>
						{t("area.common.save")}
					</SubmitButton>
				</ActionForm>
			</Section>

			<Section title={t("area.account.passwordTitle")}>
				<ActionForm
					action={changePasswordAction}
					className={`${cardClass} max-w-xl space-y-4`}
					resetOnSuccess
				>
					<Field
						label={t("area.account.currentPassword")}
						name="currentPassword"
						type="password"
						autoComplete="current-password"
						required
					/>
					<Field
						label={t("area.account.newPassword")}
						name="newPassword"
						type="password"
						autoComplete="new-password"
						minLength={8}
						hint={t("auth.passwordHint")}
						required
					/>
					<SubmitButton className={buttonPrimary}>
						{t("area.account.changePassword")}
					</SubmitButton>
				</ActionForm>
			</Section>
		</>
	);
}
