/**
 * Rotas da loja, sem prefixo de idioma. Os produtos ficam sob /loja/produto
 * para o handle, que vem do cadastro na Nuvemshop, nunca colidir com uma
 * página da própria loja (checkout, pedido confirmado).
 */
export function productPath(handle: string): string {
	return `/loja/produto/${encodeURIComponent(handle)}`;
}
