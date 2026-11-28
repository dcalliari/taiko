/**
 * Tipos da API Nuvemshop (o subconjunto que a loja usa).
 * Campos multilíngues vêm sempre como objeto, com uma chave por idioma da loja.
 * Ref.: https://tiendanube.github.io/api-documentation/resources/product
 */

export type LangText = Partial<Record<string, string>>;

export interface NSImage {
	id: number;
	src: string;
	position: number;
	/** A API já respondeu aqui com string, com array e com objeto de idiomas. */
	alt?: string | string[] | LangText | null;
}

export interface NSVariant {
	id: number;
	product_id: number;
	image_id?: number | null;
	/** Decimal em string. null é "consulte a loja": não dá para comprar. */
	price: string | null;
	promotional_price: string | null;
	/** false = a loja não controla o estoque desta variação (ilimitado). */
	stock_management?: boolean;
	/** null = ilimitado. */
	stock: number | string | null;
	sku: string | null;
	/** Um valor por atributo do produto, na mesma ordem. */
	values: LangText[];
}

export interface NSProductCategory {
	id: number;
	name: LangText;
}

export interface NSProduct {
	id: number;
	name: LangText;
	/** HTML. */
	description: LangText;
	handle: LangText;
	/** Nomes dos atributos, ex.: [{ pt: "Tamanho" }]. No máximo 3. */
	attributes: LangText[];
	variants: NSVariant[];
	images: NSImage[];
	/** Objetos completos na leitura; a tabela da documentação fala em ids. */
	categories: (NSProductCategory | number)[];
	published: boolean;
}

export interface NSWebhook {
	id: number;
	event: string;
	url: string;
}

/** Resposta de POST /draft_orders (subconjunto). */
export interface NSDraftOrder {
	id: number;
	checkout_url?: string | null;
	abandoned_checkout_url?: string | null;
}

/** Filtros de GET /products usados pela loja. */
export interface ProductQuery {
	page?: number;
	per_page?: number;
	published?: boolean;
}
