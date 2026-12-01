"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import type { FormState } from "@/components/area/ActionForm";
import { canChangeUserAccess } from "@/lib/area/authorization";
import { isRole } from "@/lib/area/roles";
import { auth } from "@/lib/auth";
import { requireActor } from "@/lib/auth/session";
import { field } from "./support";

// A biblioteca confere que quem chama é admin. A regra da área acrescenta o
// que ela não sabe: ninguém mexe no próprio acesso.

export async function setUserRoleAction(
	userId: string,
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	const t = await getTranslations("area");
	const role = field(formData, "role");
	if (!canChangeUserAccess(actor, { id: userId })) {
		return { error: t("errors.denied") };
	}
	if (!isRole(role)) return { error: t("errors.invalid") };

	await auth.api.setRole({
		body: { userId, role },
		headers: await headers(),
	});
	refresh();
	return { message: t("common.saved") };
}

export async function blockUserAction(userId: string): Promise<void> {
	const actor = await requireActor();
	if (canChangeUserAccess(actor, { id: userId })) {
		await auth.api.banUser({ body: { userId }, headers: await headers() });
	}
	refresh();
}

export async function unblockUserAction(userId: string): Promise<void> {
	const actor = await requireActor();
	if (canChangeUserAccess(actor, { id: userId })) {
		await auth.api.unbanUser({ body: { userId }, headers: await headers() });
	}
	refresh();
}
