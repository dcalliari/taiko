/**
 * Nuvemshop HTTP client.
 * - Sends the mandatory headers (Authentication, User-Agent, Content-Type).
 * - Honours the rate limit (leaky bucket: 40 requests, leaks 2/s) by backing
 *   off on 429 using the x-rate-limit-reset header.
 * - Bounds every attempt with a timeout so a stalled upstream cannot hang the
 *   caller.
 * Server only: this is what keeps the access token out of the browser.
 */
import { apiBase, type NuvemshopCreds, userAgent } from "./config";

export interface ApiResult<T> {
	data: T;
	/** Total number of items (x-total-count header) on paginated lists. */
	totalCount: number | null;
	/** The Link header announces a next page. */
	hasNextPage: boolean;
}

export class NuvemshopError extends Error {
	readonly status: number;
	readonly body: string;

	constructor(status: number, body: string) {
		super(`Nuvemshop API responded ${status}`);
		this.name = "NuvemshopError";
		this.status = status;
		this.body = body;
	}
}

/** A 404 saying "Last page is 0" is how the API reports an empty list. */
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

	// A write may have been applied even when its answer is lost or is a 5xx,
	// so only reads are repeated after those. A 429 was never processed and is
	// safe to repeat for any method.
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

/** GET of a list: the "Last page is 0" 404 becomes an empty page. */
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
