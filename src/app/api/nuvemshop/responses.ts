/** Respostas em texto das rotas de instalação, lidas por quem configura a loja. */

/** Nada aqui pode ficar em cache, em histórico de proxy ou em buscador. */
const PRIVATE_HEADERS = {
	"Content-Type": "text/plain; charset=utf-8",
	"Cache-Control": "no-store",
	"Referrer-Policy": "no-referrer",
	"X-Robots-Tag": "noindex",
};

export function textResponse(lines: string[], status = 200): Response {
	return new Response(lines.join("\n"), { status, headers: PRIVATE_HEADERS });
}

/**
 * Em produção a instalação fica desligada. Concluí-la gera um token novo, que
 * invalida o anterior, e produção nunca exibe token: o site ficaria sem acesso
 * à loja até uma nova instalação local.
 */
export function installDisabledResponse(): Response {
	return textResponse(
		[
			"A instalação do app é feita em ambiente local (npm run dev).",
			"Passo a passo em docs/nuvemshop.md.",
		],
		404,
	);
}
