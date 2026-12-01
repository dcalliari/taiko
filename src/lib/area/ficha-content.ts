import {
	DEFAULT_BPM,
	DEFAULT_PART,
	type Song,
	songSchema,
} from "@/lib/notacao/model";
import { type NotationIssue, safeParseSong } from "@/lib/notacao/parser";
import { serializeSong } from "@/lib/notacao/serializer";

/**
 * O conteúdo de uma ficha é uma música do motor de notação (src/lib/notacao).
 * Este arquivo é a única ponte entre os dois: o resto da área guarda, versiona
 * e serve o conteúdo como um JSON opaco, validado aqui a cada entrada.
 *
 * O instrutor edita a forma de texto (docs/notacao.md). O que se guarda é o
 * modelo, não o texto: comentários (linhas com #) não sobrevivem ao salvar.
 */

const MAX_TITLE_LENGTH = 200;

// A maior ficha real do grupo tem pouco mais de mil caracteres.
const MAX_SOURCE_LENGTH = 50_000;

export const fichaContentSchema = songSchema.superRefine((song, ctx) => {
	if (song.title.length > MAX_TITLE_LENGTH) {
		ctx.addIssue({
			code: "custom",
			path: ["title"],
			message: `o título não pode passar de ${MAX_TITLE_LENGTH} caracteres`,
		});
	}
	if (serializeSong(song).length > MAX_SOURCE_LENGTH) {
		ctx.addIssue({
			code: "custom",
			message: `a ficha não pode passar de ${MAX_SOURCE_LENGTH} caracteres`,
		});
	}
});

export type FichaContent = Song;

export function emptyFichaContent(title: string): FichaContent {
	return {
		title,
		bpm: DEFAULT_BPM,
		swing: false,
		parts: [DEFAULT_PART],
		groups: [],
		notes: [],
		sections: [],
		sequence: [],
	};
}

/** O título mostrado nas listagens sai sempre do próprio conteúdo. */
export function titleOfContent(content: FichaContent): string {
	return content.title;
}

export function withTitle(content: FichaContent, title: string): FichaContent {
	return { ...content, title };
}

/** O conteúdo na forma de texto que o instrutor edita. */
export function contentToSource(content: FichaContent): string {
	return serializeSong(content);
}

/** Um problema no texto da ficha, com a linha onde está. */
export type SourceIssue = Pick<NotationIssue, "line" | "message">;

export type SourceResult =
	| { ok: true; content: FichaContent; warnings: SourceIssue[] }
	| { ok: false; issues: SourceIssue[] };

/**
 * Lê o texto do editor. Em caso de erro, devolve mensagens para o instrutor;
 * os avisos não impedem salvar (uma sílaba fora do vocabulário, por exemplo).
 */
export function sourceToContent(source: string): SourceResult {
	// Antes de analisar: o texto vem do navegador e o limite também protege o
	// analisador.
	if (source.length > MAX_SOURCE_LENGTH) {
		return {
			ok: false,
			issues: [
				{
					line: 1,
					message: `a ficha não pode passar de ${MAX_SOURCE_LENGTH} caracteres`,
				},
			],
		};
	}
	const parsed = safeParseSong(source);
	if (!parsed.ok) return { ok: false, issues: parsed.issues };

	const checked = fichaContentSchema.safeParse(parsed.song);
	if (!checked.success) {
		return {
			ok: false,
			issues: checked.error.issues.map((issue) => ({
				line: 1,
				message: issue.message,
			})),
		};
	}
	return { ok: true, content: checked.data, warnings: parsed.warnings };
}
