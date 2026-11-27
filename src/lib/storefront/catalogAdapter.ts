/**
 * UI shape of the catalog (what the components consume) and the adapters that
 * produce it: from a Nuvemshop NSProduct (real store) or from a product of the
 * mock JSON (MOCK mode). Pure functions, no I/O.
 *
 * Text stays multilingual up to the UI, which picks the language with
 * `localize`: the site is pt/ja while a Nuvemshop store answers in the
 * languages enabled in its admin (pt, es, en).
 */
import type {
	LangText,
	NSImage,
	NSProduct,
	NSVariant,
} from "../nuvemshop/types";

export type LocalizedText = LangText;

export interface UICategory {
	id: string;
	name: LocalizedText;
}

export interface UIImage {
	src: string;
	alt: LocalizedText;
}

export interface UIOptionValue {
	/** Identity of the value inside its option, used to match variants. */
	key: string;
	label: LocalizedText;
}

/** A product attribute (size, colour...) and the values its variants take. */
export interface UIOption {
	name: LocalizedText;
	values: UIOptionValue[];
}

export interface UIVariant {
	/** Nuvemshop variant id as a string; a made-up id in MOCK mode. */
	id: string;
	/** One value per product option, in the same order. */
	values: UIOptionValue[];
	sku: string | null;
	priceCents: number;
	/** Regular price, crossed out, when the variant is on sale. */
	compareAtCents: number | null;
	/** null = unlimited. */
	stock: number | null;
	/** Has a price and stock: can go to the cart. */
	available: boolean;
	/** Image of this variant, when the store links one. */
	image: string | null;
}

export interface UIProduct {
	id: string;
	handle: string;
	name: LocalizedText;
	/** Plain text. */
	description: LocalizedText;
	categories: UICategory[];
	images: UIImage[];
	options: UIOption[];
	variants: UIVariant[];
	/** Lowest price among the variants that can be bought. */
	priceCents: number;
	compareAtCents: number | null;
	/** Variants have different prices: `priceCents` is a "from" price. */
	priceVaries: boolean;
	/** Sum of the variants' stock; null when any of them is unlimited. */
	totalStock: number | null;
	available: boolean;
	/** Placeholder data (mock catalog): the UI flags it. */
	provisional: boolean;
}

const DEFAULT_LOCALE = "pt";

/** Text in `locale`, falling back to its base language, pt, then anything. */
export function localize(
	text: LocalizedText | null | undefined,
	locale: string = DEFAULT_LOCALE,
): string {
	if (!text) return "";
	return (
		text[locale] ||
		text[locale.split("-")[0]] ||
		text[DEFAULT_LOCALE] ||
		Object.values(text).find(Boolean) ||
		""
	);
}

/** Named entities the Nuvemshop editor writes (pt-BR and typographic). */
const NAMED_ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	aacute: "á",
	acirc: "â",
	agrave: "à",
	atilde: "ã",
	auml: "ä",
	ccedil: "ç",
	eacute: "é",
	ecirc: "ê",
	egrave: "è",
	euml: "ë",
	iacute: "í",
	icirc: "î",
	igrave: "ì",
	iuml: "ï",
	ntilde: "ñ",
	oacute: "ó",
	ocirc: "ô",
	ograve: "ò",
	otilde: "õ",
	ouml: "ö",
	uacute: "ú",
	ucirc: "û",
	ugrave: "ù",
	uuml: "ü",
	yacute: "ý",
	Aacute: "Á",
	Acirc: "Â",
	Agrave: "À",
	Atilde: "Ã",
	Ccedil: "Ç",
	Eacute: "É",
	Ecirc: "Ê",
	Iacute: "Í",
	Ntilde: "Ñ",
	Oacute: "Ó",
	Ocirc: "Ô",
	Otilde: "Õ",
	Uacute: "Ú",
	sup1: "¹",
	sup2: "²",
	sup3: "³",
	times: "×",
	divide: "÷",
	deg: "°",
	ordf: "ª",
	ordm: "º",
	middot: "·",
	bull: "•",
	hellip: "…",
	ndash: "\u2013",
	mdash: "\u2014",
	lsquo: "\u2018",
	rsquo: "\u2019",
	ldquo: "\u201C",
	rdquo: "\u201D",
	laquo: "«",
	raquo: "»",
	frac12: "½",
	frac14: "¼",
	frac34: "¾",
	copy: "©",
	reg: "®",
	trade: "™",
	euro: "€",
};

