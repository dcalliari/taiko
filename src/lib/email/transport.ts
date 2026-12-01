import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export type EmailMessage = {
	to: string;
	subject: string;
	text: string;
};

/**
 * A única emenda entre a aplicação e o que entrega e-mail. Um provedor real
 * (Resend, SES, SMTP...) entra implementando este tipo e sendo devolvido por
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

/**
 * Produção sem provedor: todo envio falha com barulho. Links de confirmação e
 * de redefinição de senha nunca podem sumir em silêncio nem vazar para o log.
 */
export function unconfiguredTransport(): EmailTransport {
	return {
		available: false,
		async send() {
			throw new Error(
				"Provedor de e-mail não configurado. Defina EMAIL_TRANSPORT ou acrescente um provedor em src/lib/email/transport.ts.",
			);
		},
	};
}

type TransportConfig = {
	transport?: "console" | "file";
	file?: string;
	production: boolean;
};

export function createEmailTransport({
	transport,
	file,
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
		case undefined:
			// O console é uma conveniência de desenvolvimento, nunca o padrão
			// implícito de produção.
			return production ? unconfiguredTransport() : consoleTransport();
	}
}
