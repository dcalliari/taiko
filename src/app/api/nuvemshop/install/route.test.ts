import { afterEach, describe, expect, it, vi } from "vitest";
import { stubEnv } from "@/lib/nuvemshop/testing";

const APP = {
	NUVEMSHOP_CLIENT_ID: "4242",
	NUVEMSHOP_CLIENT_SECRET: "app-secret",
};

async function install(vars: Record<string, string>) {
	stubEnv(vars);
	const { GET } = await import("./route");
	return GET();
}

describe("GET /api/nuvemshop/install", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("manda o lojista autorizar o app, com um state guardado em cookie", async () => {
		const response = await install({ NODE_ENV: "development", ...APP });

		expect(response.status).toBe(307);
		const location = new URL(response.headers.get("location") ?? "");
		expect(location.origin + location.pathname).toBe(
			"https://www.nuvemshop.com.br/apps/4242/authorize",
		);
		const state = location.searchParams.get("state");
		expect(state).toMatch(/^[0-9a-f]{64}$/);

		const cookie = response.headers.get("set-cookie") ?? "";
		expect(cookie).toContain(`nuvemshop_oauth_state=${state}`);
		expect(cookie).toMatch(/HttpOnly/i);
		expect(cookie).toMatch(/SameSite=lax/i);
		expect(cookie).toContain("Path=/api/nuvemshop");
	});

	it("gera um state novo a cada instalação", async () => {
		const stateOf = async () =>
			new URL(
				(await install({ NODE_ENV: "development", ...APP })).headers.get(
					"location",
				) ?? "",
			).searchParams.get("state");

		expect(await stateOf()).not.toBe(await stateOf());
	});

	it("explica o que falta quando o app não está configurado", async () => {
		const response = await install({ NODE_ENV: "development" });

		expect(response.status).toBe(503);
		expect(await response.text()).toContain("NUVEMSHOP_CLIENT_ID");
		expect(response.headers.get("set-cookie")).toBeNull();
	});

	it("fica desligada em produção", async () => {
		const response = await install({ NODE_ENV: "production", ...APP });

		expect(response.status).toBe(404);
		expect(response.headers.get("location")).toBeNull();
		expect(response.headers.get("set-cookie")).toBeNull();
	});
});
