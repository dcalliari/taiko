export const ROLES = ["aluno", "instrutor", "admin"] as const;

export type Role = (typeof ROLES)[number];

export const DEFAULT_ROLE: Role = "aluno";

export function isRole(value: unknown): value is Role {
	return typeof value === "string" && ROLES.includes(value as Role);
}

// A coluna de papel é texto livre para a biblioteca de autenticação. Tudo que
// fugir do conjunto conhecido (nulo, erro de digitação, lista separada por
// vírgula) vira o papel de menor privilégio em vez de ser aceito.
export function normalizeRole(value: unknown): Role {
	return isRole(value) ? value : DEFAULT_ROLE;
}
