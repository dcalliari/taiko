import { randomBytes } from "node:crypto";

/**
 * Senha das contas criadas nos testes (unidade e e2e). Gerada a cada execução:
 * o repositório não guarda nenhuma senha fixa, nem de teste.
 */
export function testPassword(length = 24): string {
	return randomBytes(length).toString("base64url").slice(0, length);
}
