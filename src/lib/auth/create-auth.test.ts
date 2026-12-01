import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db";
import { session, user } from "@/db/schema";
import { createTestDatabase } from "@/db/testing";
import type { Role } from "@/lib/area/roles";
import type { EmailMessage } from "@/lib/email/transport";
import {
	type Auth,
	callAuthEndpoint,
	createAuth,
	currentActor,
	localeOfLink,
} from "./create-auth";
import { testPassword } from "./test-password";

const ORIGIN = "http://localhost:3000";
const PASSWORD = testPassword();

let db: Database;
let close: () => Promise<void>;
let auth: Auth;
const outbox: EmailMessage[] = [];
let sequence = 0;

beforeAll(async () => {
	({ db, close } = await createTestDatabase());
	auth = createAuth({
		db,
		email: {
			available: true,
			async send(message) {
				outbox.push(message);
			},
		},
		baseURL: ORIGIN,
		secret: "segredo-apenas-para-os-testes-0123456789",
		rateLimit: false,
	});
});

afterAll(async () => {
	await close();
});

function newEmail(): string {
	sequence += 1;
	return `pessoa${sequence}@teste.local`;
}

function messagesTo(email: string): EmailMessage[] {
	return outbox.filter((message) => message.to === email);
}

function lastLinkTo(email: string): URL {
	const link = messagesTo(email)
		.at(-1)
		?.text.match(/https?:\/\/\S+/)?.[0];
	if (!link) throw new Error(`nenhum link foi enviado para ${email}`);
	return new URL(link);
}

async function signUp(email: string, name = "Pessoa", callbackURL = "/area") {
	return auth.api.signUpEmail({
		body: { name, email, password: PASSWORD, callbackURL },
	});
}

async function verify(email: string) {
	const token = lastLinkTo(email).searchParams.get("token") as string;
	await auth.api.verifyEmail({ query: { token } });
}

/** Entra e devolve os cabeçalhos de requisição daquela sessão. */
async function signIn(email: string, password = PASSWORD): Promise<Headers> {
	const { headers } = await auth.api.signInEmail({
		body: { email, password },
		returnHeaders: true,
	});
	const cookie = headers
		.getSetCookie()
		.map((value) => value.split(";")[0])
		.join("; ");
	return new Headers({ cookie });
}

async function verifiedAccount(role: Role = "aluno") {
	const email = newEmail();
	await signUp(email);
	await verify(email);
	if (role !== "aluno") {
		await db.update(user).set({ role }).where(eq(user.email, email));
	}
	const [record] = await db.select().from(user).where(eq(user.email, email));
	return { id: record.id, email, headers: await signIn(email) };
}

describe("cadastro e confirmação de e-mail", () => {
	it("cria um aluno não confirmado e envia o link de confirmação", async () => {
		const email = newEmail();
		await signUp(email, "Aluna Nova");

		const [record] = await db.select().from(user).where(eq(user.email, email));
		expect(record).toMatchObject({
			name: "Aluna Nova",
			emailVerified: false,
			role: "aluno",
		});

		const [message] = messagesTo(email);
		expect(message.subject).toBe(
			"Confirme seu e-mail | Grupo Kodon Amazon Taiko",
		);
		expect(message.text).toContain("Olá, Aluna Nova.");
		expect(lastLinkTo(email).origin).toBe(ORIGIN);
	});

	it("escreve o e-mail em japonês quando o cadastro veio de /ja", async () => {
		const email = newEmail();
		await signUp(email, "Hanako", "/ja/area");

		const [message] = messagesTo(email);
		expect(message.subject).toBe("メールアドレスの確認 | 鼓動アマゾン太鼓");
		expect(message.text).toContain("Hanako さん");
	});

	it("não deixa o cadastro escolher o próprio papel", async () => {
		const email = newEmail();
		await auth.api
			.signUpEmail({
				body: {
					name: "Esperto",
					email,
					password: PASSWORD,
					role: "admin",
				} as never,
			})
			.catch(() => undefined);

		// Quer a biblioteca ignore o campo, quer recuse a requisição, nenhuma
		// conta privilegiada pode sair daí.
		const records = await db.select().from(user).where(eq(user.email, email));
		expect(records.filter((record) => record.role !== "aluno")).toEqual([]);
	});

	it("recusa a entrada até confirmar o e-mail, e reenvia o link", async () => {
		const email = newEmail();
		await signUp(email);
		expect(messagesTo(email)).toHaveLength(1);

		await expect(signIn(email)).rejects.toMatchObject({ statusCode: 403 });
		expect(messagesTo(email)).toHaveLength(2);
		expect(
			await db
				.select()
				.from(session)
				.innerJoin(user, eq(user.id, session.userId))
				.where(eq(user.email, email)),
		).toHaveLength(0);
	});

	it("entra depois da confirmação, como aluno", async () => {
		const { id, email, headers } = await verifiedAccount();
		expect(await currentActor(auth, headers)).toEqual({
			id,
			role: "aluno",
			name: "Pessoa",
			email,
		});
	});

	it("recusa senha errada", async () => {
		const { email } = await verifiedAccount();
		await expect(signIn(email, testPassword())).rejects.toMatchObject({
			statusCode: 401,
		});
	});

	it("recusa senha curta", async () => {
		await expect(
			auth.api.signUpEmail({
				body: { name: "Curta", email: newEmail(), password: testPassword(7) },
			}),
		).rejects.toMatchObject({ statusCode: 400 });
	});

	it("não revela que um endereço já está cadastrado", async () => {
		const { email } = await verifiedAccount();
		const response = await signUp(email, "Curioso");

		expect(response.user.email).toBe(email);
		expect(response.token).toBeNull();
		const records = await db.select().from(user).where(eq(user.email, email));
		expect(records).toHaveLength(1);
		expect(records[0].name).toBe("Pessoa");
	});

	it("não responde ninguém quando não há sessão", async () => {
		expect(await currentActor(auth, new Headers())).toBeNull();
		expect(
			await currentActor(
				auth,
				new Headers({ cookie: "better-auth.session_token=forjado.assinatura" }),
			),
		).toBeNull();
	});
});

