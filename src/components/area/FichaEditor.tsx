"use client";

import { useTranslations } from "next-intl";
import { useDeferredValue, useId, useMemo, useState } from "react";
import {
	type FichaContent,
	type SourceIssue,
	sourceToContent,
} from "@/lib/area/ficha-content";
import { FichaContentView } from "./FichaContentView";
import { hintClass, inputClass, labelClass, sectionTitleClass } from "./styles";

// O formato tem as chaves em português em qualquer idioma da interface.
const EXAMPLE = `título: Nome da música
bpm: 100

[VERSO A]
1 (x2): DON KON DONKON (HA!)
2: doko doko >DON _

[REFRÃO]
1: DON DON KA KA (X4)

sequência: VERSO A > REFRÃO > VERSO A`;

const HELP_ITEMS = [
	"strength",
	"marks",
	"repeats",
	"sequence",
	"header",
] as const;

/**
 * Campo de texto da ficha com a prévia ao lado: a folha desenhada e o player,
 * para ouvir enquanto escreve. Vive dentro de um formulário: o que é enviado é
 * o texto (campo `source`), e o servidor o valida de novo.
 */
export function FichaEditor({ initialSource }: { initialSource: string }) {
	const t = useTranslations("area");
	const [source, setSource] = useState(initialSource);
	const fieldId = useId();
	const hintId = useId();

	// A prévia redesenha a folha inteira: fica um passo atrás da digitação
	// para o campo nunca travar.
	const deferredSource = useDeferredValue(source);
	const parsed = useMemo(
		() => sourceToContent(deferredSource),
		[deferredSource],
	);

	// No meio da digitação o texto quase nunca fecha. A folha (e a música, se
	// estiver tocando) continua sendo a do último texto sem problemas.
	const [lastValid, setLastValid] = useState<FichaContent | null>(null);
	if (parsed.ok && parsed.content !== lastValid) setLastValid(parsed.content);

	function issueList(issues: SourceIssue[]) {
		return (
			<ul className="mt-2 list-disc pl-5">
				{issues.map((issue, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a mesma mensagem pode se repetir na mesma linha
					<li key={index}>
						{t("ficha.issueLine", {
							line: issue.line,
							message: issue.message,
						})}
					</li>
				))}
			</ul>
		);
	}

	return (
		<div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
			<div className="min-w-0">
				<label htmlFor={fieldId} className={labelClass}>
					{t("ficha.source")}
				</label>
				<textarea
					id={fieldId}
					name="source"
					value={source}
					onChange={(event) => setSource(event.target.value)}
					aria-describedby={hintId}
					rows={22}
					spellCheck={false}
					className={`${inputClass} font-mono text-sm`}
				/>
				<p id={hintId} className={hintClass}>
					{t("ficha.sourceHint")}
				</p>
				<details className="mt-3 text-sm">
					<summary className="cursor-pointer font-semibold text-primary">
						{t("ficha.help.title")}
					</summary>
					<ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground">
						{HELP_ITEMS.map((item) => (
							<li key={item}>{t(`ficha.help.${item}`)}</li>
						))}
					</ul>
					<p className="mt-3 text-muted-foreground">
						{t("ficha.help.example")}
					</p>
					<pre className="mt-2 overflow-x-auto border border-border bg-background p-3 font-mono text-xs text-foreground">
						{EXAMPLE}
					</pre>
				</details>
			</div>
			<div className="min-w-0">
				<h2 className={`${sectionTitleClass} mb-2 text-sm`}>
					{t("ficha.preview")}
				</h2>
				{parsed.ok ? (
					parsed.warnings.length > 0 && (
						<div className="mb-4 rounded-lg border border-kodon-gold p-4 text-sm">
							<p className="font-semibold">{t("ficha.warnings")}</p>
							{issueList(parsed.warnings)}
						</div>
					)
				) : (
					<div className="mb-4 rounded-lg border border-destructive p-4 text-sm text-destructive">
						<p className="font-semibold">{t("errors.source")}</p>
						{issueList(parsed.issues)}
						{lastValid && <p className="mt-3">{t("ficha.stalePreview")}</p>}
					</div>
				)}
				{lastValid && <FichaContentView content={lastValid} />}
			</div>
		</div>
	);
}
