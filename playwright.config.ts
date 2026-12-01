import path from "node:path";
import nextEnv from "@next/env";
import { defineConfig, devices } from "@playwright/test";

// Os testes da área falam com o banco (scripts/set-role.mjs): carrega os
// mesmos arquivos .env que o Next, como faz o drizzle.config.ts. O pacote é
// CommonJS e o Playwright carrega este arquivo como módulo ES.
nextEnv.loadEnvConfig(process.cwd());

const port = Number(process.env.E2E_PORT ?? 3210);
const baseURL = `http://localhost:${port}`;

/** Onde o servidor sob teste grava os e-mails que enviaria. */
export const emailFile = path.resolve("test-results/outbox/emails.jsonl");

export default defineConfig({
	testDir: "./e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: process.env.CI
		? [["github"], ["html", { open: "never" }]]
		: [["list"]],
	use: {
		baseURL,
		locale: "pt-BR",
		trace: "on-first-retry",
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
	// Os fluxos rodam contra o build de produção, o mesmo que vai ao ar.
	// DATABASE_URL vem do ambiente ou de .env.local, como em qualquer execução.
	webServer: {
		command: `npm run build && npm run start -- --port ${port}`,
		url: baseURL,
		reuseExistingServer: !process.env.CI,
		timeout: 180_000,
		env: {
			NEXT_PUBLIC_SITE_URL: baseURL,
			// A loja roda sempre em modo MOCK: vazio vence o .env.local, e os fluxos
			// nunca criam pedido na loja real de quem a tem configurada.
			NUVEMSHOP_STORE_ID: "",
			NUVEMSHOP_ACCESS_TOKEN: "",
			// Sessões dos testes são descartáveis e não saem desta máquina.
			BETTER_AUTH_SECRET:
				process.env.BETTER_AUTH_SECRET ??
				"apenas-e2e-sessoes-descartaveis-0123456789",
			// Os e-mails vão para um arquivo que os testes leem (e2e/support).
			EMAIL_TRANSPORT: "file",
			EMAIL_FILE: emailFile,
			// Os testes entram muito mais rápido que uma pessoa.
			AUTH_RATE_LIMIT: "off",
		},
	},
});
