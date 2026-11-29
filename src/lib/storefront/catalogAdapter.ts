/**
 * Formato do catálogo para a interface (o que os componentes consomem) e os
 * adaptadores que o produzem: a partir de um NSProduct da Nuvemshop (loja
 * real) ou de um produto do JSON provisório (modo MOCK). Funções puras, sem
 * E/S.
 *
 * O texto segue multilíngue até a interface, que escolhe o idioma com
 * `localize`: o site é pt/ja e uma loja Nuvemshop responde nos idiomas
 * habilitados no admin dela (pt, es, en).
 */
import type {
	LangText,
	NSImage,
	NSProduct,
	NSVariant,
} from "@/lib/nuvemshop/types";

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
	/** Identidade do valor dentro da opção, usada para casar variações. */
	key: string;
	label: LocalizedText;
}

/** Um atributo do produto (tamanho, cor...) e os valores que as variações assumem. */
export interface UIOption {
	name: LocalizedText;
	values: UIOptionValue[];
}

export interface UIVariant {
	/** Id da variação na Nuvemshop, como string; um id inventado no modo MOCK. */
	id: string;
	/** Um valor por opção do produto, na mesma ordem. */
	values: UIOptionValue[];
	sku: string | null;
	priceCents: number;
	/** Preço cheio, riscado, quando a variação está em promoção. */
	compareAtCents: number | null;
	/** null = ilimitado. */
	stock: number | null;
	/** Tem preço e estoque: pode ir para o carrinho. */
	available: boolean;
	/** Foto própria da variação, quando a loja associa uma. */
	image: string | null;
}

export interface UIProduct {
	id: string;
	handle: string;
	name: LocalizedText;
	/** Texto simples. */
	description: LocalizedText;
	categories: UICategory[];
	images: UIImage[];
	options: UIOption[];
	variants: UIVariant[];
	/** Menor preço entre as variações que podem ser compradas. */
	priceCents: number;
	compareAtCents: number | null;
	/** As variações têm preços diferentes: `priceCents` é um "a partir de". */
	priceVaries: boolean;
	/** Soma do estoque das variações; null quando alguma é ilimitada. */
	totalStock: number | null;
	available: boolean;
	/** Dado provisório (catálogo mock): a interface sinaliza. */
	provisional: boolean;
}

const DEFAULT_LOCALE = "pt";

/** Texto em `locale`, caindo para o idioma base dele, pt e depois qualquer um. */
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

/** Entidades nomeadas que o editor da Nuvemshop grava (pt-BR e tipográficas). */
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
	ndash: String.fromCodePoint(0x2013),
	mdash: String.fromCodePoint(0x2014),
	lsquo: String.fromCodePoint(0x2018),
	rsquo: String.fromCodePoint(0x2019),
	ldquo: String.fromCodePoint(0x201c),
	rdquo: String.fromCodePoint(0x201d),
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
 * HTML da API para texto: <style>, <script> e comentários caem com o conteúdo,
 * fim de bloco e <br> viram quebra de linha, as demais tags caem e as
 * entidades são decodificadas (o editor grava acentos como &atilde; etc.). O
 * resultado é renderizado como texto, nunca como marcação.
 */
export function htmlToText(html: string): string {
	const text = html
		.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
		.replace(/<!--[\s\S]*?-->/g, "")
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

/** Decimal em string da API ("89.90") para centavos. */
function toCents(value: string | null | undefined): number {
	const amount = Number(value);
	return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0;
}

/** Estoque de uma variação como a vitrine conta; null = ilimitado. */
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
	if (typeof alt === "string") {
		return alt ? { [DEFAULT_LOCALE]: alt } : fallback;
	}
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
// Catálogo mock (src/data/store-mock.json)
// ---------------------------------------------------------------------------

export interface MockVariant {
	/** Um valor por opção do produto, na mesma ordem. */
	values: string[];
	/** Omitido = ilimitado. */
	stock?: number | null;
	/** Substitui o preço do produto, em reais. */
	price?: number;
}

export interface MockProduct {
	handle: string;
	name: LocalizedText;
	description: LocalizedText;
	/** Id de uma entrada de `categories`. */
	category: string;
	/** Preço em reais. */
	price: number;
	/** Preço cheio em reais quando `price` é promocional. */
	compareAt?: number;
	image: string;
	/** Nomes das opções, ex.: [{ pt: "Tamanho" }]. Omitido = sem variações. */
	options?: LocalizedText[];
	/** Omitido = uma única variação, com estoque ilimitado. */
	variants?: MockVariant[];
}

export interface MockCatalog {
	/** Nomes, preços e fotos são provisórios: a interface avisa. */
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

/** Categorias presentes em uma lista de produtos, na ordem em que aparecem. */
export function catalogCategories(products: UIProduct[]): UICategory[] {
	const seen = new Map<string, UICategory>();
	for (const product of products) {
		for (const category of product.categories) {
			if (!seen.has(category.id)) seen.set(category.id, category);
		}
	}
	return [...seen.values()];
}
