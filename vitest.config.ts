import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
	test: {
		environment: "node",
		include: ["src/**/*.test.{ts,tsx}"],
		// Subir um Postgres em memória e aplicar todas as migrations leva
		// segundos quando vários arquivos fazem isso em paralelo; os 5 s padrão
		// estouram em máquinas carregadas e no CI.
		testTimeout: 60_000,
		hookTimeout: 60_000,
		// Valores fixos para src/env.ts; testes de unidade nunca abrem conexão
		// com este banco (use createTestDatabase de src/db/testing.ts).
		env: {
			NEXT_PUBLIC_SITE_URL: "https://kodon.test",
			DATABASE_URL: "postgres://taiko@localhost:5432/taiko_test",
			BETTER_AUTH_SECRET: "segredo-so-dos-testes-de-unidade-0123456789",
		},
		server: {
			deps: {
				// next-intl importa "next/navigation" sem extensão, que só resolve
				// quando o pacote passa pelo pipeline do Vite.
				inline: ["next-intl"],
			},
		},
	},
});