describe("idioma do link", () => {
	it("sai do endereço de retorno", () => {
		const link = (callback: string) =>
			`${ORIGIN}/api/auth/verify-email?token=t&callbackURL=${encodeURIComponent(callback)}`;
		expect(localeOfLink(link("/area"))).toBe("pt");
		expect(localeOfLink(link("/ja"))).toBe("ja");
		expect(localeOfLink(link("/ja/convite/abc"))).toBe("ja");
		// "/japao" não é o prefixo "/ja".
		expect(localeOfLink(link("/japao"))).toBe("pt");
		expect(localeOfLink(`${ORIGIN}/api/auth/verify-email?token=t`)).toBe("pt");
	});
});

describe("recuperação de senha", () => {
	it("troca a senha pelo link enviado e encerra as sessões antigas", async () => {
		const { email, headers } = await verifiedAccount();
		const before = messagesTo(email).length;

		await auth.api.requestPasswordReset({
			body: { email, redirectTo: "/redefinir-senha" },
		});
		expect(messagesTo(email)).toHaveLength(before + 1);
		expect(messagesTo(email).at(-1)?.subject).toBe(
			"Redefinição de senha | Grupo Kodon Amazon Taiko",
		);
		const link = lastLinkTo(email);
		expect(link.origin).toBe(ORIGIN);
		const token = link.pathname.split("/").at(-1) as string;

		const newPassword = testPassword();
		await auth.api.resetPassword({ body: { newPassword, token } });

		expect(await currentActor(auth, headers)).toBeNull();
		await expect(signIn(email)).rejects.toMatchObject({ statusCode: 401 });
		expect(
			await currentActor(auth, await signIn(email, newPassword)),
		).not.toBeNull();
	});

	it("o link de redefinição só funciona uma vez", async () => {
		const { email } = await verifiedAccount();
		await auth.api.requestPasswordReset({
			body: { email, redirectTo: "/redefinir-senha" },
		});
		const token = lastLinkTo(email).pathname.split("/").at(-1) as string;
		await auth.api.resetPassword({
			body: { newPassword: testPassword(), token },
		});
		await expect(
			auth.api.resetPassword({
				body: { newPassword: testPassword(), token },
			}),
		).rejects.toMatchObject({ statusCode: 400 });
	});

	it("pedir para um endereço desconhecido não envia nem revela nada", async () => {
		const before = outbox.length;
		const response = await auth.api.requestPasswordReset({
			body: { email: "ninguem@teste.local", redirectTo: "/redefinir-senha" },
		});
		expect(response.status).toBe(true);
		expect(outbox).toHaveLength(before);
	});
});

describe("login social", () => {
	it("está desligado: não há provedor configurado", async () => {
		await expect(
			auth.api.signInSocial({ body: { provider: "google" } }),
		).rejects.toMatchObject({ statusCode: 404 });
	});
});

