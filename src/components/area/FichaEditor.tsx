"use client";

import { useId, useState } from "react";
import { sourceToContent } from "@/lib/area/ficha-content";
import { FichaContentView } from "./FichaContentView";
import { hintClass, inputClass, labelClass, sectionTitleClass } from "./styles";

interface FichaEditorProps {
	initialSource: string;
	labels: {
		source: string;
		sourceHint: string;
		preview: string;
		issues: string;
	};
}

/**
 * Campo de texto da ficha com a prévia ao lado. Vive dentro de um formulário:
 * o que é enviado é o texto (campo `source`), e o servidor o valida de novo.
 */
export function FichaEditor({ initialSource, labels }: FichaEditorProps) {
	const [source, setSource] = useState(initialSource);
	const fieldId = useId();
	const hintId = useId();
	const parsed = sourceToContent(source);

	return (
		<div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
			<div className="min-w-0">
				<label htmlFor={fieldId} className={labelClass}>
					{labels.source}
				</label>
				<textarea
					id={fieldId}
					name="source"
					value={source}
					onChange={(event) => setSource(event.target.value)}
					aria-describedby={hintId}
					rows={18}
					spellCheck={false}
					className={`${inputClass} font-mono text-sm`}
				/>
				<p id={hintId} className={hintClass}>
					{labels.sourceHint}
				</p>
			</div>
			<div className="min-w-0">
				<h2 className={`${sectionTitleClass} mb-2 text-sm`}>
					{labels.preview}
				</h2>
				{parsed.ok ? (
					<FichaContentView content={parsed.content} />
				) : (
					<div className="rounded-lg border border-destructive p-4 text-sm text-destructive">
						<p className="font-semibold">{labels.issues}</p>
						<ul className="mt-2 list-disc pl-5">
							{parsed.issues.map((issue) => (
								<li key={issue}>{issue}</li>
							))}
						</ul>
					</div>
				)}
			</div>
		</div>
	);
}
