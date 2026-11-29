"use server";

import { refresh } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import type { FormState } from "@/components/area/ActionForm";
import { db } from "@/db";
import {
	publishFicharioToTurma,
	unpublishFicharioFromTurma,
} from "@/lib/area/ficharios";
import {
	createEmailInvites,
	createLinkInvite,
	EMAIL_INVITE_VALID_DAYS,
	revokeInvite,
} from "@/lib/area/invites";
import {
	createTurma,
	deleteTurma,
	getTurma,
	leaveTurma,
	removeStudentFromTurma,
	updateTurma,
} from "@/lib/area/turmas";
import { requireActor } from "@/lib/auth/session";
import { emailTransport } from "@/lib/email";
import { inviteEmail } from "@/lib/email/messages";
import { absoluteLocalizedUrl, areaFailure, field, goTo } from "./support";

function turmaInput(formData: FormData) {
	return {
		name: field(formData, "name"),
		description: field(formData, "description"),
	};
}

export async function createTurmaAction(
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	let turmaId: string;
	try {
		({ id: turmaId } = await createTurma(db, actor, turmaInput(formData)));
	} catch (error) {
		return areaFailure(error);
	}
	return goTo(`/area/turmas/${turmaId}`);
}

export async function updateTurmaAction(
	turmaId: string,
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	try {
		await updateTurma(db, actor, turmaId, turmaInput(formData));
	} catch (error) {
		return areaFailure(error);
	}
	refresh();
	const t = await getTranslations("area.common");
	return { message: t("saved") };
}

export async function deleteTurmaAction(turmaId: string): Promise<void> {
	const actor = await requireActor();
	await deleteTurma(db, actor, turmaId);
	return goTo("/area/turmas");
}

export async function leaveTurmaAction(turmaId: string): Promise<void> {
	const actor = await requireActor();
	await leaveTurma(db, actor, turmaId);
	return goTo("/area");
}

export async function removeStudentAction(
	turmaId: string,
	studentId: string,
): Promise<void> {
	const actor = await requireActor();
	await removeStudentFromTurma(db, actor, turmaId, studentId);
	refresh();
}

export type InviteLinkState = { error?: string; link?: string } | null;

/** Cria o convite por link e o devolve para ser copiado: é a única vez em que aparece. */
export async function createLinkInviteAction(
	turmaId: string,
	_state: InviteLinkState,
	_formData: FormData,
): Promise<InviteLinkState> {
	const actor = await requireActor();
	try {
		const { token } = await createLinkInvite(db, actor, turmaId);
		refresh();
		return { link: await absoluteLocalizedUrl(`/convite/${token}`) };
	} catch (error) {
		return areaFailure(error);
	}
}

export async function sendEmailInvitesAction(
	turmaId: string,
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	const t = await getTranslations("area");
	const emails = field(formData, "emails")
		.split(/[\s,;]+/)
		.filter(Boolean);

	try {
		const turma = await getTurma(db, actor, turmaId);
		const invites = await createEmailInvites(db, actor, turmaId, emails);
		const locale = await getLocale();
		try {
			for (const invite of invites) {
				await emailTransport.send({
					to: invite.email as string,
					...inviteEmail(locale, {
						turmaName: turma.name,
						instructorName: turma.instructorName,
						url: await absoluteLocalizedUrl(`/convite/${invite.token}`),
						validDays: EMAIL_INVITE_VALID_DAYS,
					}),
				});
			}
		} catch (error) {
			// Um convite cujo e-mail não saiu tem um token que ninguém conhece:
			// melhor cancelar todos e avisar do que deixar a lista mentindo.
			console.error("Convites por e-mail: falha no envio", error);
			for (const invite of invites) {
				await revokeInvite(db, actor, turmaId, invite.id);
			}
			return { error: t("errors.emailFailed") };
		}
		refresh();
		return { message: t("turma.invitesSent", { count: invites.length }) };
	} catch (error) {
		return areaFailure(error);
	}
}

export async function revokeInviteAction(
	turmaId: string,
	inviteId: string,
): Promise<void> {
	const actor = await requireActor();
	await revokeInvite(db, actor, turmaId, inviteId);
	refresh();
}

/** Publica na turma o fichário escolhido no formulário (campo `ficharioId`). */
export async function publishChosenFicharioAction(
	turmaId: string,
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	try {
		await publishFicharioToTurma(
			db,
			actor,
			field(formData, "ficharioId"),
			turmaId,
		);
	} catch (error) {
		return areaFailure(error);
	}
	refresh();
	return null;
}

export async function publishFicharioAction(
	ficharioId: string,
	turmaId: string,
): Promise<void> {
	const actor = await requireActor();
	await publishFicharioToTurma(db, actor, ficharioId, turmaId);
	refresh();
}

export async function unpublishFicharioAction(
	ficharioId: string,
	turmaId: string,
): Promise<void> {
	const actor = await requireActor();
	await unpublishFicharioFromTurma(db, actor, ficharioId, turmaId);
	refresh();
}
