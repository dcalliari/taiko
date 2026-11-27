/**
 * Test helpers for the Nuvemshop client: a scripted `fetch` that records the
 * requests it receives. Used by the tests only.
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
 * Replaces the global fetch. Each call consumes the next reply; an Error is
 * thrown, as a network failure would be. Restore with vi.unstubAllGlobals().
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
			throw new Error(`Unexpected request: ${request.method} ${request.url}`);
		}
		if (reply instanceof Error) throw reply;
		return typeof reply === "function" ? reply(request) : reply;
	});
	vi.stubGlobal("fetch", fetchMock);
	return { requests, fetchMock };
}
