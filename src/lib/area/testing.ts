import { randomUUID } from "node:crypto";
import type { Database } from "@/db";
import { user } from "@/db/schema";
import type { Actor } from "./authorization";
import type { Role } from "./roles";

/** Apoio de teste: cria um usuário já verificado, direto na tabela. */
export async function createTestUser(
	db: Database,
	role: Role,
	name: string = role,
): Promise<Actor & { name: string; email: string }> {
	const id = randomUUID();
	const email = `${id}@teste.local`;
	await db.insert(user).values({ id, name, email, emailVerified: true, role });
	return { id, role, name, email };
}
