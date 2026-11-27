/**
 * Nuvemshop API types (subset used by the storefront).
 * Multilingual fields are always an object keyed by the store languages.
 * Ref: https://tiendanube.github.io/api-documentation/resources/product
 */

export type LangText = Partial<Record<string, string>>;

export interface NSImage {
	id: number;
	src: string;
	position: number;
	/** The API has answered with a string, an array and a language object here. */
	alt?: string | string[] | LangText | null;
}

export interface NSVariant {
	id: number;
	product_id: number;
	image_id?: number | null;
	/** Decimal string. null means "contact the store": not purchasable. */
	price: string | null;
	promotional_price: string | null;
	/** false = the store does not track stock for this variant (unlimited). */
	stock_management?: boolean;
	/** null = unlimited. */
	stock: number | string | null;
	sku: string | null;
	/** One value per product attribute, in the same order. */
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
	/** Attribute names, e.g. [{ pt: "Tamanho" }]. At most 3. */
	attributes: LangText[];
	variants: NSVariant[];
	images: NSImage[];
	/** Full objects on read; the property table of the docs says ids. */
	categories: (NSProductCategory | number)[];
	published: boolean;
}

export interface NSWebhook {
	id: number;
	event: string;
	url: string;
}

/** Response of POST /draft_orders (subset). */
export interface NSDraftOrder {
	id: number;
	checkout_url?: string | null;
	abandoned_checkout_url?: string | null;
}

/** Filters of GET /products used by the storefront. */
export interface ProductQuery {
	page?: number;
	per_page?: number;
	published?: boolean;
}
