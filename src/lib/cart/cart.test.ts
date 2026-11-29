import { describe, expect, it } from "vitest";
import {
	adaptMockProduct,
	type UIProduct,
} from "@/lib/storefront/catalogAdapter";
import {
	type CartLine,
	cartReducer,
	cartTotals,
	lineFromVariant,
	MAX_CART_LINES,
	MAX_LINE_QTY,
	parseCart,
} from "./cart";

function shirt(stocks: Record<string, number | null>, price = 89.9): UIProduct {
	return adaptMockProduct(
		{
			handle: "camiseta",
			name: { pt: "Camiseta", ja: "Tシャツ" },
			description: {},
			category: "clothing",
			price,
			image: "https://img.example/camiseta.jpg",
			options: [{ pt: "Tamanho", ja: "サイズ" }],
			variants: Object.entries(stocks).map(([size, stock]) => ({
				values: [size],
				stock,
			})),
		},
		{ provisional: true, categories: [] },
	);
}

const product = shirt({ P: 3, M: null });
const [small, medium] = product.variants;
const smallLine = lineFromVariant(product, small);
const mediumLine = lineFromVariant(product, medium);

function cartWith(...lines: [Omit<CartLine, "qty">, number][]): CartLine[] {
	return lines.reduce<CartLine[]>(
		(state, [line, qty]) => cartReducer(state, { type: "add", line, qty }),
		[],
	);
}

describe("lineFromVariant", () => {
	it("guarda o retrato do que o cliente viu da variação", () => {
		expect(smallLine).toEqual({
			productId: "camiseta",
			variantId: "camiseta:P",
			handle: "camiseta",
			name: { pt: "Camiseta", ja: "Tシャツ" },
			options: [{ name: { pt: "Tamanho", ja: "サイズ" }, value: { pt: "P" } }],
			priceCents: 8990,
			image: "https://img.example/camiseta.jpg",
			stock: 3,
		});
	});
});

describe("add", () => {
	it("cria uma linha para uma variação nova", () => {
		expect(cartWith([smallLine, 2])).toEqual([{ ...smallLine, qty: 2 }]);
	});

	it("mantém variações do mesmo produto em linhas separadas", () => {
		const cart = cartWith([smallLine, 1], [mediumLine, 1]);
		expect(cart.map((l) => l.variantId)).toEqual(["camiseta:P", "camiseta:M"]);
	});

	it("soma a quantidade de uma variação que já está no carrinho", () => {
		expect(cartWith([smallLine, 1], [smallLine, 1])).toEqual([
			{ ...smallLine, qty: 2 },
		]);
	});

	it("nunca passa do estoque da variação", () => {
		expect(cartWith([smallLine, 2], [smallLine, 5])[0].qty).toBe(3);
		expect(cartWith([smallLine, 10])[0].qty).toBe(3);
	});

	it("limita uma variação de estoque ilimitado ao teto da linha", () => {
		expect(cartWith([mediumLine, 500])[0].qty).toBe(MAX_LINE_QTY);
	});

	it("renova o retrato com o preço e o estoque mais recentes", () => {
		const cart = cartWith([smallLine, 2]);
		const repriced = { ...smallLine, priceCents: 7990, stock: 2 };

		const next = cartReducer(cart, { type: "add", line: repriced, qty: 1 });

		expect(next).toEqual([{ ...repriced, qty: 2 }]);
	});

	it("ignora uma variação esgotada e uma quantidade não positiva", () => {
		const cart = cartWith([smallLine, 1]);
		const soldOut = { ...mediumLine, stock: 0 };
		expect(cartReducer(cart, { type: "add", line: soldOut, qty: 1 })).toBe(
			cart,
		);
		expect(cartReducer(cart, { type: "add", line: mediumLine, qty: 0 })).toBe(
			cart,
		);
	});

	it("para no teto de linhas diferentes", () => {
		let cart: CartLine[] = [];
		for (let i = 0; i <= MAX_CART_LINES; i++) {
			cart = cartReducer(cart, {
				type: "add",
				line: { ...mediumLine, variantId: `v${i}` },
				qty: 1,
			});
		}
		expect(cart).toHaveLength(MAX_CART_LINES);
	});
});

describe("setQty", () => {
	const cart = cartWith([smallLine, 1], [mediumLine, 1]);

	it("define a quantidade, dentro do estoque", () => {
		expect(
			cartReducer(cart, { type: "setQty", variantId: "camiseta:P", qty: 2 })[0]
				.qty,
		).toBe(2);
		expect(
			cartReducer(cart, { type: "setQty", variantId: "camiseta:P", qty: 9 })[0]
				.qty,
		).toBe(3);
	});

	it("tira a linha quando chega a zero", () => {
		const next = cartReducer(cart, {
			type: "setQty",
			variantId: "camiseta:P",
			qty: 0,
		});
		expect(next.map((l) => l.variantId)).toEqual(["camiseta:M"]);
	});

	it("devolve o mesmo carrinho quando nada muda", () => {
		expect(
			cartReducer(cart, { type: "setQty", variantId: "camiseta:P", qty: 1 }),
		).toBe(cart);
		expect(
			cartReducer(cart, { type: "setQty", variantId: "none", qty: 4 }),
		).toBe(cart);
	});
});

