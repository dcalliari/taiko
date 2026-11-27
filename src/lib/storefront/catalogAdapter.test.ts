import { describe, expect, it } from "vitest";
import type { NSProduct, NSVariant } from "../nuvemshop/types";
import {
	adaptMockCatalog,
	adaptProduct,
	catalogCategories,
	htmlToText,
	localize,
	type MockCatalog,
	variantStock,
} from "./catalogAdapter";

function nsVariant(overrides: Partial<NSVariant> = {}): NSVariant {
	return {
		id: 501,
		product_id: 10,
		image_id: null,
		price: "89.90",
		promotional_price: null,
		stock_management: true,
		stock: 5,
		sku: "CAM-01",
		values: [],
		...overrides,
	};
}

function nsProduct(overrides: Partial<NSProduct> = {}): NSProduct {
	return {
		id: 10,
		name: { pt: "Camiseta Kodon" },
		description: { pt: "<p>Camiseta 100% algod&atilde;o.</p>" },
		handle: { pt: "camiseta-kodon" },
		attributes: [],
		variants: [nsVariant()],
		images: [{ id: 1, src: "https://cdn.example/camiseta.jpg", position: 1 }],
		categories: [{ id: 3, name: { pt: "Vestuário" } }],
		published: true,
		...overrides,
	};
}

describe("localize", () => {
	it("picks the language, then its base, then pt, then anything", () => {
		const text = { pt: "Tamanho", ja: "サイズ" };
		expect(localize(text, "ja")).toBe("サイズ");
		expect(localize(text, "pt-BR")).toBe("Tamanho");
		expect(localize(text, "en")).toBe("Tamanho");
		expect(localize({ es: "Talle" }, "ja")).toBe("Talle");
		expect(localize({}, "ja")).toBe("");
		expect(localize(undefined)).toBe("");
	});
});

describe("htmlToText", () => {
	it("turns blocks into lines, drops tags and decodes entities", () => {
		expect(
			htmlToText(
				"<p>Feita &agrave; m&atilde;o &amp; com <b>carinho</b>.</p><ul><li>50&#215;70cm</li><li>papel &#x2764;</li></ul>",
			),
		).toBe("Feita à mão & com carinho.\n50×70cm\npapel ❤");
	});

	it("leaves no markup behind, even from hostile input", () => {
		const text = htmlToText(
			'<img src=x onerror="alert(1)"><script>x()</script>ok',
		);
		expect(text).not.toMatch(/[<>]/);
	});

	it("decodes the typographic entities of the editor", () => {
		expect(htmlToText("Kodon &mdash; &ldquo;taiko&rdquo;&hellip;")).toBe(
			"Kodon \u2014 \u201Ctaiko\u201D\u2026",
		);
	});

	it("keeps an unknown or invalid entity as written", () => {
		expect(htmlToText("&foo; &#99999999999;")).toBe("&foo; &#99999999999;");
	});
});

describe("variantStock", () => {
	it("counts unmanaged, null and empty stock as unlimited", () => {
		expect(variantStock({ stock: 3, stock_management: false })).toBeNull();
		expect(variantStock({ stock: null })).toBeNull();
		expect(variantStock({ stock: "" })).toBeNull();
	});

	it("reads the number, never below zero", () => {
		expect(variantStock({ stock: 7, stock_management: true })).toBe(7);
		expect(variantStock({ stock: "4" })).toBe(4);
		expect(variantStock({ stock: 0 })).toBe(0);
		expect(variantStock({ stock: -2 })).toBe(0);
	});
});

