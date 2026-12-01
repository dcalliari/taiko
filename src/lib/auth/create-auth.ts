import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { parseSetCookieHeader } from "better-auth/cookies";
import { createAccessControl } from "better-auth/plugins/access";
import { admin } from "better-auth/plugins/admin";
import { defaultStatements } from "better-auth/plugins/admin/access";
import type { Database } from "@/db";
import * as schema from "@/db/schema";
import { type Locale, routing } from "@/i18n/routing";
import type { Actor } from "@/lib/area/authorization";
import { DEFAULT_ROLE, normalizeRole, type Role } from "@/lib/area/roles";
import { passwordResetEmail, verificationEmail } from "@/lib/email/messages";
import type { EmailTransport } from "@/lib/email/transport";

/**
 * O que cada papel pode fazer pelos endpoints de administração da biblioteca.
 * Só o que a tela de usuários usa: mudar papel e bloquear. Nada de
 * personificação, de definir senha de terceiros ou de excluir contas. A
 * listagem de usuários e tudo sobre turmas e fichas ficam em src/lib/area.
 */
const accessControl = createAccessControl(defaultStatements);

const noPermissions = accessControl.newRole({ user: [], session: [] });

const permissionsByRole = {
	admin: accessControl.newRole({
		user: ["set-role", "ban"],
		session: [],
	}),
	instrutor: noPermissions,
	aluno: noPermissions,
} satisfies Record<Role, unknown>;

/**
 * A administração só acontece pelas ações do servidor, que aplicam também as
 * regras da área (ninguém muda o próprio acesso). Por HTTP esses endpoints
 * não existem.
 */
const ADMIN_HTTP_PATHS = [
	"/admin/set-role",
	"/admin/get-user",
	"/admin/create-user",
	"/admin/update-user",
	"/admin/list-users",
	"/admin/list-user-sessions",
	"/admin/unban-user",
	"/admin/ban-user",
	"/admin/impersonate-user",
	"/admin/stop-impersonating",
	"/admin/revoke-user-session",
	"/admin/revoke-user-sessions",
	"/admin/remove-user",
	"/admin/set-user-password",
	"/admin/has-permission",
];

/**
 * O idioma de um e-mail sai do próprio link: as ações montam o endereço de
 * retorno já no idioma da pessoa (/area ou /ja/area), e ele viaja no parâmetro
 * `callbackURL`. Assim o envio não depende de haver uma requisição à mão.
 */
export function localeOfLink(url: string): Locale {
	const callback = new URL(url).searchParams.get("callbackURL") ?? "";
	const firstSegment = callback.split("/")[1];
	return (
		routing.locales.find((locale) => locale === firstSegment) ??
		routing.defaultLocale
	);
}

export type AuthOptions = {
	db: Database;
	email: EmailTransport;
	/** Origem pública do site, base dos links enviados por e-mail. */
	baseURL: string;
	secret: string;
	/** Cola do framework, como o plugin de cookies do Next. */
	plugins?: BetterAuthPlugin[];
	/**
	 * Desligado apenas nos testes automatizados. No resto o limite fica ligado
	 * e guardado no banco.
	 */
	rateLimit?: boolean;
};

export function createAuth({
	db,
	email,
	baseURL,
	secret,
	plugins = [],
	rateLimit = true,
}: AuthOptions) {
	return betterAuth({
		baseURL,
		secret,
		database: drizzleAdapter(db, { provider: "pg", schema }),
		emailAndPassword: {
			enabled: true,
			requireEmailVerification: true,
			revokeSessionsOnPasswordReset: true,
			async sendResetPassword({ user, url }) {
				await email.send({
					to: user.email,
					...passwordResetEmail(localeOfLink(url), { name: user.name, url }),
				});
			},
			// Cadastrar um endereço que já tem conta responde igual a um cadastro
			// novo, para o formulário não revelar quem está registrado. O usuário
			// falso precisa dos campos do plugin admin.
			customSyntheticUser: ({ coreFields, additionalFields, id }) => ({
				...coreFields,
				role: DEFAULT_ROLE,
				banned: false,
				banReason: null,
				banExpires: null,
				...additionalFields,
				id,
			}),
		},
		emailVerification: {
			sendOnSignUp: true,
			// Quem perdeu a primeira mensagem recebe outra ao tentar entrar.
			sendOnSignIn: true,
			autoSignInAfterVerification: true,
			async sendVerificationEmail({ user, url }) {
				await email.send({
					to: user.email,
					...verificationEmail(localeOfLink(url), { name: user.name, url }),
				});
			},
		},
		// Nenhum provedor social: a entrada é só por e-mail e senha.
		rateLimit: {
			enabled: rateLimit,
			storage: "database",
		},
		disabledPaths: ADMIN_HTTP_PATHS,
		// A biblioteca desliga sozinha a checagem de origem e dos endereços de
		// retorno quando roda sob teste. Explícita, o que os testes exercitam é o
		// comportamento de produção.
		advanced: { disableOriginCheck: false },
		plugins: [
			admin({
				ac: accessControl,
				roles: permissionsByRole,
				defaultRole: DEFAULT_ROLE,
				adminRoles: ["admin" satisfies Role],
			}),
			...plugins,
		],
	});
}

