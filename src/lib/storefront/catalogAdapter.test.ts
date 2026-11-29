import { describe, expect, it } from "vitest";
import type { NSProduct, NSVariant } from "@/lib/nuvemshop/types";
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
	it("escolhe o idioma, depois o idioma base, depois pt, depois qualquer um", () => {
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
	it("transforma blocos em linhas, tira as tags e decodifica as entidades", () => {
		expect(
			htmlToText(
				"<p>Feita &agrave; m&atilde;o &amp; com <b>carinho</b>.</p><ul><li>50&#215;70cm</li><li>papel &#x2764;</li></ul>",
			),
		).toBe("Feita à mão & com carinho.\n50×70cm\npapel ❤");
	});

	it("não deixa marcação para trás, nem com entrada hostil", () => {
		const text = htmlToText(
			'<img src=x onerror="alert(1)"><script>x()</script>ok',
		);
		expect(text).not.toMatch(/[<>]/);
	});

	it("descarta o conteúdo de style, script e comentários", () => {
		expect(
			htmlToText(
				'<style type="text/css">p{margin:0}</style><!--[if gte mso 9]><xml>Normal</xml><![endif]--><p>Camiseta</p><SCRIPT>x()</SCRIPT >',
			),
		).toBe("Camiseta");
	});

	it("decodifica as entidades tipográficas do editor", () => {
		expect(htmlToText("Kodon &mdash; &ldquo;taiko&rdquo;&hellip;")).toBe(
			"Kodon \u2014 \u201Ctaiko\u201D\u2026",
		);
	});

	it("mantém como veio uma entidade desconhecida ou inválida", () => {
		expect(htmlToText("&foo; &#99999999999;")).toBe("&foo; &#99999999999;");
	});
});

describe("variantStock", () => {
	it("conta estoque sem controle, null e vazio como ilimitado", () => {
		expect(variantStock({ stock: 3, stock_management: false })).toBeNull();
		expect(variantStock({ stock: null })).toBeNull();
		expect(variantStock({ stock: "" })).toBeNull();
	});

	it("lê o número, nunca abaixo de zero", () => {
		expect(variantStock({ stock: 7, stock_management: true })).toBe(7);
		expect(variantStock({ stock: "4" })).toBe(4);
		expect(variantStock({ stock: 0 })).toBe(0);
		expect(variantStock({ stock: -2 })).toBe(0);
	});
});

describe("adaptProduct (loja real)", () => {
	it("adapta um produto sem variações em uma única variação", () => {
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

	it("monta as opções a partir dos atributos, com valores distintos e em ordem", () => {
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

	it("soma o estoque das variações e segue disponível enquanto uma tiver estoque", () => {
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

	it("fica indisponível quando todas as variações esgotam", () => {
		const p = adaptProduct(nsProduct({ variants: [nsVariant({ stock: 0 })] }));
		expect(p.available).toBe(false);
		expect(p.totalStock).toBe(0);
		expect(p.priceCents).toBe(8990);
	});

	it("informa estoque ilimitado como null", () => {
		const p = adaptProduct(
			nsProduct({
				variants: [nsVariant({ stock: null, stock_management: false })],
			}),
		);
		expect(p.totalStock).toBeNull();
		expect(p.variants[0].stock).toBeNull();
		expect(p.available).toBe(true);
	});

	it("mostra o preço promocional e guarda o cheio para comparação", () => {
		const p = adaptProduct(
			nsProduct({
				variants: [nsVariant({ price: "100.00", promotional_price: "79.90" })],
			}),
		);
		expect(p.priceCents).toBe(7990);
		expect(p.compareAtCents).toBe(10000);
	});

	it("ignora um preço promocional que não é menor que o cheio", () => {
		const p = adaptProduct(
			nsProduct({
				variants: [nsVariant({ price: "50.00", promotional_price: "50.00" })],
			}),
		);
		expect(p.priceCents).toBe(5000);
		expect(p.compareAtCents).toBeNull();
	});

	it("usa o menor preço que pode ser comprado como 'a partir de'", () => {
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

	it("não vende uma variação sem preço", () => {
		const p = adaptProduct(
			nsProduct({ variants: [nsVariant({ price: null })] }),
		);
		expect(p.variants[0].available).toBe(false);
		expect(p.available).toBe(false);
		expect(p.priceCents).toBe(0);
	});

	it("mantém os centavos exatos de preços que são inexatos em ponto flutuante", () => {
		const p = adaptProduct(
			nsProduct({ variants: [nsVariant({ price: "1.15" })] }),
		);
		expect(p.priceCents).toBe(115);
	});

	it("ordena as fotos e liga cada variação à sua", () => {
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

	it("usa o id quando o produto não tem handle", () => {
		expect(adaptProduct(nsProduct({ handle: {} })).handle).toBe("10");
	});

	it("ignora categorias que vieram só como id", () => {
		expect(adaptProduct(nsProduct({ categories: [3, 4] })).categories).toEqual(
			[],
		);
	});

	it("aguenta um produto sem variações e sem fotos", () => {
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

describe("catálogo mock", () => {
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

	it("marca os produtos como provisórios", () => {
		expect(hoodie.provisional).toBe(true);
		expect(cd.provisional).toBe(true);
	});

	it("dá a cada variação um id que não se confunde com um da Nuvemshop", () => {
		expect(hoodie.variants.map((v) => v.id)).toEqual([
			"moletom:P",
			"moletom:GG",
		]);
		expect(cd.variants.map((v) => v.id)).toEqual(["cd"]);
	});

	it("leva variações e estoque acima de 1", () => {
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

	it("trata um produto sem variações como uma variação ilimitada", () => {
		expect(cd.variants).toHaveLength(1);
		expect(cd.variants[0]).toMatchObject({ stock: null, available: true });
		expect(cd.totalStock).toBeNull();
	});

	it("resolve a categoria e descarta uma desconhecida", () => {
		expect(hoodie.categories).toEqual([
			{ id: "clothing", name: { pt: "Vestuário", ja: "衣類" } },
		]);
		expect(cd.categories).toEqual([]);
	});

	it("lista as categorias em uso, uma vez cada", () => {
		expect(catalogCategories([hoodie, cd, hoodie]).map((c) => c.id)).toEqual([
			"clothing",
		]);
	});
});
