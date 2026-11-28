import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

/**
 * Fonte única das variáveis de ambiente, validadas na inicialização.
 * Variável nova entra aqui e em .env.example; o código lê de `env`, nunca de
 * `process.env`.
 */
export const env = createEnv({
	server: {
		DATABASE_URL: z.url(),
		// Loja (Nuvemshop). Todas opcionais: sem loja e token o site roda em
		// modo MOCK. Passo a passo em docs/nuvemshop.md.
		NUVEMSHOP_CLIENT_ID: z.string().optional(),
		NUVEMSHOP_CLIENT_SECRET: z.string().optional(),
		NUVEMSHOP_STORE_ID: z
			.string()
			.regex(/^\d+$/, "deve ser o id numérico da loja")
			.optional(),
		NUVEMSHOP_ACCESS_TOKEN: z.string().optional(),
		NUVEMSHOP_APP_NAME: z.string().default("Kodon Taiko"),
		NUVEMSHOP_CONTACT_EMAIL: z.email().optional(),
		NUVEMSHOP_REGION: z.enum(["br", "intl"]).default("br"),
	},
	client: {
		NEXT_PUBLIC_SITE_URL: z.url(),
	},
	shared: {
		NODE_ENV: z
			.enum(["development", "test", "production"])
			.default("development"),
	},
	experimental__runtimeEnv: {
		NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
		NODE_ENV: process.env.NODE_ENV,
	},
	emptyStringAsUndefined: true,
	// Loja pela metade (só o id ou só o token) cairia em modo MOCK sem aviso
	// e mostraria produtos fictícios em produção.
	createFinalSchema: (shape, isServer) =>
		z
			.object(shape)
			.refine(
				(values) =>
					!isServer ||
					Boolean(values.NUVEMSHOP_STORE_ID) ===
						Boolean(values.NUVEMSHOP_ACCESS_TOKEN),
				{
					path: ["NUVEMSHOP_ACCESS_TOKEN"],
					message:
						"NUVEMSHOP_STORE_ID e NUVEMSHOP_ACCESS_TOKEN precisam ser definidos juntos",
				},
			),
});
