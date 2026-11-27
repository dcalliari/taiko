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
	it("resolves a complete selection to its variant", () => {
		expect(findVariant(shirt, ["P", "Vermelho"])?.id).toBe(
			"camiseta:P:Vermelho",
		);
	});

	it("is null while an option is still to choose", () => {
		expect(findVariant(shirt, ["P", null])).toBeNull();
		expect(findVariant(shirt, ["P"])).toBeNull();
	});

	it("is null for a combination the product does not have", () => {
		expect(findVariant(shirt, ["M", "Vermelho"])).toBeNull();
	});

	it("resolves the only variant of a product without options", () => {
		expect(findVariant(poster, [])?.id).toBe("poster");
	});
});

describe("isValueAvailable", () => {
	it("is false for a value whose variants are all sold out or missing", () => {
		expect(isValueAvailable(shirt, ["P", null], 1, "Preto")).toBe(false);
		expect(isValueAvailable(shirt, ["M", null], 1, "Vermelho")).toBe(false);
	});

	it("is true when the value still leads to a variant in stock", () => {
		expect(isValueAvailable(shirt, ["P", null], 1, "Vermelho")).toBe(true);
		expect(isValueAvailable(shirt, [null, null], 1, "Preto")).toBe(true);
	});

	it("judges a value against the other options, not the one being changed", () => {
		// P + Preto is sold out, but switching the size to M makes it buyable.
		expect(isValueAvailable(shirt, ["P", "Preto"], 0, "M")).toBe(true);
	});
});

describe("defaultSelection", () => {
	it("starts on the first variant that can be bought", () => {
		expect(defaultSelection(shirt)).toEqual(["P", "Vermelho"]);
	});

	it("is empty for a product without options", () => {
		expect(defaultSelection(poster)).toEqual([]);
	});

	it("starts on the first variant when everything is sold out", () => {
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
