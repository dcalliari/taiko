import { describe, expect, it } from "vitest";
import { adaptMockProduct } from "./catalogAdapter";
import { defaultSelection, findVariant, isValueAvailable } from "./variants";

const CATALOG = { provisional: true, categories: [] };

const shirt = adaptMockProduct(
	{
		handle: "camiseta",
		name: { pt: "Camiseta" },
		description: {},
		category: "clothing",
		price: 89.9,
		image: "https://img.example/camiseta.jpg",
		options: [{ pt: "Tamanho" }, { pt: "Cor" }],
		variants: [
			{ values: ["P", "Preto"], stock: 0 },
			{ values: ["P", "Vermelho"], stock: 2 },
			{ values: ["M", "Preto"], stock: 5 },
		],
	},
	CATALOG,
);

const poster = adaptMockProduct(
	{
		handle: "poster",
		name: { pt: "Pôster" },
		description: {},
		category: "accessories",
		price: 39.9,
		image: "https://img.example/poster.jpg",
	},
	CATALOG,
);

describe("findVariant", () => {
	it("resolve uma seleção completa para a variação dela", () => {
		expect(findVariant(shirt, ["P", "Vermelho"])?.id).toBe(
			"camiseta:P:Vermelho",
		);
	});

	it("é null enquanto falta escolher uma opção", () => {
		expect(findVariant(shirt, ["P", null])).toBeNull();
		expect(findVariant(shirt, ["P"])).toBeNull();
	});

	it("é null para uma combinação que o produto não tem", () => {
		expect(findVariant(shirt, ["M", "Vermelho"])).toBeNull();
	});

	it("resolve a única variação de um produto sem opções", () => {
		expect(findVariant(poster, [])?.id).toBe("poster");
	});
});

describe("isValueAvailable", () => {
	it("é false para um valor cujas variações estão todas esgotadas ou não existem", () => {
		expect(isValueAvailable(shirt, ["P", null], 1, "Preto")).toBe(false);
		expect(isValueAvailable(shirt, ["M", null], 1, "Vermelho")).toBe(false);
	});

	it("é true quando o valor ainda leva a uma variação com estoque", () => {
		expect(isValueAvailable(shirt, ["P", null], 1, "Vermelho")).toBe(true);
		expect(isValueAvailable(shirt, [null, null], 1, "Preto")).toBe(true);
	});

	it("avalia um valor contra as outras opções, não contra a que está sendo trocada", () => {
		// P + Preto está esgotado, mas trocar o tamanho para M torna a compra possível.
		expect(isValueAvailable(shirt, ["P", "Preto"], 0, "M")).toBe(true);
	});
});

describe("defaultSelection", () => {
	it("começa na primeira variação que pode ser comprada", () => {
		expect(defaultSelection(shirt)).toEqual(["P", "Vermelho"]);
	});

	it("é vazia para um produto sem opções", () => {
		expect(defaultSelection(poster)).toEqual([]);
	});

	it("começa na primeira variação quando tudo está esgotado", () => {
		const soldOut = adaptMockProduct(
			{
				handle: "bone",
				name: { pt: "Boné" },
				description: {},
				category: "clothing",
				price: 59.9,
				image: "https://img.example/bone.jpg",
				options: [{ pt: "Cor" }],
				variants: [
					{ values: ["Preto"], stock: 0 },
					{ values: ["Azul"], stock: 0 },
				],
			},
			CATALOG,
		);
		expect(defaultSelection(soldOut)).toEqual(["Preto"]);
	});
});
