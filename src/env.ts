import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

// O valor de exemplo é público: quem o conhece forja cookies de sessão.
const EXAMPLE_AUTH_SECRET = "apenas-desenvolvimento-troque-em-producao";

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
		// Assina os cookies de sessão. Trocar o valor encerra todas as sessões.
		BETTER_AUTH_SECRET: z
			.string()
			.min(32)
			.refine(
				(value) =>
					process.env.NODE_ENV !== "production" ||
					value !== EXAMPLE_AUTH_SECRET,
				"em produção, gere um segredo próprio em vez de usar o de .env.example",
			),
		// Sem valor: console em desenvolvimento, recusa de envio em produção.
		EMAIL_TRANSPORT: z.enum(["console", "file"]).optional(),
		EMAIL_FILE: z.string().min(1).optional(),
		// "off" só nos testes automatizados, que entram muito mais rápido que
		// uma pessoa.
		AUTH_RATE_LIMIT: z.enum(["on", "off"]).default("on"),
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
