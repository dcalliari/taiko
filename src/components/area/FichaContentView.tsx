"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { TaikoSheetPlayer } from "@/components/notacao";
import type { FichaContent } from "@/lib/area/ficha-content";

/**
 * A ficha como se lê e se toca: a folha desenhada, o player que acompanha
 * cada sílaba, a grade de tempos e o PDF. É o único componente da área que
 * conhece o formato do conteúdo; o desenho e o som são do motor de notação.
 */
export function FichaContentView({ content }: { content: FichaContent }) {
	const t = useTranslations("area.ficha.player");

	// O player recarrega, e para de tocar, sempre que recebe outro objeto. A
	// página manda um objeto novo a cada atualização (marcar o progresso, por
	// exemplo), então a música só troca de identidade quando o conteúdo muda.
	const serialized = JSON.stringify(content);
	const song = useMemo(
		() => JSON.parse(serialized) as FichaContent,
		[serialized],
	);

	const labels = useMemo(
		() => ({
			play: t("play"),
			pause: t("pause"),
			stop: t("stop"),
			tempo: t("tempo"),
			resetTempo: t("resetTempo"),
			metronome: t("metronome"),
			sequence: t("sequence"),
			loop: t("loop"),
			loopNone: t("loopNone"),
			parts: t("parts"),
			mute: t("mute"),
			solo: t("solo"),
			groups: t("groups"),
			view: t("view"),
			views: { ficha: t("viewFicha"), grade: t("viewGrade") },
			downloadPdf: t("downloadPdf"),
			// As chaves são preenchidas pela própria folha, página a página.
			page: t.raw("page") as string,
		}),
		[t],
	);

	return <TaikoSheetPlayer song={song} labels={labels} />;
}
