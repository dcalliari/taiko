/**
 * Cliente HTTP da Nuvemshop.
 * - Envia os cabeçalhos obrigatórios (Authentication, User-Agent, Content-Type).
 * - Respeita o limite de requisições (balde de 40, vaza 2 por segundo): no 429
 *   espera o que o cabeçalho x-rate-limit-reset pede antes de repetir.
 * - Limita cada tentativa com um tempo máximo, para a API parada não segurar
 *   quem chamou.
 * Só no servidor: é o que mantém o token da loja fora do navegador.
 */
import { apiBase, type NuvemshopCreds, userAgent } from "./config";

export interface ApiResult<T> {
	data: T;
	/** Total de itens (cabeçalho x-total-count) nas listas paginadas. */
	totalCount: number | null;
	/** O cabeçalho Link anuncia uma próxima página. */
	hasNextPage: boolean;
}

export class NuvemshopError extends Error {
	readonly status: number;
	readonly body: string;

	constructor(status: number, body: string) {
		super(`A API da Nuvemshop respondeu ${status}`);
		this.name = "NuvemshopError";
		this.status = status;
		this.body = body;
	}
}

/** Um 404 dizendo "Last page is 0" é como a API informa uma lista vazia. */
export function isEmptyListResponse(e: unknown): boolean {
	return (
		e instanceof NuvemshopError &&
		e.status === 404 &&
		e.body.includes("Last page is 0")
	);
}

export const MAX_RETRIES = 2;
export const REQUEST_TIMEOUT_MS = 10_000;
const MAX_BACKOFF_MS = 2000;
const DEFAULT_BACKOFF_MS = 500;

function sleep(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffMs(res: Response | null, attempt: number): number {
	const reset = Number(res?.headers.get("x-rate-limit-reset"));
	const base =
		Number.isFinite(reset) && reset > 0
			? Math.min(reset, MAX_BACKOFF_MS)
			: DEFAULT_BACKOFF_MS;
	return base * (attempt + 1);
}

export interface RequestOpts {
	method?: "GET" | "POST" | "PUT" | "DELETE";
	query?: Record<string, string | number | boolean | undefined>;
	body?: unknown;
}

export async function nsRequest<T>(
	creds: NuvemshopCreds,
	path: string,
	opts: RequestOpts = {},
): Promise<ApiResult<T>> {
	const { method = "GET", query, body } = opts;

	const url = new URL(apiBase(creds.storeId) + path);
	if (query) {
		for (const [key, value] of Object.entries(query)) {
			if (value !== undefined) url.searchParams.set(key, String(value));
		}
	}

	const headers: Record<string, string> = {
		Authentication: `bearer ${creds.accessToken}`,
		"User-Agent": userAgent(),
		Accept: "application/json",
	};
	if (body !== undefined) {
		headers["Content-Type"] = "application/json; charset=utf-8";
	}

	// Uma escrita pode ter sido aplicada mesmo quando a resposta se perde ou
	// vem 5xx, então só leituras são repetidas nesses casos. Um 429 nunca foi
	// processado e pode ser repetido em qualquer método.
	const idempotent = method === "GET";

	for (let attempt = 0; ; attempt++) {
		const canRetry = attempt < MAX_RETRIES;
		let res: Response;
		try {
			res = await fetch(url, {
				method,
				headers,
				body: body !== undefined ? JSON.stringify(body) : undefined,
				cache: "no-store",
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
		} catch (e) {
			if (idempotent && canRetry) {
				await sleep(backoffMs(null, attempt));
				continue;
			}
			throw e;
		}

		const transient = res.status === 429 || (idempotent && res.status >= 500);
		if (transient && canRetry) {
			await res.body?.cancel();
			await sleep(backoffMs(res, attempt));
			continue;
		}

		const text = await res.text();
		if (!res.ok) throw new NuvemshopError(res.status, text);

		const total = res.headers.get("x-total-count");
		return {
			data: text ? (JSON.parse(text) as T) : (undefined as T),
			totalCount: total ? Number(total) : null,
			hasNextPage: /rel="?next"?/.test(res.headers.get("link") ?? ""),
		};
	}
}

/** GET de uma lista: o 404 "Last page is 0" vira uma página vazia. */
export async function nsRequestList<T>(
	creds: NuvemshopCreds,
	path: string,
	query?: RequestOpts["query"],
): Promise<ApiResult<T[]>> {
	try {
		const result = await nsRequest<T[]>(creds, path, { query });
		return { ...result, data: Array.isArray(result.data) ? result.data : [] };
	} catch (e) {
		if (isEmptyListResponse(e)) {
			return { data: [], totalCount: 0, hasNextPage: false };
		}
		throw e;
	}
}