export type Auth = ReturnType<typeof createAuth>;

/** Onde a rota src/app/api/auth/[...all] atende: o padrão da biblioteca. */
const AUTH_BASE_PATH = "/api/auth";

/** Endpoints da biblioteca que as ações do servidor usam. */
export type AuthEndpoint =
	| "/sign-in/email"
	| "/sign-up/email"
	| "/sign-out"
	| "/request-password-reset"
	| "/reset-password"
	| "/change-password"
	| "/update-user";

export type AuthCallResult =
	| { ok: true }
	| { ok: false; status: number; code: string | null };

// Descrevem o corpo e o salto da requisição original, não os desta chamada.
const REPLACED_HEADERS = [
	"content-length",
	"content-type",
	"content-encoding",
	"transfer-encoding",
	"host",
];

/**
 * Chama um endpoint da autenticação pela mesma porta das requisições HTTP.
 *
 * `auth.api.*` vai direto à função e pula tudo o que só o roteador aplica: o
 * limite de tentativas, sobretudo, e a validação dos endereços de retorno.
 * Entrar, cadastrar e pedir redefinição de senha a partir de uma ação do
 * servidor precisam dessas proteções tanto quanto por HTTP, então as ações
 * passam por aqui em vez de usar `auth.api`.
 *
 * `incoming` são os cabeçalhos da requisição de quem age: levam o cookie de
 * sessão e o IP que alimenta o limite. A origem é a do próprio site porque o
 * Next só executa uma ação do servidor depois de conferir que ela veio dele.
 *
 * Devolve também os cookies que a biblioteca emitiu, para quem chama gravar.
 */
export async function callAuthEndpoint(
	auth: Auth,
	path: AuthEndpoint,
	body: Record<string, unknown>,
	incoming: Headers,
): Promise<{
	result: AuthCallResult;
	cookies: ReturnType<typeof parseSetCookieHeader>;
}> {
	const origin = new URL(auth.options.baseURL).origin;
	const headers = new Headers(incoming);
	for (const name of REPLACED_HEADERS) headers.delete(name);
	headers.set("content-type", "application/json");
	headers.set("origin", origin);

	const response = await auth.handler(
		new Request(`${origin}${AUTH_BASE_PATH}${path}`, {
			method: "POST",
			headers,
			body: JSON.stringify(body),
		}),
	);
	const cookies = parseSetCookieHeader(
		response.headers.get("set-cookie") ?? "",
	);
	if (response.ok) return { result: { ok: true }, cookies };

	const payload: unknown = await response.json().catch(() => null);
	const code =
		typeof payload === "object" && payload !== null && "code" in payload
			? payload.code
			: null;
	return {
		result: {
			ok: false,
			status: response.status,
			code: typeof code === "string" ? code : null,
		},
		cookies,
	};
}

export type SignedInActor = Actor & { name: string; email: string };

/**
 * Quem age em uma requisição, ou null quando não há sessão. Lê a sessão do
 * banco a cada chamada: mudança de papel ou bloqueio vale já na requisição
 * seguinte.
 */
export async function currentActor(
	auth: Auth,
	headers: Headers,
): Promise<SignedInActor | null> {
	const session = await auth.api.getSession({ headers });
	if (!session || session.user.banned) return null;
	return {
		id: session.user.id,
		role: normalizeRole(session.user.role),
		name: session.user.name,
		email: session.user.email,
	};
}