describe("adaptProduct (real store)", () => {
	it("adapts a product without variations into a single variant", () => {
		const p = adaptProduct(nsProduct());

		expect(p).toMatchObject({
			id: "10",
			handle: "camiseta-kodon",
			name: { pt: "Camiseta Kodon" },
			description: { pt: "Camiseta 100% algodão." },
			categories: [{ id: "3", name: { pt: "Vestuário" } }],
			options: [],
			priceCents: 8990,
			compareAtCents: null,
			priceVaries: false,
			totalStock: 5,
			available: true,
			provisional: false,
		});
		expect(p.variants).toEqual([
			{
				id: "501",
				values: [],
				sku: "CAM-01",
				priceCents: 8990,
				compareAtCents: null,
				stock: 5,
				available: true,
				image: null,
			},
		]);
	});

	it("builds the options from the attributes, with distinct values in order", () => {
		const p = adaptProduct(
			nsProduct({
				attributes: [{ pt: "Tamanho" }, { pt: "Cor" }],
				variants: [
					nsVariant({ id: 1, values: [{ pt: "P" }, { pt: "Preto" }] }),
					nsVariant({ id: 2, values: [{ pt: "P" }, { pt: "Vermelho" }] }),
					nsVariant({ id: 3, values: [{ pt: "M" }, { pt: "Preto" }] }),
				],
			}),
		);

		expect(
			p.options.map((o) => [o.name.pt, o.values.map((v) => v.key)]),
		).toEqual([
			["Tamanho", ["P", "M"]],
			["Cor", ["Preto", "Vermelho"]],
		]);
		expect(p.variants[1].values).toEqual([
			{ key: "P", label: { pt: "P" } },
			{ key: "Vermelho", label: { pt: "Vermelho" } },
		]);
	});

	it("sums the stock of the variants and stays available while one has stock", () => {
		const p = adaptProduct(
			nsProduct({
				attributes: [{ pt: "Tamanho" }],
				variants: [
					nsVariant({ id: 1, stock: 0, values: [{ pt: "P" }] }),
					nsVariant({ id: 2, stock: 12, values: [{ pt: "M" }] }),
				],
			}),
		);

		expect(p.variants.map((v) => v.available)).toEqual([false, true]);
		expect(p.totalStock).toBe(12);
		expect(p.available).toBe(true);
	});

	it("is unavailable when every variant is sold out", () => {
		const p = adaptProduct(nsProduct({ variants: [nsVariant({ stock: 0 })] }));
		expect(p.available).toBe(false);
		expect(p.totalStock).toBe(0);
		expect(p.priceCents).toBe(8990);
	});

	it("reports unlimited stock as null", () => {
		const p = adaptProduct(
			nsProduct({
				variants: [nsVariant({ stock: null, stock_management: false })],
			}),
		);
		expect(p.totalStock).toBeNull();
		expect(p.variants[0].stock).toBeNull();
		expect(p.available).toBe(true);
	});

	it("shows the promotional price and keeps the regular one for comparison", () => {
		const p = adaptProduct(
			nsProduct({
				variants: [nsVariant({ price: "100.00", promotional_price: "79.90" })],
			}),
		);
		expect(p.priceCents).toBe(7990);
		expect(p.compareAtCents).toBe(10000);
	});

	it("ignores a promotional price that is not lower than the regular one", () => {
		const p = adaptProduct(
			nsProduct({
				variants: [nsVariant({ price: "50.00", promotional_price: "50.00" })],
			}),
		);
		expect(p.priceCents).toBe(5000);
		expect(p.compareAtCents).toBeNull();
	});

	it("uses the lowest price that can be bought as the 'from' price", () => {
		const p = adaptProduct(
			nsProduct({
				attributes: [{ pt: "Tamanho" }],
				variants: [
					nsVariant({ id: 1, price: "40.00", stock: 0, values: [{ pt: "P" }] }),
					nsVariant({ id: 2, price: "60.00", values: [{ pt: "M" }] }),
					nsVariant({ id: 3, price: "70.00", values: [{ pt: "G" }] }),
				],
			}),
		);
		expect(p.priceCents).toBe(6000);
		expect(p.priceVaries).toBe(true);
	});

	it("cannot sell a variant without price", () => {
		const p = adaptProduct(
			nsProduct({ variants: [nsVariant({ price: null })] }),
		);
		expect(p.variants[0].available).toBe(false);
		expect(p.available).toBe(false);
		expect(p.priceCents).toBe(0);
	});

	it("keeps exact cents for prices that are inexact as floats", () => {
		const p = adaptProduct(
			nsProduct({ variants: [nsVariant({ price: "1.15" })] }),
		);
		expect(p.priceCents).toBe(115);
	});

	it("orders the images and links each variant to its own", () => {
		const p = adaptProduct(
			nsProduct({
				images: [
					{ id: 2, src: "https://cdn.example/b.jpg", position: 2, alt: [] },
					{
						id: 1,
						src: "https://cdn.example/a.jpg",
						position: 1,
						alt: "Frente",
					},
				],
				variants: [nsVariant({ image_id: 2 })],
			}),
		);
		expect(p.images).toEqual([
			{ src: "https://cdn.example/a.jpg", alt: { pt: "Frente" } },
			{ src: "https://cdn.example/b.jpg", alt: { pt: "Camiseta Kodon" } },
		]);
		expect(p.variants[0].image).toBe("https://cdn.example/b.jpg");
	});

	it("falls back to the id when the product has no handle", () => {
		expect(adaptProduct(nsProduct({ handle: {} })).handle).toBe("10");
	});

	it("ignores categories that came as bare ids", () => {
		expect(adaptProduct(nsProduct({ categories: [3, 4] })).categories).toEqual(
			[],
		);
	});

	it("survives a product without variants or images", () => {
		const p = adaptProduct(nsProduct({ variants: [], images: [] }));
		expect(p).toMatchObject({
			variants: [],
			images: [],
			available: false,
			priceCents: 0,
			totalStock: 0,
		});
	});
});

