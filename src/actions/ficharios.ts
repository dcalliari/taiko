"use server";

import { refresh } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { FormState } from "@/components/area/ActionForm";
import { db } from "@/db";
import { sourceToContent } from "@/lib/area/ficha-content";
import {
	createFichario,
	deleteFichario,
	getFichario,
	updateFichario,
} from "@/lib/area/ficharios";
import {
	createFicha,
	deleteFicha,
	duplicateFicha,
	moveFicha,
	publishVersion,
	reorderFichas,
	restoreVersion,
	saveDraft,
} from "@/lib/area/fichas";
import { markProgress } from "@/lib/area/progress";
import { requireActor } from "@/lib/auth/session";
import { areaFailure, field, goTo } from "./support";

function ficharioInput(formData: FormData) {
	return {
		title: field(formData, "title"),
		description: field(formData, "description"),
	};
}

export async function createFicharioAction(
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	let ficharioId: string;
	try {
		({ id: ficharioId } = await createFichario(
			db,
			actor,
			ficharioInput(formData),
		));
	} catch (error) {
		return areaFailure(error);
	}
	return goTo(`/area/ficharios/${ficharioId}`);
}

export async function updateFicharioAction(
	ficharioId: string,
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	try {
		await updateFichario(db, actor, ficharioId, ficharioInput(formData));
	} catch (error) {
		return areaFailure(error);
	}
	refresh();
	const t = await getTranslations("area.common");
	return { message: t("saved") };
}

export async function deleteFicharioAction(ficharioId: string): Promise<void> {
	const actor = await requireActor();
	await deleteFichario(db, actor, ficharioId);
	return goTo("/area/ficharios");
}

export async function createFichaAction(
	ficharioId: string,
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	let fichaId: string;
	try {
		({ id: fichaId } = await createFicha(db, actor, ficharioId, {
			title: field(formData, "title"),
			// Sem o campo (formulário antigo em cache), a ficha nasce em branco.
			template: field(formData, "template") || undefined,
		}));
	} catch (error) {
		return areaFailure(error);
	}
	return goTo(`/area/fichas/${fichaId}/editar`);
}

/** Troca a ficha de lugar com a vizinha de cima ou de baixo. */
export async function shiftFichaAction(
	ficharioId: string,
	fichaId: string,
	direction: "up" | "down",
): Promise<void> {
	const actor = await requireActor();
	const { fichas } = await getFichario(db, actor, ficharioId);
	const order = fichas.map((item) => item.id);
	const index = order.indexOf(fichaId);
	const neighbor = direction === "up" ? index - 1 : index + 1;
	if (index !== -1 && neighbor >= 0 && neighbor < order.length) {
		[order[index], order[neighbor]] = [order[neighbor], order[index]];
		await reorderFichas(db, actor, ficharioId, order);
	}
	refresh();
}

export async function duplicateFichaAction(
	fichaId: string,
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	let targetFicharioId: string;
	try {
		({ ficharioId: targetFicharioId } = await duplicateFicha(
			db,
			actor,
			fichaId,
			{
				title: field(formData, "title"),
				targetFicharioId: field(formData, "targetFicharioId"),
			},
		));
	} catch (error) {
		return areaFailure(error);
	}
	return goTo(`/area/ficharios/${targetFicharioId}`);
}

export async function moveFichaAction(
	fichaId: string,
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	let targetFicharioId: string;
	try {
		({ ficharioId: targetFicharioId } = await moveFicha(db, actor, fichaId, {
			targetFicharioId: field(formData, "targetFicharioId"),
		}));
	} catch (error) {
		return areaFailure(error);
	}
	return goTo(`/area/ficharios/${targetFicharioId}`);
}

export async function deleteFichaAction(fichaId: string): Promise<void> {
	const actor = await requireActor();
	await deleteFicha(db, actor, fichaId);
	refresh();
}

/**
 * Salva o texto do editor como rascunho. Com `intent=publish`, publica em
 * seguida: assim o que vira versão é exatamente o que está na tela.
 */
export async function saveFichaAction(
	fichaId: string,
	_state: FormState,
	formData: FormData,
): Promise<FormState> {
	const actor = await requireActor();
	const t = await getTranslations("area");
	const parsed = sourceToContent(field(formData, "source"));
	if (!parsed.ok) {
		const issues = parsed.issues.map((issue) => t("ficha.issueLine", issue));
		return { error: `${t("errors.source")} ${issues.join(" ")}` };
	}

	try {
		await saveDraft(db, actor, fichaId, parsed.content);
		refresh();
		if (field(formData, "intent") !== "publish") {
			return { message: t("ficha.draftSaved") };
		}
		const { number } = await publishVersion(db, actor, fichaId, {
			note: field(formData, "note"),
		});
		return { message: t("ficha.published", { number }) };
	} catch (error) {
		return areaFailure(error);
	}
}

export async function restoreVersionAction(
	fichaId: string,
	number: number,
): Promise<void> {
	const actor = await requireActor();
	await restoreVersion(db, actor, fichaId, number);
	refresh();
}

export async function markProgressAction(
	fichaId: string,
	mark: string,
): Promise<void> {
	const actor = await requireActor();
	await markProgress(db, actor, fichaId, mark);
	refresh();
}
