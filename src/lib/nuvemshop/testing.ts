/**
 * Apoio aos testes do cliente Nuvemshop: um `fetch` roteirizado que registra
 * as requisições recebidas. Usado só pelos testes.
 */
import { vi } from "vitest";
import type { NuvemshopCreds } from "./config";

export const TEST_CREDS: NuvemshopCreds = {
	storeId: "123",
	accessToken: "test-token",
};

export interface RecordedRequest {
	method: string;
	url: URL;
	headers: Record<string, string>;
	body: unknown;
}

export function jsonResponse(
	body: unknown,
	init: { status?: number; headers?: Record<string, string> } = {},
): Response {
	return new Response(JSON.stringify(body), {
		status: init.status ?? 200,
		headers: { "Content-Type": "application/json", ...init.headers },
	});
}

type Reply = Response | Error | ((request: RecordedRequest) => Response);

/**
 * Substitui o fetch global. Cada chamada consome a próxima resposta; um Error
 * é lançado, como numa falha de rede. Desfaça com vi.unstubAllGlobals().
 */
export function stubFetch(...replies: Reply[]) {
	const requests: RecordedRequest[] = [];
	const queue = [...replies];
	const fetchMock = vi.fn(async (input: URL | string, init?: RequestInit) => {
		const request: RecordedRequest = {
			method: init?.method ?? "GET",
			url: new URL(String(input)),
			headers: (init?.headers ?? {}) as Record<string, string>,
			body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
		};
		requests.push(request);
		const reply = queue.shift();
		if (reply === undefined) {
			throw new Error(
				`Requisição inesperada: ${request.method} ${request.url}`,
			);
		}
		if (reply instanceof Error) throw reply;
		return typeof reply === "function" ? reply(request) : reply;
	});
	vi.stubGlobal("fetch", fetchMock);
	return { requests, fetchMock };
}

/**
 * Define variáveis de ambiente e descarta os módulos já carregados: `env` é
 * validado uma vez, na carga, então o que depende dele precisa ser importado
 * de novo (com import dinâmico) depois desta chamada. Desfaça com
 * vi.unstubAllEnvs().
 */
export function stubEnv(vars: Record<string, string>) {
	for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
	vi.resetModules();
}
