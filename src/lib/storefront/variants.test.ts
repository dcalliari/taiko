import { describe, expect, it } from "vitest";
import { adaptMockProduct, type MockVariant } from "./catalogAdapter";
import {
	chooseValue,
	defaultSelection,
	findVariant,
	isValueAvailable,
} from "./variants";

const CATALOG = { provisional: true, categories: [] };

function shirtWith(variants: MockVariant[]) {
	return adaptMockProduct(
		{
			handle: "camiseta",
			name: { pt: "Camiseta" },
			description: {},
			category: "clothing",
			price: 89.9,
			image: "https://img.example/camiseta.jpg",
			options: [{ pt: "Tamanho" }, { pt: "Cor" }],
			variants,
		},
		CATALOG,
	);
}

const shirt = shirtWith([
	{ values: ["P", "Preto"], stock: 0 },
	{ values: ["P", "Vermelho"], stock: 2 },
	{ values: ["M", "Preto"], stock: 5 },
	{ values: ["G", "Azul"], stock: 0 },
]);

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
	it("é true enquanto alguma variação com o valor pode ser comprada", () => {
		// P + Preto está esgotado, mas Preto ainda existe no M.
		expect(isValueAvailable(shirt, 1, "Preto")).toBe(true);
		expect(isValueAvailable(shirt, 0, "P")).toBe(true);
	});

	it("é false para um valor cujas variações estão todas esgotadas", () => {
		expect(isValueAvailable(shirt, 0, "G")).toBe(false);
		expect(isValueAvailable(shirt, 1, "Azul")).toBe(false);
	});

	it("é false para um valor que o produto não tem", () => {
		expect(isValueAvailable(shirt, 0, "GG")).toBe(false);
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
		const soldOut = shirtWith([
			{ values: ["P", "Preto"], stock: 0 },
			{ values: ["M", "Azul"], stock: 0 },
		]);
		expect(defaultSelection(soldOut)).toEqual(["P", "Preto"]);
	});
});

describe("chooseValue", () => {
	it("troca só a opção escolhida quando a combinação pode ser comprada", () => {
		const blue = shirtWith([
			{ values: ["P", "Preto"], stock: 1 },
			{ values: ["M", "Preto"], stock: 1 },
			{ values: ["M", "Azul"], stock: 1 },
		]);
		expect(chooseValue(blue, ["P", "Preto"], 0, "M")).toEqual(["M", "Preto"]);
	});

	it("ajusta as outras opções quando a combinação pedida está esgotada", () => {
		// De P + Vermelho, pedir Preto: P + Preto esgotou, sobra M + Preto.
		expect(chooseValue(shirt, ["P", "Vermelho"], 1, "Preto")).toEqual([
			"M",
			"Preto",
		]);
	});

	it("ajusta as outras opções quando a combinação pedida não existe", () => {
		// De P + Vermelho, pedir M: M + Vermelho não existe, sobra M + Preto.
		expect(chooseValue(shirt, ["P", "Vermelho"], 0, "M")).toEqual([
			"M",
			"Preto",
		]);
	});

	it("chega a qualquer variação disponível a partir de qualquer outra", () => {
		const buyable = shirt.variants.filter((v) => v.available);
		for (const from of buyable) {
			for (const to of buyable) {
				let selection = from.values.map((v) => v.key);
				for (const [i, value] of to.values.entries()) {
					selection = chooseValue(shirt, selection, i, value.key).map(
						(key) => key ?? "",
					);
				}
				expect(findVariant(shirt, selection)?.available, to.id).toBe(true);
			}
		}
	});

	it("preserva o máximo do que já estava escolhido", () => {
		const three = adaptMockProduct(
			{
				handle: "moletom",
				name: { pt: "Moletom" },
				description: {},
				category: "clothing",
				price: 189.9,
				image: "https://img.example/moletom.jpg",
				options: [{ pt: "Tamanho" }, { pt: "Cor" }, { pt: "Capuz" }],
				variants: [
					{ values: ["P", "Preto", "Sim"], stock: 1 },
					{ values: ["M", "Azul", "Não"], stock: 1 },
					{ values: ["M", "Preto", "Não"], stock: 1 },
					{ values: ["M", "Preto", "Sim"], stock: 1 },
				],
			},
			CATALOG,
		);
		expect(chooseValue(three, ["P", "Preto", "Sim"], 0, "M")).toEqual([
			"M",
			"Preto",
			"Sim",
		]);
	});

	it("marca o valor mesmo sem variação disponível, para a tela mostrar o esgotado", () => {
		expect(chooseValue(shirt, ["P", "Vermelho"], 0, "G")).toEqual([
			"G",
			"Vermelho",
		]);
	});
});
