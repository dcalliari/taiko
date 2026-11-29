import type { FichaContent } from "@/lib/area/ficha-content";

/**
 * PROVISÓRIO. Mostra o conteúdo da ficha como texto sobre "papel". Quando o
 * motor de notação entrar, este componente passa a renderizar o
 * `TaikoSheetPlayer` de src/components/notacao, que traz a ficha em tabela, o
 * player e o PDF. É o único componente que conhece o formato do conteúdo.
 */
export function FichaContentView({ content }: { content: FichaContent }) {
	return (
		<article className="overflow-x-auto rounded-lg bg-card p-5 text-card-foreground md:p-8">
			<h2 className="mb-4 font-heading text-xl font-black uppercase tracking-wide">
				{content.title}
			</h2>
			<pre className="whitespace-pre-wrap font-body text-sm leading-relaxed">
				{content.body}
			</pre>
		</article>
	);
}
