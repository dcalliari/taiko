import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
	blockUserAction,
	setUserRoleAction,
	unblockUserAction,
} from "@/actions/users";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import { Field, PageHeader, SelectField } from "@/components/area/primitives";
import {
	badge,
	buttonOutline,
	cardClass,
	linkButton,
} from "@/components/area/styles";
import { db } from "@/db";
import { canChangeUserAccess, canManageUsers } from "@/lib/area/authorization";
import { ROLES } from "@/lib/area/roles";
import { listUsers } from "@/lib/area/users";
import { requireActor } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("area.users");
	return { title: t("title") };
}

export default async function UsersPage({
	searchParams,
}: PageProps<"/[locale]/area/usuarios">) {
	const actor = await requireActor();
	if (!canManageUsers(actor)) notFound();

	const { q } = await searchParams;
	const search = typeof q === "string" ? q : "";
	const users = await listUsers(db, actor, search);
	const t = await getTranslations("area");

	return (
		<>
			<PageHeader label={t("users.label")} title={t("users.title")} />

			<form
				method="get"
				className="mb-8 flex max-w-xl flex-wrap items-end gap-3"
			>
				<Field
					label={t("users.search")}
					name="q"
					type="search"
					defaultValue={search}
					className="min-w-0 flex-1"
				/>
				<button type="submit" className={buttonOutline}>
					{t("users.searchSubmit")}
				</button>
			</form>

			{users.length === 0 ? (
				<p className="text-muted-foreground">{t("users.empty")}</p>
			) : (
				<ul className="space-y-3">
					{users.map((user) => {
						const editable = canChangeUserAccess(actor, user);
						return (
							<li key={user.id} className={cardClass}>
								<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
									<div className="min-w-0">
										<span className="block break-words font-semibold">
											{user.name}
										</span>
										<span className="block break-all text-sm text-muted-foreground">
											{user.email}
										</span>
									</div>
									<div className="flex flex-wrap items-center gap-2">
										{!user.emailVerified && (
											<span className={badge.warning}>
												{t("users.unverified")}
											</span>
										)}
										<span
											className={user.blocked ? badge.danger : badge.success}
										>
											{user.blocked ? t("users.blocked") : t("users.active")}
										</span>
									</div>
								</div>

								{editable ? (
									<div className="mt-4 flex flex-wrap items-end justify-between gap-4">
										<ActionForm
											action={setUserRoleAction.bind(null, user.id)}
											className="flex flex-wrap items-end gap-3"
										>
											<SelectField
												label={t("users.roleOf", { name: user.name })}
												hideLabel
												name="role"
												defaultValue={user.role}
											>
												{ROLES.map((role) => (
													<option key={role} value={role}>
														{t(`roles.${role}`)}
													</option>
												))}
											</SelectField>
											<SubmitButton className={buttonOutline}>
												{t("users.changeRole")}
											</SubmitButton>
										</ActionForm>
										<form
											action={
												user.blocked
													? unblockUserAction.bind(null, user.id)
													: blockUserAction.bind(null, user.id)
											}
										>
											<button
												type="submit"
												className={linkButton}
												aria-label={t(
													user.blocked
														? "users.unblockLabel"
														: "users.blockLabel",
													{ name: user.name },
												)}
											>
												{user.blocked ? t("users.unblock") : t("users.block")}
											</button>
										</form>
									</div>
								) : (
									<p className="mt-3 text-sm text-muted-foreground">
										{t(`roles.${user.role}`)} · {t("users.you")}
									</p>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</>
	);
}
