import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inviteEmail } from "./messages";
import {
	consoleTransport,
	createEmailTransport,
	fileTransport,
	resendTransport,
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

describe("transporte do Resend", () => {
	const secretLink = "https://kodon.test/api/auth/verify-email?token=segredo";
	const confirmation = { ...message, text: `Confirme: ${secretLink}` };
	const transport = resendTransport({
		apiKey: "re_teste",
		from: "Kodon Taiko <nao-responda@kodon.test>",
	});

	function stubFetch(response: Response | Error) {
		const fetchMock = vi.fn<typeof fetch>(async () => {
			if (response instanceof Error) throw response;
			return response;
		});
		vi.stubGlobal("fetch", fetchMock);
		return fetchMock;
	}

	function rateLimited(headers?: HeadersInit) {
		return Response.json(
			{ name: "rate_limit_exceeded", message: "Too many requests" },
			{ status: 429, headers },
		);
	}

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it("entrega a mensagem pela API, com a chave e o remetente", async () => {
		const fetchMock = stubFetch(Response.json({ id: "abc" }));

		expect(transport.available).toBe(true);
		await transport.send(confirmation);

		expect(fetchMock).toHaveBeenCalledOnce();
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("https://api.resend.com/emails");
		expect(init?.method).toBe("POST");
		expect(new Headers(init?.headers).get("authorization")).toBe(
			"Bearer re_teste",
		);
		expect(JSON.parse(String(init?.body))).toEqual({
			from: "Kodon Taiko <nao-responda@kodon.test>",
			to: ["ana@teste.local"],
			subject: "Assunto",
			text: confirmation.text,
		});
	});

	it("lança erro com o motivo quando o provedor recusa", async () => {
		stubFetch(
			Response.json(
				{
					statusCode: 403,
					name: "validation_error",
					message: "The kodon.test domain is not verified.",
				},
				{ status: 403 },
			),
		);

		await expect(transport.send(confirmation)).rejects.toThrow(
			"O Resend recusou o e-mail (HTTP 403): validation_error: The kodon.test domain is not verified.",
		);
	});

	it("lança erro mesmo quando a recusa não vem em JSON", async () => {
		stubFetch(new Response("<html>Bad Gateway</html>", { status: 502 }));

		await expect(transport.send(confirmation)).rejects.toThrow(
			"O Resend recusou o e-mail (HTTP 502): sem detalhe do provedor",
		);
	});

	it("lança erro quando a rede falha", async () => {
		stubFetch(new TypeError("fetch failed"));

		await expect(transport.send(confirmation)).rejects.toThrow(
			"Não foi possível falar com o Resend.",
		);
	});

	it("repete depois de um 429, esperando o retry-after", async () => {
		vi.useFakeTimers();
		const fetchMock = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(rateLimited({ "retry-after": "1" }))
			.mockResolvedValueOnce(Response.json({ id: "abc" }));
		vi.stubGlobal("fetch", fetchMock);

		const sent = transport.send(confirmation);
		await vi.advanceTimersByTimeAsync(999);
		expect(fetchMock).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(1);

		await expect(sent).resolves.toBeUndefined();
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual(
			JSON.parse(String(fetchMock.mock.calls[0][1]?.body)),
		);
	});

	it("sem retry-after, repete depois de uma espera curta", async () => {
		vi.useFakeTimers();
		const fetchMock = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(rateLimited())
			.mockResolvedValueOnce(Response.json({ id: "abc" }));
		vi.stubGlobal("fetch", fetchMock);

		const sent = transport.send(confirmation);
		await vi.advanceTimersByTimeAsync(500);

		await expect(sent).resolves.toBeUndefined();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("desiste na terceira tentativa quando o 429 persiste", async () => {
		vi.useFakeTimers();
		const fetchMock = vi.fn<typeof fetch>(async () =>
			rateLimited({ "retry-after": "3600" }),
		);
		vi.stubGlobal("fetch", fetchMock);

		const failure = transport.send(confirmation).catch((e: Error) => e);
		await vi.advanceTimersByTimeAsync(4_000);

		const error = await failure;
		expect(String(error)).toContain(
			"O Resend recusou o e-mail (HTTP 429): rate_limit_exceeded: Too many requests",
		);
		expect(String(error)).not.toContain(secretLink);
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});

	it("não repete uma recusa que não é 429", async () => {
		const fetchMock = stubFetch(new Response("", { status: 500 }));

		await expect(transport.send(confirmation)).rejects.toThrow("HTTP 500");
		expect(fetchMock).toHaveBeenCalledOnce();
	});

	it("não imprime nem devolve no erro o link da mensagem", async () => {
		const spies = (["info", "log", "warn", "error"] as const).map((level) =>
			vi.spyOn(console, level).mockImplementation(() => {}),
		);

		stubFetch(Response.json({ id: "abc" }));
		await transport.send(confirmation);

		stubFetch(
			Response.json(
				{ name: "validation_error", message: "Invalid `to` field" },
				{ status: 422 },
			),
		);
		const error = await transport.send(confirmation).catch((e: Error) => e);

		expect(String(error)).not.toContain(secretLink);
		for (const spy of spies) {
			expect(spy).not.toHaveBeenCalled();
			spy.mockRestore();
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

	it("com o Resend configurado, produção envia de verdade", async () => {
		const fetchMock = vi.fn<typeof fetch>(async () =>
			Response.json({ id: "abc" }),
		);
		vi.stubGlobal("fetch", fetchMock);

		const transport = createEmailTransport({
			transport: "resend",
			resendApiKey: "re_teste",
			from: "nao-responda@kodon.test",
			production: true,
		});
		expect(transport.available).toBe(true);
		await transport.send(message);
		expect(fetchMock).toHaveBeenCalledOnce();

		vi.unstubAllGlobals();
	});

	it("a chave e o remetente sozinhos não ligam o envio em produção", () => {
		const transport = createEmailTransport({
			resendApiKey: "re_teste",
			from: "nao-responda@kodon.test",
			production: true,
		});
		expect(transport.available).toBe(false);
	});

	it.each([
		{ resendApiKey: "re_teste" },
		{ from: "nao-responda@kodon.test" },
		{},
	])("o transporte do Resend exige a chave e o remetente (%o)", (config) => {
		expect(() =>
			createEmailTransport({
				transport: "resend",
				production: true,
				...config,
			}),
		).toThrow("EMAIL_TRANSPORT=resend exige RESEND_API_KEY e EMAIL_FROM.");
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
