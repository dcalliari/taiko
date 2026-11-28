import { z } from "zod";

/**
 * PROVISÓRIO. O modelo de verdade da ficha é do motor de notação
 * (src/lib/notacao). Enquanto ele não entra, este arquivo é o único que sabe o
 * que há dentro de uma ficha: o resto da área guarda, versiona e serve o
 * conteúdo como um JSON opaco validado aqui.
 *
 * Para trocar, mantenha os nomes exportados e aponte cada um para o motor:
 * `fichaContentSchema` vira `songSchema`, `FichaContent` vira `Song`,
 * `contentToSource` vira `serializeSong` e `sourceToContent` passa a usar
 * `safeParseSong`. Junto com este arquivo troca-se só o componente
 * src/components/area/FichaContentView.tsx, pelo `TaikoSheetPlayer`.
 */

const MAX_BODY_LENGTH = 100_000;

export const fichaContentSchema = z.strictObject({
	title: z.string().trim().min(1).max(200),
	body: z.string().max(MAX_BODY_LENGTH),
});

export type FichaContent = z.infer<typeof fichaContentSchema>;

export function emptyFichaContent(title: string): FichaContent {
	return { title, body: "" };
}

/** O título mostrado nas listagens sai sempre do próprio conteúdo. */
export function titleOfContent(content: FichaContent): string {
	return content.title;
}

export function withTitle(content: FichaContent, title: string): FichaContent {
	return { ...content, title };
}

// O formato de texto provisório imita o cabeçalho do formato definitivo: a
// primeira linha é "título: Nome da música" e o restante é o corpo da ficha.
const TITLE_LINE = /^\s*t[ií]tulo\s*:(.*)$/i;

/** O conteúdo na forma de texto que o instrutor edita. */
export function contentToSource(content: FichaContent): string {
	return `título: ${content.title}\n${content.body}`;
}

export type SourceResult =
	| { ok: true; content: FichaContent }
	| { ok: false; issues: string[] };

/** Lê o texto do editor. Em caso de erro, devolve mensagens para o instrutor. */
export function sourceToContent(source: string): SourceResult {
	const [firstLine = "", ...rest] = source.replace(/\r\n?/g, "\n").split("\n");
	const title = firstLine.match(TITLE_LINE)?.[1]?.trim();
	if (!title) {
		return {
			ok: false,
			issues: ['A primeira linha deve ser "título: Nome da música".'],
		};
	}
	const parsed = fichaContentSchema.safeParse({
		title,
		body: rest.join("\n"),
	});
	if (!parsed.success) {
		return {
			ok: false,
			issues: parsed.error.issues.map((issue) => issue.message),
		};
	}
	return { ok: true, content: parsed.data };
}