describe("administração de usuários", () => {
	it("o admin muda um papel, que vale na requisição seguinte", async () => {
		const admin = await verifiedAccount("admin");
		const target = await verifiedAccount();

		await auth.api.setRole({
			body: { userId: target.id, role: "instrutor" },
			headers: admin.headers,
		});
		expect((await currentActor(auth, target.headers))?.role).toBe("instrutor");
	});

	it("aluno e instrutor são recusados em todo endpoint de administração", async () => {
		const target = await verifiedAccount();
		for (const role of ["aluno", "instrutor"] as const) {
			const { headers } = await verifiedAccount(role);
			const denied = { statusCode: 403 };
			await expect(
				auth.api.listUsers({ query: {}, headers }),
			).rejects.toMatchObject(denied);
			await expect(
				auth.api.setRole({
					body: { userId: target.id, role: "admin" },
					headers,
				}),
			).rejects.toMatchObject(denied);
			await expect(
				auth.api.banUser({ body: { userId: target.id }, headers }),
			).rejects.toMatchObject(denied);
			await expect(
				auth.api.listUserSessions({ body: { userId: target.id }, headers }),
			).rejects.toMatchObject(denied);
		}
		const [record] = await db.select().from(user).where(eq(user.id, target.id));
		expect(record).toMatchObject({ role: "aluno", banned: false });
	});

	it("ninguém chega à administração sem sessão", async () => {
		const target = await verifiedAccount();
		await expect(
			auth.api.setRole({
				body: { userId: target.id, role: "admin" },
				headers: new Headers(),
			}),
		).rejects.toMatchObject({ statusCode: 401 });
	});

	it("por HTTP a administração não existe, nem para o admin", async () => {
		const admin = await verifiedAccount("admin");
		const target = await verifiedAccount();
		const headers = new Headers(admin.headers);
		headers.set("content-type", "application/json");
		headers.set("origin", ORIGIN);

		const response = await auth.handler(
			new Request(`${ORIGIN}/api/auth/admin/set-role`, {
				method: "POST",
				headers,
				body: JSON.stringify({ userId: target.id, role: "admin" }),
			}),
		);
		expect(response.status).toBe(404);

		const list = await auth.handler(
			new Request(`${ORIGIN}/api/auth/admin/list-users`, { headers }),
		);
		expect(list.status).toBe(404);

		const [record] = await db.select().from(user).where(eq(user.id, target.id));
		expect(record.role).toBe("aluno");
	});

	it("nem o admin personifica, define senha, exclui conta ou lista pela biblioteca", async () => {
		const admin = await verifiedAccount("admin");
		const target = await verifiedAccount();
		const denied = { statusCode: 403 };

		await expect(
			auth.api.listUsers({ query: {}, headers: admin.headers }),
		).rejects.toMatchObject(denied);
		await expect(
			auth.api.listUserSessions({
				body: { userId: target.id },
				headers: admin.headers,
			}),
		).rejects.toMatchObject(denied);

		await expect(
			auth.api.impersonateUser({
				body: { userId: target.id },
				headers: admin.headers,
			}),
		).rejects.toMatchObject(denied);
		await expect(
			auth.api.setUserPassword({
				body: { userId: target.id, newPassword: testPassword() },
				headers: admin.headers,
			}),
		).rejects.toMatchObject(denied);
		await expect(
			auth.api.removeUser({
				body: { userId: target.id },
				headers: admin.headers,
			}),
		).rejects.toMatchObject(denied);
		await expect(signIn(target.email)).resolves.toBeDefined();
	});

	it("recusa papel fora do conjunto conhecido", async () => {
		const admin = await verifiedAccount("admin");
		const target = await verifiedAccount();
		await expect(
			auth.api.setRole({
				body: { userId: target.id, role: "superusuario" as never },
				headers: admin.headers,
			}),
		).rejects.toBeDefined();
		await expect(
			auth.api.setRole({
				body: { userId: target.id, role: ["admin", "aluno"] as never },
				headers: admin.headers,
			}),
		).rejects.toBeDefined();
		const [record] = await db.select().from(user).where(eq(user.id, target.id));
		expect(record.role).toBe("aluno");
	});

	it("bloquear um usuário encerra as sessões e recusa novas entradas", async () => {
		const admin = await verifiedAccount("admin");
		const target = await verifiedAccount();
		expect(await currentActor(auth, target.headers)).not.toBeNull();

		await auth.api.banUser({
			body: { userId: target.id, banReason: "teste" },
			headers: admin.headers,
		});
		expect(await currentActor(auth, target.headers)).toBeNull();
		await expect(signIn(target.email)).rejects.toMatchObject({
			statusCode: 403,
		});

		await auth.api.unbanUser({
			body: { userId: target.id },
			headers: admin.headers,
		});
		await expect(signIn(target.email)).resolves.toBeDefined();
	});
});

