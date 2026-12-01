import { env } from "@/env";
import { createEmailTransport } from "./transport";

/** O transporte de e-mail da aplicação, escolhido pelas variáveis de ambiente. */
export const emailTransport = createEmailTransport({
	transport: env.EMAIL_TRANSPORT,
	file: env.EMAIL_FILE,
	resendApiKey: env.RESEND_API_KEY,
	from: env.EMAIL_FROM,
	production: env.NODE_ENV === "production",
});