function codePoint(value: number, original: string): string {
	return Number.isInteger(value) && value >= 0 && value <= 0x10ffff
		? String.fromCodePoint(value)
		: original;
}

function decodeEntities(text: string): string {
	return text
		.replace(/&#x([0-9a-f]+);/gi, (m, hex) =>
			codePoint(Number.parseInt(hex, 16), m),
		)
		.replace(/&#(\d+);/g, (m, dec) => codePoint(Number(dec), m))
		.replace(
			/&([a-zA-Z][a-zA-Z0-9]*);/g,
			(m, name) => NAMED_ENTITIES[name] ?? m,
		);
}

/**
 * HTML from the API to text: block ends and <br> become line breaks, tags are
 * dropped and entities decoded (the editor stores accents as &atilde; etc.).
 * The result is rendered as text, never as markup.
 */
export function htmlToText(html: string): string {
	const text = html
		.replace(/<(?:br|\/p|\/div|\/li|\/h[1-6])[^>]*>/gi, "\n")
		.replace(/<[^>]+>/g, "");
	return decodeEntities(text)
		.replace(/[ \t]+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function mapText(
	text: LocalizedText | null | undefined,
	fn: (value: string) => string,
): LocalizedText {
	const out: LocalizedText = {};
	for (const [language, value] of Object.entries(text ?? {})) {
		if (value) out[language] = fn(value);
	}
	return out;
}

/** Decimal string of the API ("89.90") to cents. */
function toCents(value: string | null | undefined): number {
	const amount = Number(value);
	return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0;
}

/** Stock of a variant as the storefront counts it; null = unlimited. */
export function variantStock(
	variant: Pick<NSVariant, "stock" | "stock_management">,
): number | null {
	if (variant.stock_management === false) return null;
	if (variant.stock === null || variant.stock === "") return null;
	const stock = Math.trunc(Number(variant.stock));
	return Number.isFinite(stock) && stock > 0 ? stock : 0;
}

function optionValue(label: LocalizedText | undefined): UIOptionValue {
	return { key: localize(label).trim(), label: label ?? {} };
}

function imageAlt(alt: NSImage["alt"], fallback: LocalizedText): LocalizedText {
	if (typeof alt === "string")
		return alt ? { [DEFAULT_LOCALE]: alt } : fallback;
	if (Array.isArray(alt)) {
		return alt[0] ? { [DEFAULT_LOCALE]: alt[0] } : fallback;
	}
	return alt && Object.values(alt).some(Boolean) ? alt : fallback;
}

function distinctValues(variants: UIVariant[], index: number): UIOptionValue[] {
	const seen = new Map<string, UIOptionValue>();
	for (const variant of variants) {
		const value = variant.values[index];
		if (value && !seen.has(value.key)) seen.set(value.key, value);
	}
	return [...seen.values()];
}

function summarize(variants: UIVariant[]) {
	const buyable = variants.filter((v) => v.available);
	const priced = (buyable.length > 0 ? buyable : variants).filter(
		(v) => v.priceCents > 0,
	);
	const cheapest = priced.reduce<UIVariant | null>(
		(min, v) => (min === null || v.priceCents < min.priceCents ? v : min),
		null,
	);
	return {
		priceCents: cheapest?.priceCents ?? 0,
		compareAtCents: cheapest?.compareAtCents ?? null,
		priceVaries: new Set(priced.map((v) => v.priceCents)).size > 1,
		totalStock: variants.some((v) => v.stock === null)
			? null
			: variants.reduce((sum, v) => sum + (v.stock ?? 0), 0),
		available: buyable.length > 0,
	};
}

function adaptVariant(
	variant: NSVariant,
	optionCount: number,
	imagesById: Map<number, string>,
): UIVariant {
	const regular = toCents(variant.price);
	const promotional = toCents(variant.promotional_price);
	const onSale = promotional > 0 && promotional < regular;
	const stock = variantStock(variant);
	return {
		id: String(variant.id),
		values: Array.from({ length: optionCount }, (_, i) =>
			optionValue(variant.values?.[i]),
		),
		sku: variant.sku || null,
		priceCents: onSale ? promotional : regular,
		compareAtCents: onSale ? regular : null,
		stock,
		available: regular > 0 && (stock === null || stock > 0),
		image:
			variant.image_id != null
				? (imagesById.get(variant.image_id) ?? null)
				: null,
	};
}

export function adaptProduct(product: NSProduct): UIProduct {
	const images = [...(product.images ?? [])].sort(
		(a, b) => a.position - b.position,
	);
	const imagesById = new Map(images.map((img) => [img.id, img.src]));
	const attributes = product.attributes ?? [];
	const variants = (product.variants ?? []).map((v) =>
		adaptVariant(v, attributes.length, imagesById),
	);

	return {
		id: String(product.id),
		handle: localize(product.handle) || String(product.id),
		name: product.name ?? {},
		description: mapText(product.description, htmlToText),
		categories: (product.categories ?? []).flatMap((c) =>
			typeof c === "object" && c !== null
				? [{ id: String(c.id), name: c.name ?? {} }]
				: [],
		),
		images: images.map((img) => ({
			src: img.src,
			alt: imageAlt(img.alt, product.name ?? {}),
		})),
		options: attributes.map((name, i) => ({
			name,
			values: distinctValues(variants, i),
		})),
		variants,
		...summarize(variants),
		provisional: false,
	};
}

// ---------------------------------------------------------------------------
// Mock catalog (src/data/store-mock.json)
// ---------------------------------------------------------------------------

export interface MockVariant {
	/** One value per product option, in the same order. */
	values: string[];
	/** Omitted = unlimited. */
	stock?: number | null;
	/** Overrides the product price, in BRL. */
	price?: number;
}

export interface MockProduct {
	handle: string;
	name: LocalizedText;
	description: LocalizedText;
	/** Id of an entry of `categories`. */
	category: string;
	/** Price in BRL. */
	price: number;
	/** Regular price in BRL when `price` is a sale price. */
	compareAt?: number;
	image: string;
	/** Option names, e.g. [{ pt: "Tamanho" }]. Omitted = no variations. */
	options?: LocalizedText[];
	/** Omitted = a single variant with unlimited stock. */
	variants?: MockVariant[];
}

export interface MockCatalog {
	/** Names, prices and photos are placeholders: the UI says so. */
	provisional: boolean;
	categories: UICategory[];
	products: MockProduct[];
}

function brlToCents(value: number | undefined): number {
	return typeof value === "number" && value > 0 ? Math.round(value * 100) : 0;
}

export function adaptMockProduct(
	product: MockProduct,
	catalog: Pick<MockCatalog, "categories" | "provisional">,
): UIProduct {
	const options = product.options ?? [];
	const compareAt = brlToCents(product.compareAt);
	const variants: UIVariant[] = (product.variants ?? [{ values: [] }]).map(
		(v) => {
			const priceCents = brlToCents(v.price ?? product.price);
			const stock = v.stock ?? null;
			return {
				id: [product.handle, ...v.values].join(":"),
				values: options.map((_, i) =>
					optionValue(v.values[i] ? { [DEFAULT_LOCALE]: v.values[i] } : {}),
				),
				sku: null,
				priceCents,
				compareAtCents: compareAt > priceCents ? compareAt : null,
				stock,
				available: priceCents > 0 && (stock === null || stock > 0),
				image: null,
			};
		},
	);
	const category = catalog.categories.find((c) => c.id === product.category);

	return {
		id: product.handle,
		handle: product.handle,
		name: product.name,
		description: product.description,
		categories: category ? [category] : [],
		images: [{ src: product.image, alt: product.name }],
		options: options.map((name, i) => ({
			name,
			values: distinctValues(variants, i),
		})),
		variants,
		...summarize(variants),
		provisional: catalog.provisional,
	};
}

export function adaptMockCatalog(catalog: MockCatalog): UIProduct[] {
	return catalog.products.map((p) => adaptMockProduct(p, catalog));
}

/** Categories present in a list of products, in order of first appearance. */
export function catalogCategories(products: UIProduct[]): UICategory[] {
	const seen = new Map<string, UICategory>();
	for (const product of products) {
		for (const category of product.categories) {
			if (!seen.has(category.id)) seen.set(category.id, category);
		}
	}
	return [...seen.values()];
}
