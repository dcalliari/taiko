import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { inviteEmail } from "./messages";
import {
	consoleTransport,
	createEmailTransport,
	fileTransport,
} from "./transport";

const message = { to: "ana@teste.local", subject: "Assunto", text: "Corpo" };

describe("transportes de e-mail", () => {
	it("o de console imprime a mensagem em vez de enviar", async () => {
		const write = vi.fn();
		await consoleTransport(write).send(message);

		expect(write).toHaveBeenCalledOnce();
		expect(write.mock.calls[0][0]).toContain("Para: ana@teste.local");
		expect(write.mock.calls[0][0]).toContain("Corpo");
	});

	it("o de arquivo acrescenta uma linha JSON por mensagem", async () => {
		const directory = await mkdtemp(path.join(tmpdir(), "taiko-email-"));
		const file = path.join(directory, "nova", "saida.jsonl");

		try {
			const transport = fileTransport(file);
			await transport.send(message);
			await transport.send({ ...message, subject: "Segundo" });

			const lines = (await readFile(file, "utf8")).trim().split("\n");
			expect(lines.map((line) => JSON.parse(line).subject)).toEqual([
				"Assunto",
				"Segundo",
			]);
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	});
});

describe("escolha do transporte", () => {
	it("sem configuração, fora de produção, usa o console", async () => {
		const info = vi.spyOn(console, "info").mockImplementation(() => {});
		const transport = createEmailTransport({ production: false });
		expect(transport.available).toBe(true);
		await transport.send(message);
		expect(info).toHaveBeenCalledOnce();
		info.mockRestore();
	});

	it("sem configuração, em produção, recusa o envio com erro explícito", async () => {
		const info = vi.spyOn(console, "info").mockImplementation(() => {});
		const transport = createEmailTransport({ production: true });
		expect(transport.available).toBe(false);
		await expect(transport.send(message)).rejects.toThrow(
			"Provedor de e-mail não configurado",
		);
		// O link nunca cai no log por omissão.
		expect(info).not.toHaveBeenCalled();
		info.mockRestore();
	});

	it("o transporte de arquivo exige o caminho", () => {
		expect(() =>
			createEmailTransport({ transport: "file", production: true }),
		).toThrow("EMAIL_FILE");
	});
});

describe("e-mail de convite", () => {
	const data = {
		turmaName: "Oficina de sábado",
		instructorName: "Andrey",
		url: "https://kodon.test/convite/abc",
		validDays: 14,
	};

	it("em português", () => {
		const email = inviteEmail("pt", data);
		expect(email.subject).toBe(
			"Convite para a turma Oficina de sábado | Grupo Kodon Amazon Taiko",
		);
		expect(email.text).toContain(
			"Andrey convidou você para a turma Oficina de sábado.",
		);
		expect(email.text).toContain(data.url);
		expect(email.text).toContain("14 dias");
	});

	it("em japonês", () => {
		const email = inviteEmail("ja", data);
		expect(email.subject).toBe(
			"クラス「Oficina de sábado」への招待 | 鼓動アマゾン太鼓",
		);
		expect(email.text).toContain(data.url);
		expect(email.text).toContain("14日間");
	});
});
