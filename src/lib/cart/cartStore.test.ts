import { describe, expect, it, vi } from "vitest";
import type { CartLine } from "./cart";
import {
	CART_STORAGE_KEY,
	createCartStore,
	followOtherTabs,
	type StorageLike,
} from "./cartStore";

const line: Omit<CartLine, "qty"> = {
	productId: "camiseta",
	variantId: "camiseta:P",
	handle: "camiseta",
	name: { pt: "Camiseta" },
	options: [{ pt: "P" }],
	priceCents: 8990,
	image: null,
	stock: 3,
};

/** In-memory stand-in for localStorage, shared by "tabs" in these tests. */
function memoryStorage(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	const storage: StorageLike = {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
	};
	return { storage, data };
}

describe("createCartStore", () => {
	it("starts empty and saves each change", () => {
		const { storage, data } = memoryStorage();
		const store = createCartStore(storage);
		expect(store.getSnapshot()).toEqual([]);

		store.dispatch({ type: "add", line, qty: 2 });

		expect(store.getSnapshot()).toEqual([{ ...line, qty: 2 }]);
		expect(JSON.parse(data.get(CART_STORAGE_KEY) ?? "")).toEqual([
			{ ...line, qty: 2 },
		]);
	});

	it("restores the cart saved by a previous visit", () => {
		const { storage } = memoryStorage();
		createCartStore(storage).dispatch({ type: "add", line, qty: 2 });

		expect(createCartStore(storage).getSnapshot()).toEqual([
			{ ...line, qty: 2 },
		]);
	});

	it("starts empty when the saved data is corrupted", () => {
		for (const saved of ["{not json", '"text"', '[{"variantId":1}]']) {
			const { storage } = memoryStorage({ [CART_STORAGE_KEY]: saved });
			expect(createCartStore(storage).getSnapshot()).toEqual([]);
		}
	});

	it("works in memory without storage (server, private mode)", () => {
		const store = createCartStore(null);
		store.dispatch({ type: "add", line, qty: 1 });
		expect(store.getSnapshot()).toHaveLength(1);
	});

	it("keeps working when storage throws on read and on write", () => {
		const store = createCartStore({
			getItem: () => {
				throw new Error("SecurityError");
			},
			setItem: () => {
				throw new Error("QuotaExceededError");
			},
		});

		store.dispatch({ type: "add", line, qty: 1 });

		expect(store.getSnapshot()).toEqual([{ ...line, qty: 1 }]);
	});

	it("notifies subscribers of a change, until they unsubscribe", () => {
		const store = createCartStore(null);
		const listener = vi.fn();
		const unsubscribe = store.subscribe(listener);

		store.dispatch({ type: "add", line, qty: 1 });
		expect(listener).toHaveBeenCalledTimes(1);

		unsubscribe();
		store.dispatch({ type: "clear" });
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it("keeps the snapshot identity, and stays silent, when nothing changes", () => {
		const { storage } = memoryStorage();
		const setItem = vi.spyOn(storage, "setItem");
		const store = createCartStore(storage);
		store.dispatch({ type: "add", line, qty: 1 });
		const snapshot = store.getSnapshot();
		const listener = vi.fn();
		store.subscribe(listener);
		setItem.mockClear();

		store.dispatch({ type: "setQty", variantId: line.variantId, qty: 1 });
		store.dispatch({ type: "remove", variantId: "none" });

		expect(store.getSnapshot()).toBe(snapshot);
		expect(listener).not.toHaveBeenCalled();
		expect(setItem).not.toHaveBeenCalled();
	});

	it("uses its own key, so two carts do not mix", () => {
		const { storage } = memoryStorage();
		createCartStore(storage, "other.cart").dispatch({
			type: "add",
			line,
			qty: 1,
		});
		expect(createCartStore(storage).getSnapshot()).toEqual([]);
	});
});

describe("followOtherTabs", () => {
	it("picks up what another tab saved", () => {
		const { storage } = memoryStorage();
		const here = createCartStore(storage);
		const otherTab = createCartStore(storage);
		const target = new EventTarget();
		followOtherTabs(here, target as never);
		const listener = vi.fn();
		here.subscribe(listener);

		otherTab.dispatch({ type: "add", line, qty: 2 });
		target.dispatchEvent(
			Object.assign(new Event("storage"), { key: CART_STORAGE_KEY }),
		);

		expect(here.getSnapshot()).toEqual([{ ...line, qty: 2 }]);
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it("ignores other keys, and reloads when the storage is cleared", () => {
		const { storage, data } = memoryStorage();
		const here = createCartStore(storage);
		here.dispatch({ type: "add", line, qty: 1 });
		const target = new EventTarget();
		followOtherTabs(here, target as never);
		const listener = vi.fn();
		here.subscribe(listener);

		target.dispatchEvent(Object.assign(new Event("storage"), { key: "theme" }));
		expect(listener).not.toHaveBeenCalled();

		data.clear();
		target.dispatchEvent(Object.assign(new Event("storage"), { key: null }));
		expect(here.getSnapshot()).toEqual([]);
	});

	it("stops following after the unsubscribe", () => {
		const { storage } = memoryStorage();
		const here = createCartStore(storage);
		const otherTab = createCartStore(storage);
		const target = new EventTarget();
		const stop = followOtherTabs(here, target as never);

		stop();
		otherTab.dispatch({ type: "add", line, qty: 1 });
		target.dispatchEvent(
			Object.assign(new Event("storage"), { key: CART_STORAGE_KEY }),
		);

		expect(here.getSnapshot()).toEqual([]);
	});

	it("does not notify when the stored cart is the one already shown", () => {
		const { storage } = memoryStorage();
		const here = createCartStore(storage);
		here.dispatch({ type: "add", line, qty: 1 });
		const snapshot = here.getSnapshot();

		here.reload();

		expect(here.getSnapshot()).toBe(snapshot);
	});
});