describe("mock catalog", () => {
	const catalog: MockCatalog = {
		provisional: true,
		categories: [{ id: "clothing", name: { pt: "Vestuário", ja: "衣類" } }],
		products: [
			{
				handle: "moletom",
				name: { pt: "Moletom", ja: "パーカー" },
				description: { pt: "Com capuz." },
				category: "clothing",
				price: 189.9,
				image: "https://img.example/moletom.jpg",
				options: [{ pt: "Tamanho", ja: "サイズ" }],
				variants: [
					{ values: ["P"], stock: 3 },
					{ values: ["GG"], stock: 0 },
				],
			},
			{
				handle: "cd",
				name: { pt: "CD" },
				description: { pt: "Álbum." },
				category: "music",
				price: 49.9,
				image: "https://img.example/cd.jpg",
			},
		],
	};
	const [hoodie, cd] = adaptMockCatalog(catalog);

	it("flags the products as provisional", () => {
		expect(hoodie.provisional).toBe(true);
		expect(cd.provisional).toBe(true);
	});

	it("gives each variant an id that cannot be mistaken for a Nuvemshop one", () => {
		expect(hoodie.variants.map((v) => v.id)).toEqual([
			"moletom:P",
			"moletom:GG",
		]);
		expect(cd.variants.map((v) => v.id)).toEqual(["cd"]);
	});

	it("carries variations and stock above 1", () => {
		expect(hoodie.options).toEqual([
			{
				name: { pt: "Tamanho", ja: "サイズ" },
				values: [
					{ key: "P", label: { pt: "P" } },
					{ key: "GG", label: { pt: "GG" } },
				],
			},
		]);
		expect(hoodie.variants.map((v) => [v.stock, v.available])).toEqual([
			[3, true],
			[0, false],
		]);
		expect(hoodie.priceCents).toBe(18990);
		expect(hoodie.totalStock).toBe(3);
	});

	it("treats a product without variants as one unlimited variant", () => {
		expect(cd.variants).toHaveLength(1);
		expect(cd.variants[0]).toMatchObject({ stock: null, available: true });
		expect(cd.totalStock).toBeNull();
	});

	it("resolves the category and drops an unknown one", () => {
		expect(hoodie.categories).toEqual([
			{ id: "clothing", name: { pt: "Vestuário", ja: "衣類" } },
		]);
		expect(cd.categories).toEqual([]);
	});

	it("lists the categories in use, once each", () => {
		expect(catalogCategories([hoodie, cd, hoodie]).map((c) => c.id)).toEqual([
			"clothing",
		]);
	});
});