describe("remove e clear", () => {
	const cart = cartWith([smallLine, 1], [mediumLine, 2]);

	it("tira uma linha", () => {
		expect(
			cartReducer(cart, { type: "remove", variantId: "camiseta:M" }),
		).toEqual([{ ...smallLine, qty: 1 }]);
	});

	it("esvazia o carrinho", () => {
		expect(cartReducer(cart, { type: "clear" })).toEqual([]);
	});

	it("devolve o mesmo carrinho quando não há o que tirar", () => {
		const empty: CartLine[] = [];
		expect(cartReducer(empty, { type: "clear" })).toBe(empty);
		expect(cartReducer(cart, { type: "remove", variantId: "none" })).toBe(cart);
	});
});

describe("applyShortages (o checkout recusou algumas linhas)", () => {
	const cart = cartWith([smallLine, 3], [mediumLine, 2]);

	it("baixa uma linha para o que sobrou e tira o que acabou", () => {
		const next = cartReducer(cart, {
			type: "applyShortages",
			shortages: [
				{ productId: "camiseta", variantId: "camiseta:P", availableQty: 1 },
				{ productId: "camiseta", variantId: "camiseta:M", availableQty: 0 },
			],
		});

		expect(next).toEqual([{ ...smallLine, stock: 1, qty: 1 }]);
	});

	it("não mexe nas outras linhas", () => {
		const next = cartReducer(cart, {
			type: "applyShortages",
			shortages: [{ productId: "x", variantId: "unknown", availableQty: 0 }],
		});
		expect(next).toBe(cart);
	});
});

describe("sync (catálogo carregado de novo)", () => {
	const cart = cartWith([smallLine, 3], [mediumLine, 2]);

	it("devolve o mesmo carrinho quando o catálogo ainda confere", () => {
		expect(
			cartReducer(cart, { type: "sync", products: [product], complete: true }),
		).toBe(cart);
	});

	it("atualiza preço e estoque, baixando a quantidade para o estoque novo", () => {
		const repriced = shirt({ P: 2, M: null }, 79.9);

		const next = cartReducer(cart, {
			type: "sync",
			products: [repriced],
			complete: true,
		});

		expect(next).toEqual([
			{ ...smallLine, priceCents: 7990, stock: 2, qty: 2 },
			{ ...mediumLine, priceCents: 7990, qty: 2 },
		]);
	});

	it("tira as linhas cuja variação esgotou ou saiu do catálogo", () => {
		const next = cartReducer(cart, {
			type: "sync",
			products: [shirt({ P: 0 })],
			complete: true,
		});
		expect(next).toEqual([]);
	});

	it("tira as linhas de um produto que saiu do catálogo inteiro", () => {
		expect(
			cartReducer(cart, { type: "sync", products: [], complete: true }),
		).toEqual([]);
	});

	it("com um catálogo parcial, só mexe nas linhas dos produtos recebidos", () => {
		const other = { ...mediumLine, productId: "bone", variantId: "bone" };
		const mixed = cartReducer(cart, { type: "add", line: other, qty: 1 });

		const next = cartReducer(mixed, {
			type: "sync",
			products: [shirt({ P: 1 })],
			complete: false,
		});

		expect(next).toEqual([
			{ ...smallLine, stock: 1, qty: 1 },
			{ ...other, qty: 1 },
		]);
	});
});

describe("cartTotals", () => {
	it("conta as unidades e soma em centavos, sem erro", () => {
		const cart = cartWith([smallLine, 3], [mediumLine, 2]);
		expect(cartTotals(cart)).toEqual({ count: 5, subtotalCents: 44950 });
	});

	it("é zero para um carrinho vazio", () => {
		expect(cartTotals([])).toEqual({ count: 0, subtotalCents: 0 });
	});
});

describe("parseCart (dado lido de volta do armazenamento)", () => {
	const stored: CartLine = { ...smallLine, qty: 2 };

	it("lê de volta um carrinho salvo, igual", () => {
		const cart = cartWith([smallLine, 2], [mediumLine, 1]);
		expect(parseCart(JSON.parse(JSON.stringify(cart)))).toEqual(cart);
	});

	it("é vazio para qualquer coisa que não seja uma lista", () => {
		for (const raw of [null, undefined, "x", 3, { lines: [] }]) {
			expect(parseCart(raw)).toEqual([]);
		}
	});

	it("descarta as linhas malformadas e mantém as válidas", () => {
		const raw = [
			stored,
			null,
			"line",
			{ ...stored, variantId: 5 },
			{ ...stored, variantId: "b", priceCents: "89.90" },
			{ ...stored, variantId: "c", priceCents: 89.9 },
			{ ...stored, variantId: "d", name: "Camiseta" },
			{ ...stored, variantId: "e", options: ["P"] },
			{ ...stored, variantId: "e2", options: [{ pt: "P" }] },
			{ ...stored, variantId: "f", qty: 0 },
			{ ...stored, variantId: "g", image: 3 },
			{ ...stored, variantId: "h", stock: "3" },
		];
		expect(parseCart(raw)).toEqual([stored]);
	});

	it("limita uma quantidade acima do estoque e junta variações repetidas", () => {
		expect(parseCart([{ ...stored, qty: 50 }, stored])).toEqual([
			{ ...stored, qty: 3 },
		]);
	});

	it("aceita como ilimitada uma linha salva sem o campo de estoque", () => {
		const { stock: _stock, ...withoutStock } = stored;
		expect(parseCart([withoutStock])).toEqual([{ ...stored, stock: null }]);
	});
});
