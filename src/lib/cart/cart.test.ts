import { describe, expect, it } from "vitest";
import { adaptMockProduct, type UIProduct } from "../storefront/catalogAdapter";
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
	it("snapshots what the customer saw of the variant", () => {
		expect(smallLine).toEqual({
			productId: "camiseta",
			variantId: "camiseta:P",
			handle: "camiseta",
			name: { pt: "Camiseta", ja: "Tシャツ" },
			options: [{ pt: "P" }],
			priceCents: 8990,
			image: "https://img.example/camiseta.jpg",
			stock: 3,
		});
	});
});

describe("add", () => {
	it("adds a line for a new variant", () => {
		expect(cartWith([smallLine, 2])).toEqual([{ ...smallLine, qty: 2 }]);
	});

	it("keeps variants of one product as separate lines", () => {
		const cart = cartWith([smallLine, 1], [mediumLine, 1]);
		expect(cart.map((l) => l.variantId)).toEqual(["camiseta:P", "camiseta:M"]);
	});

	it("sums the quantity of a variant already in the cart", () => {
		expect(cartWith([smallLine, 1], [smallLine, 1])).toEqual([
			{ ...smallLine, qty: 2 },
		]);
	});

	it("never goes above the stock of the variant", () => {
		expect(cartWith([smallLine, 2], [smallLine, 5])[0].qty).toBe(3);
		expect(cartWith([smallLine, 10])[0].qty).toBe(3);
	});

	it("caps a variant with unlimited stock at the line limit", () => {
		expect(cartWith([mediumLine, 500])[0].qty).toBe(MAX_LINE_QTY);
	});

	it("refreshes the snapshot with the latest price and stock", () => {
		const cart = cartWith([smallLine, 2]);
		const repriced = { ...smallLine, priceCents: 7990, stock: 2 };

		const next = cartReducer(cart, { type: "add", line: repriced, qty: 1 });

		expect(next).toEqual([{ ...repriced, qty: 2 }]);
	});

	it("ignores a sold out variant and a non positive quantity", () => {
		const cart = cartWith([smallLine, 1]);
		const soldOut = { ...mediumLine, stock: 0 };
		expect(cartReducer(cart, { type: "add", line: soldOut, qty: 1 })).toBe(
			cart,
		);
		expect(cartReducer(cart, { type: "add", line: mediumLine, qty: 0 })).toBe(
			cart,
		);
	});

	it("stops at the limit of distinct lines", () => {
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

	it("sets the quantity, within the stock", () => {
		expect(
			cartReducer(cart, { type: "setQty", variantId: "camiseta:P", qty: 2 })[0]
				.qty,
		).toBe(2);
		expect(
			cartReducer(cart, { type: "setQty", variantId: "camiseta:P", qty: 9 })[0]
				.qty,
		).toBe(3);
	});

	it("removes the line at zero", () => {
		const next = cartReducer(cart, {
			type: "setQty",
			variantId: "camiseta:P",
			qty: 0,
		});
		expect(next.map((l) => l.variantId)).toEqual(["camiseta:M"]);
	});

	it("returns the same cart when nothing changes", () => {
		expect(
			cartReducer(cart, { type: "setQty", variantId: "camiseta:P", qty: 1 }),
		).toBe(cart);
		expect(
			cartReducer(cart, { type: "setQty", variantId: "none", qty: 4 }),
		).toBe(cart);
	});
});

describe("remove and clear", () => {
	const cart = cartWith([smallLine, 1], [mediumLine, 2]);

	it("removes one line", () => {
		expect(
			cartReducer(cart, { type: "remove", variantId: "camiseta:M" }),
		).toEqual([{ ...smallLine, qty: 1 }]);
	});

	it("empties the cart", () => {
		expect(cartReducer(cart, { type: "clear" })).toEqual([]);
	});

	it("returns the same cart when there is nothing to remove", () => {
		const empty: CartLine[] = [];
		expect(cartReducer(empty, { type: "clear" })).toBe(empty);
		expect(cartReducer(cart, { type: "remove", variantId: "none" })).toBe(cart);
	});
});

describe("applyShortages (checkout refused some lines)", () => {
	const cart = cartWith([smallLine, 3], [mediumLine, 2]);

	it("lowers a line to what is left and removes what is gone", () => {
		const next = cartReducer(cart, {
			type: "applyShortages",
			shortages: [
				{ productId: "camiseta", variantId: "camiseta:P", availableQty: 1 },
				{ productId: "camiseta", variantId: "camiseta:M", availableQty: 0 },
			],
		});

		expect(next).toEqual([{ ...smallLine, stock: 1, qty: 1 }]);
	});

	it("leaves the other lines alone", () => {
		const next = cartReducer(cart, {
			type: "applyShortages",
			shortages: [{ productId: "x", variantId: "unknown", availableQty: 0 }],
		});
		expect(next).toBe(cart);
	});
});

describe("sync (catalog loaded again)", () => {
	const cart = cartWith([smallLine, 3], [mediumLine, 2]);

	it("returns the same cart when the catalog still matches", () => {
		expect(cartReducer(cart, { type: "sync", products: [product] })).toBe(cart);
	});

	it("updates price and stock, lowering the quantity to the new stock", () => {
		const repriced = shirt({ P: 2, M: null }, 79.9);

		const next = cartReducer(cart, { type: "sync", products: [repriced] });

		expect(next).toEqual([
			{ ...smallLine, priceCents: 7990, stock: 2, qty: 2 },
			{ ...mediumLine, priceCents: 7990, qty: 2 },
		]);
	});

	it("removes lines whose variant sold out or left the catalog", () => {
		const next = cartReducer(cart, {
			type: "sync",
			products: [shirt({ P: 0 })],
		});
		expect(next).toEqual([]);
	});
});

describe("cartTotals", () => {
	it("counts units and sums in cents, exactly", () => {
		const cart = cartWith([smallLine, 3], [mediumLine, 2]);
		expect(cartTotals(cart)).toEqual({ count: 5, subtotalCents: 44950 });
	});

	it("is zero for an empty cart", () => {
		expect(cartTotals([])).toEqual({ count: 0, subtotalCents: 0 });
	});
});

describe("parseCart (data read back from storage)", () => {
	const stored: CartLine = { ...smallLine, qty: 2 };

	it("round-trips a saved cart", () => {
		const cart = cartWith([smallLine, 2], [mediumLine, 1]);
		expect(parseCart(JSON.parse(JSON.stringify(cart)))).toEqual(cart);
	});

	it("is empty for anything that is not a list", () => {
		for (const raw of [null, undefined, "x", 3, { lines: [] }]) {
			expect(parseCart(raw)).toEqual([]);
		}
	});

	it("drops malformed lines and keeps the valid ones", () => {
		const raw = [
			stored,
			null,
			"line",
			{ ...stored, variantId: 5 },
			{ ...stored, variantId: "b", priceCents: "89.90" },
			{ ...stored, variantId: "c", priceCents: 89.9 },
			{ ...stored, variantId: "d", name: "Camiseta" },
			{ ...stored, variantId: "e", options: ["P"] },
			{ ...stored, variantId: "f", qty: 0 },
			{ ...stored, variantId: "g", image: 3 },
			{ ...stored, variantId: "h", stock: "3" },
		];
		expect(parseCart(raw)).toEqual([stored]);
	});

	it("clamps a quantity above the stock and merges duplicated variants", () => {
		expect(parseCart([{ ...stored, qty: 50 }, stored])).toEqual([
			{ ...stored, qty: 3 },
		]);
	});

	it("accepts a line saved without the stock field as unlimited", () => {
		const { stock: _stock, ...withoutStock } = stored;
		expect(parseCart([withoutStock])).toEqual([{ ...stored, stock: null }]);
	});
});
