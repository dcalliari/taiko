import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export type EmailMessage = {
	to: string;
	subject: string;
	text: string;
};

/**
 * A única emenda entre a aplicação e o que entrega e-mail. Outro provedor
 * (SES, SMTP...) entra implementando este tipo e sendo devolvido por
 * `createEmailTransport`. Veja docs/area-autenticada.md.
 */
export type EmailTransport = {
	/**
	 * Falso quando não há para onde enviar. A biblioteca de autenticação envia
	 * em segundo plano e engole a falha: quem promete um e-mail à pessoa
	 * confere isto antes, em vez de mandá-la esperar uma mensagem que não vem.
	 */
	readonly available: boolean;
	send(message: EmailMessage): Promise<void>;
};

/** Desenvolvimento: imprime a mensagem, com os links, em vez de enviar. */
export function consoleTransport(
	write: (line: string) => void = console.info,
): EmailTransport {
	return {
		available: true,
		async send({ to, subject, text }) {
			write(
				[
					"----- e-mail (não enviado, transporte console) -----",
					`Para: ${to}`,
					`Assunto: ${subject}`,
					"",
					text,
					"----------------------------------------------------",
				].join("\n"),
			);
		},
	};
}

/** Testes de fluxo: acrescenta cada mensagem como uma linha JSON que o teste lê de volta. */
export function fileTransport(file: string): EmailTransport {
	return {
		available: true,
		async send(message) {
			await mkdir(path.dirname(file), { recursive: true });
			await appendFile(file, `${JSON.stringify(message)}\n`, "utf8");
		},
	};
}

const RESEND_ENDPOINT = "https://api.resend.com/emails";
// O envio de confirmação e de redefinição roda em segundo plano: sem prazo,
// um provedor que não responde prenderia a tarefa indefinidamente.
const RESEND_TIMEOUT_MS = 10_000;
// Um lote de convites passa do limite de requisições por segundo do Resend:
// o 429 é repetido, mas com espera curta, porque o envio segura uma requisição.
const RESEND_MAX_ATTEMPTS = 3;
const RESEND_RETRY_FALLBACK_MS = 500;
const RESEND_RETRY_MAX_WAIT_MS = 2_000;

type ResendConfig = {
	apiKey: string;
	/** Remetente de um domínio verificado no Resend: "Nome <endereco@dominio>". */
	from: string;
};

/**
 * O motivo que o Resend dá para a recusa (`name` e `message` do corpo de
 * erro). Nunca inclui a mensagem enviada: o erro vai para o log, e os links
 * de confirmação e de redefinição não podem ir junto.
 */
async function resendRefusal(response: Response): Promise<string> {
	const raw = await response.text().catch(() => "");
	try {
		const body: unknown = JSON.parse(raw);
		if (body && typeof body === "object") {
			const { name, message } = body as Record<string, unknown>;
			const parts = [name, message].filter(
				(part): part is string => typeof part === "string" && part !== "",
			);
			if (parts.length > 0) return parts.join(": ");
		}
	} catch {
		// Corpo que não é JSON (uma página de erro de proxy, por exemplo).
	}
	return "sem detalhe do provedor";
}

/** Quanto esperar antes de repetir um 429: o `retry-after` (em segundos), com teto. */
function resendRetryWait(response: Response): number {
	const header = response.headers.get("retry-after");
	const seconds = header === null ? Number.NaN : Number(header);
	const wait =
		Number.isFinite(seconds) && seconds >= 0
			? seconds * 1000
			: RESEND_RETRY_FALLBACK_MS;
	return Math.min(wait, RESEND_RETRY_MAX_WAIT_MS);
}

/** Produção: entrega pela API HTTP do Resend. */
export function resendTransport({
	apiKey,
	from,
}: ResendConfig): EmailTransport {
	return {
		available: true,
		async send({ to, subject, text }) {
			for (let attempt = 1; ; attempt++) {
				let response: Response;
				try {
					response = await fetch(RESEND_ENDPOINT, {
						method: "POST",
						headers: {
							Authorization: `Bearer ${apiKey}`,
							"Content-Type": "application/json",
						},
						body: JSON.stringify({ from, to: [to], subject, text }),
						signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
					});
				} catch (cause) {
					throw new Error("Não foi possível falar com o Resend.", { cause });
				}
				if (response.ok) return;
				if (response.status !== 429 || attempt === RESEND_MAX_ATTEMPTS) {
					throw new Error(
						`O Resend recusou o e-mail (HTTP ${response.status}): ${await resendRefusal(response)}`,
					);
				}
				const wait = resendRetryWait(response);
				await response.body?.cancel();
				await new Promise((resolve) => setTimeout(resolve, wait));
			}
		},
	};
}

/**
 * Produção sem provedor: todo envio falha com barulho. Links de confirmação e
 * de redefinição de senha nunca podem sumir em silêncio nem vazar para o log.
 */
export function unconfiguredTransport(): EmailTransport {
	return {
		available: false,
		async send() {
			throw new Error(
				"Provedor de e-mail não configurado. Defina EMAIL_TRANSPORT=resend, RESEND_API_KEY e EMAIL_FROM (veja docs/area-autenticada.md).",
			);
		},
	};
}

type TransportConfig = {
	transport?: "console" | "file" | "resend";
	file?: string;
	resendApiKey?: string;
	from?: string;
	production: boolean;
};

export function createEmailTransport({
	transport,
	file,
	resendApiKey,
	from,
	production,
}: TransportConfig): EmailTransport {
	switch (transport) {
		case "console":
			return consoleTransport();
		case "file":
			if (!file) {
				throw new Error("EMAIL_TRANSPORT=file exige EMAIL_FILE.");
			}
			return fileTransport(file);
		case "resend":
			if (!resendApiKey || !from) {
				throw new Error(
					"EMAIL_TRANSPORT=resend exige RESEND_API_KEY e EMAIL_FROM.",
				);
			}
			return resendTransport({ apiKey: resendApiKey, from });
		case undefined:
			// O console é uma conveniência de desenvolvimento, nunca o padrão
			// implícito de produção.
			return production ? unconfiguredTransport() : consoleTransport();
	}
}
