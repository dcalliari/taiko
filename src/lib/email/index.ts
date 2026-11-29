import { env } from "@/env";
import { createEmailTransport } from "./transport";

/** O transporte de e-mail da aplicação, escolhido pelas variáveis de ambiente. */
export const emailTransport = createEmailTransport({
	transport: env.EMAIL_TRANSPORT,
	file: env.EMAIL_FILE,
	production: env.NODE_ENV === "production",
});
