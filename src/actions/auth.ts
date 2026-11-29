"use server";

import { refresh } from "next/cache";
import { redirect as rawRedirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { FormState } from "@/components/area/ActionForm";
import { db } from "@/db";
import { AccessDeniedError, InvalidInviteError } from "@/lib/area/errors";
import { acceptInvite } from "@/lib/area/invites";
import { safeNextPath } from "@/lib/auth/area-guard";
import type { AuthCallResult } from "@/lib/auth/create-auth";
import { authRequest, requireActor } from "@/lib/auth/session";
import { emailTransport } from "@/lib/email";
import { field, goTo, localizedPath } from "./support";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

const credentialsSchema = z.object({
	email: emailSchema,
	password: z.string().min(1),
});

const signUpSchema = z.object({
	name: z.string().trim().min(1).max(100),
	email: emailSchema,
	// Os limites de tamanho da senha são os da biblioteca, que responde com um
	// código próprio para cada um.
	password: z.string().min(1),
});

type ErrorTranslator = Awaited<
	ReturnType<typeof getTranslations<"auth.errors">>
>;

/** A mensagem para o formulário quando a autenticação recusa o pedido. */
function authFailure(
	result: Extract<AuthCallResult, { ok: false }>,
	t: ErrorTranslator,
): FormState {
	if (result.status === 429) return { error: t("tooManyRequests") };
	switch (result.code) {
		case "INVALID_EMAIL_OR_PASSWORD":
			return { error: t("invalidCredentials") };
		case "EMAIL_NOT_VERIFIED":
			return { error: t("emailNotVerified") };
		case "BANNED_USER":
			return { error: t("blocked") };
		case "PASSWORD_TOO_SHORT":
			return { error: t("passwordTooShort") };
		case "PASSWORD_TOO_LONG":
			return { error: t("passwordTooLong") };
		case "INVALID_TOKEN":
			return { error: t("invalidToken") };
		case "INVALID_PASSWORD":
			return { error: t("wrongPassword") };
		default:
			return { error: t("generic") };
	}
}

/** Para onde ir depois de entrar: o destino pedido, ou o início da área. */
async function destinationFrom(formData: FormData): Promise<string> {
	return (
		safeNextPath(field(formData, "next")) ?? (await localizedPath("/area"))
	);
}

export async function signInAction(
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const t = await getTranslations("auth.errors");
	const parsed = credentialsSchema.safeParse({
		email: field(formData, "email"),
		password: field(formData, "password"),
	});
	if (!parsed.success) return { error: t("invalidInput") };

	const destination = await destinationFrom(formData);
	const result = await authRequest("/sign-in/email", {
		...parsed.data,
		// O destino segue junto porque, sem e-mail confirmado, a biblioteca
		// reenvia o link de confirmação apontando para ele.
		callbackURL: destination,
	});
	if (!result.ok) return authFailure(result, t);
	// O destino já carrega o prefixo de idioma.
	rawRedirect(destination);
}

export async function signUpAction(
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const t = await getTranslations("auth.errors");
	const parsed = signUpSchema.safeParse({
		name: field(formData, "name"),
		email: field(formData, "email"),
		password: field(formData, "password"),
	});
	if (!parsed.success) return { error: t("invalidInput") };
	// Sem o e-mail de confirmação a conta nasceria sem ter como ser ativada.
	if (!emailTransport.available) return { error: t("emailUnavailable") };

	const result = await authRequest("/sign-up/email", {
		...parsed.data,
		callbackURL: await destinationFrom(formData),
	});
	if (!result.ok) return authFailure(result, t);
	return goTo("/verificar-email");
}

export async function requestPasswordResetAction(
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const t = await getTranslations("auth");
	const parsed = emailSchema.safeParse(field(formData, "email"));
	if (!parsed.success) return { error: t("errors.invalidInput") };
	if (!emailTransport.available) {
		return { error: t("errors.emailUnavailable") };
	}

	const result = await authRequest("/request-password-reset", {
		email: parsed.data,
		redirectTo: await localizedPath("/redefinir-senha"),
	});
	if (!result.ok) {
		return authFailure(result, await getTranslations("auth.errors"));
	}
	// A mesma resposta exista ou não a conta.
	return { message: t("forgot.sent") };
}

export async function resetPasswordAction(
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const t = await getTranslations("auth.errors");
	const token = field(formData, "token");
	const newPassword = field(formData, "password");
	if (!token || !newPassword) return { error: t("invalidInput") };

	const result = await authRequest("/reset-password", { newPassword, token });
	if (!result.ok) return authFailure(result, t);
	return goTo("/entrar?senha=alterada");
}

export async function signOutAction(): Promise<void> {
	// Sair é sempre possível: uma recusa aqui só significa que já não havia
	// sessão.
	await authRequest("/sign-out");
	return goTo("/");
}

export async function signOutToInviteAction(token: string): Promise<void> {
	await authRequest("/sign-out");
	return goTo(`/convite/${encodeURIComponent(token)}`);
}

export async function acceptInviteAction(token: string): Promise<void> {
	const actor = await requireActor();
	let turmaId: string;
	try {
		({ turmaId } = await acceptInvite(db, actor, token));
	} catch (error) {
		// A própria página do convite explica o que houve com ele.
		if (
			error instanceof InvalidInviteError ||
			error instanceof AccessDeniedError
		) {
			return goTo(`/convite/${encodeURIComponent(token)}`);
		}
		throw error;
	}
	return goTo(`/area/turmas/${turmaId}`);
}

const nameSchema = z.string().trim().min(1).max(100);

export async function updateNameAction(
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	await requireActor();
	const t = await getTranslations();
	const parsed = nameSchema.safeParse(field(formData, "name"));
	if (!parsed.success) return { error: t("auth.errors.invalidInput") };

	const result = await authRequest("/update-user", { name: parsed.data });
	if (!result.ok) {
		return authFailure(result, await getTranslations("auth.errors"));
	}
	// O nome aparece no cabeçalho da área.
	refresh();
	return { message: t("area.common.saved") };
}

export async function changePasswordAction(
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	await requireActor();
	const t = await getTranslations();
	const currentPassword = field(formData, "currentPassword");
	const newPassword = field(formData, "newPassword");
	if (!currentPassword || !newPassword) {
		return { error: t("auth.errors.invalidInput") };
	}

	const result = await authRequest("/change-password", {
		currentPassword,
		newPassword,
		revokeOtherSessions: true,
	});
	if (!result.ok) {
		return authFailure(result, await getTranslations("auth.errors"));
	}
	return { message: t("area.account.passwordChanged") };
}
