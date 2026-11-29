import { asc, ilike, or } from "drizzle-orm";
import type { Database } from "@/db";
import { user } from "@/db/schema";
import { type Actor, canManageUsers } from "./authorization";
import { ensure } from "./loaders";
import { normalizeRole, type Role } from "./roles";

const MAX_USERS = 200;

export type UserSummary = {
	id: string;
	name: string;
	email: string;
	role: Role;
	blocked: boolean;
	emailVerified: boolean;
};

// % e _ são curingas do LIKE: na busca valem como texto comum.
function containsPattern(text: string): string {
	return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** Usuários para a tela de administração, com busca por nome ou e-mail. */
export async function listUsers(
	db: Database,
	actor: Actor,
	search = "",
): Promise<UserSummary[]> {
	ensure(canManageUsers(actor));
	const term = search.trim();
	const rows = await db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
			banned: user.banned,
			emailVerified: user.emailVerified,
		})
		.from(user)
		.where(
			term
				? or(
						ilike(user.name, containsPattern(term)),
						ilike(user.email, containsPattern(term)),
					)
				: undefined,
		)
		.orderBy(asc(user.name), asc(user.email))
		.limit(MAX_USERS);
	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		email: row.email,
		role: normalizeRole(row.role),
		blocked: row.banned === true,
		emailVerified: row.emailVerified,
	}));
}
