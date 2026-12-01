import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import { env } from "@/env";
import { emailTransport } from "@/lib/email";
import { siteUrl } from "@/lib/seo";
import { createAuth } from "./create-auth";

/** A instância de autenticação da aplicação. Só para código de servidor. */
export const auth = createAuth({
	db,
	email: emailTransport,
	baseURL: siteUrl,
	secret: env.BETTER_AUTH_SECRET,
	rateLimit: env.AUTH_RATE_LIMIT === "on",
	// Precisa ser o último plugin: grava os cookies de sessão quando a
	// autenticação é chamada de uma ação do servidor.
	plugins: [nextCookies()],
});
