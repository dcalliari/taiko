import type { NextRequest } from "next/server";
import { env } from "@/env";
import { exchangeCode, isSameState, STATE_COOKIE } from "@/lib/nuvemshop/oauth";
import { installDisabledResponse, textResponse } from "../responses";

export const dynamic = "force-dynamic";

function withoutStateCookie(response: Response): Response {
	response.headers.append(
		"Set-Cookie",
		`${STATE_COOKIE}=; Path=/api/nuvemshop; Max-Age=0; HttpOnly; SameSite=Lax`,
	);
	return response;
}

/**
 * Retorno da instalação do app. A Nuvemshop manda o lojista para cá com
 * ?code=...&state=...; o código é trocado pelo token da loja e os dois valores
 * que ligam o modo real aparecem na tela, para irem ao .env.local e aos
 * secrets do host. Só em ambiente local: ver installDisabledResponse.
 */
export async function GET(request: NextRequest) {
	if (env.NODE_ENV === "production") return installDisabledResponse();

	const code = request.nextUrl.searchParams.get("code");
	const state = request.nextUrl.searchParams.get("state");
	const expectedState = request.cookies.get(STATE_COOKIE)?.value;

	if (!isSameState(expectedState, state)) {
		return textResponse(
			[
				"Esta instalação não foi iniciada por este site, ou demorou demais.",
				"Comece de novo por /api/nuvemshop/install.",
			],
			403,
		);
	}
	if (!code) {
		return withoutStateCookie(
			textResponse(["A Nuvemshop não enviou o código de autorização."], 400),
		);
	}

	try {
		const token = await exchangeCode(code);
		return withoutStateCookie(
			textResponse([
				"App autorizado na loja.",
				"",
				"Copie para o .env.local e para os secrets do host de produção:",
				`NUVEMSHOP_STORE_ID=${token.user_id}`,
				`NUVEMSHOP_ACCESS_TOKEN=${token.access_token}`,
				"",
				`Permissões concedidas: ${token.scope}`,
				"Depois reinicie o servidor. Próximo passo: docs/nuvemshop.md.",
			]),
		);
	} catch (error) {
		console.error("[nuvemshop] falha ao concluir a instalação", error);
		return withoutStateCookie(
			textResponse(
				[
					"Não foi possível concluir a instalação.",
					"O código vale 5 minutos e só pode ser usado uma vez: comece de novo por /api/nuvemshop/install.",
				],
				502,
			),
		);
	}
}