describe("chamada pela porta das requisições", () => {
	// Uma instância com o limite ligado, como em produção, sobre o mesmo banco.
	let limited: Auth;
	let lastOctet = 0;

	beforeAll(() => {
		limited = createAuth({
			db,
			email: {
				available: true,
				async send(message) {
					outbox.push(message);
				},
			},
			baseURL: ORIGIN,
			secret: "segredo-apenas-para-os-testes-0123456789",
		});
	});

	/** Cabeçalhos de um visitante com IP próprio: o limite é contado por IP. */
	function visitor(extra: Record<string, string> = {}): Headers {
		lastOctet += 1;
		return new Headers({
			"x-forwarded-for": `203.0.113.${lastOctet}`,
			...extra,
		});
	}

	function cookieHeader(cookies: Map<string, { value: string }>): string {
		return [...cookies]
			.map(([name, cookie]) => `${name}=${encodeURIComponent(cookie.value)}`)
			.join("; ");
	}

	it("entra e devolve o cookie de sessão para quem chamou gravar", async () => {
		const { id, email } = await verifiedAccount();
		const { result, cookies } = await callAuthEndpoint(
			limited,
			"/sign-in/email",
			{ email, password: PASSWORD },
			visitor(),
		);

		expect(result).toEqual({ ok: true });
		const actor = await currentActor(
			limited,
			new Headers({ cookie: cookieHeader(cookies) }),
		);
		expect(actor?.id).toBe(id);
	});

	it("devolve o código do erro em vez de lançar", async () => {
		const { email } = await verifiedAccount();
		const { result, cookies } = await callAuthEndpoint(
			limited,
			"/sign-in/email",
			{ email, password: testPassword() },
			visitor(),
		);

		expect(result).toEqual({
			ok: false,
			status: 401,
			code: "INVALID_EMAIL_OR_PASSWORD",
		});
		expect(cookies.size).toBe(0);
	});

	it("limita as tentativas de entrada por IP", async () => {
		const { email } = await verifiedAccount();
		const attacker = visitor();
		const attempt = (headers: Headers) =>
			callAuthEndpoint(
				limited,
				"/sign-in/email",
				{ email, password: testPassword() },
				headers,
			);

		const statuses: number[] = [];
		for (let index = 0; index < 5; index += 1) {
			const { result } = await attempt(attacker);
			statuses.push(result.ok ? 200 : result.status);
		}
		expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
		expect(statuses.slice(3)).toEqual([429, 429]);

		// Nem a senha certa passa enquanto o limite vale, e quem vem de outro
		// endereço não é afetado.
		const blocked = await callAuthEndpoint(
			limited,
			"/sign-in/email",
			{ email, password: PASSWORD },
			attacker,
		);
		expect(blocked.result).toMatchObject({ ok: false, status: 429 });
		expect((await attempt(visitor())).result).toMatchObject({ status: 401 });
	});

	it("limita os pedidos de redefinição, que disparam e-mail", async () => {
		const { email } = await verifiedAccount();
		const sender = visitor();
		const before = messagesTo(email).length;

		const statuses: number[] = [];
		for (let index = 0; index < 5; index += 1) {
			const { result } = await callAuthEndpoint(
				limited,
				"/request-password-reset",
				{ email, redirectTo: "/redefinir-senha" },
				sender,
			);
			statuses.push(result.ok ? 200 : result.status);
		}

		expect(statuses).toEqual([200, 200, 200, 429, 429]);
		expect(messagesTo(email)).toHaveLength(before + 3);
	});

	it("age pela sessão que veio no cookie", async () => {
		const { id, email } = await verifiedAccount();
		const signedIn = await callAuthEndpoint(
			limited,
			"/sign-in/email",
			{ email, password: PASSWORD },
			visitor(),
		);
		const cookie = cookieHeader(signedIn.cookies);

		const renamed = await callAuthEndpoint(
			limited,
			"/update-user",
			{ name: "Nome Novo" },
			visitor({ cookie }),
		);
		expect(renamed.result).toEqual({ ok: true });
		const [record] = await db.select().from(user).where(eq(user.id, id));
		expect(record.name).toBe("Nome Novo");

		const signedOut = await callAuthEndpoint(
			limited,
			"/sign-out",
			{},
			visitor({ cookie }),
		);
		expect(signedOut.result).toEqual({ ok: true });
		expect(await currentActor(limited, new Headers({ cookie }))).toBeNull();
	});

	it("recusa endereço de retorno fora do site", async () => {
		const email = newEmail();
		const { result } = await callAuthEndpoint(
			limited,
			"/sign-up/email",
			{
				name: "Esperta",
				email,
				password: PASSWORD,
				callbackURL: "https://exemplo.com/roubo",
			},
			visitor(),
		);

		expect(result).toMatchObject({ ok: false, status: 403 });
		expect(await db.select().from(user).where(eq(user.email, email))).toEqual(
			[],
		);
	});

	it("não aceita papel vindo do cadastro", async () => {
		const email = newEmail();
		await callAuthEndpoint(
			limited,
			"/sign-up/email",
			{ name: "Esperto", email, password: PASSWORD, role: "admin" },
			visitor(),
		);

		const records = await db.select().from(user).where(eq(user.email, email));
		expect(records.filter((record) => record.role !== "aluno")).toEqual([]);
	});
});
