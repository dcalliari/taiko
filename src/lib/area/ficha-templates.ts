import { ichigo, miyake } from "@/lib/notacao/musicas";
import {
	emptyFichaContent,
	type FichaContent,
	withTitle,
} from "./ficha-content";

/**
 * De onde uma ficha nova pode partir: em branco ou de uma das músicas que o
 * motor de notação já traz escritas. Fica fora de ficha-content.ts para que o
 * editor, que roda no navegador, não carregue as músicas junto.
 */
export const FICHA_TEMPLATES = ["blank", "miyake", "ichigo"] as const;

export type FichaTemplate = (typeof FICHA_TEMPLATES)[number];

export function templateContent(
	template: FichaTemplate,
	title: string,
): FichaContent {
	switch (template) {
		case "blank":
			return emptyFichaContent(title);
		case "miyake":
			return withTitle(miyake, title);
		case "ichigo":
			return withTitle(ichigo, title);
	}
}
