/**
 * The cart as an observable store that persists itself. It follows the
 * contract of React's useSyncExternalStore (`subscribe` + `getSnapshot`, with
 * a snapshot that keeps its identity until the cart changes) without
 * depending on React.
 *
 * Storage is injected: localStorage in the browser, null on the server or
 * when it is unavailable (private mode, blocked cookies), in which case the
 * cart lives in memory only.
 */
import { type CartAction, type CartLine, cartReducer, parseCart } from "./cart";

export const CART_STORAGE_KEY = "kodon.cart.v1";

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export interface CartStore {
	getSnapshot(): readonly CartLine[];
	subscribe(listener: () => void): () => void;
	dispatch(action: CartAction): void;
	/** Reads the cart again from storage, for a change made by another tab. */
	reload(): void;
}

/** Snapshot of a cart that has not been read yet (server render). */
export const EMPTY_CART: readonly CartLine[] = Object.freeze([]);

export function createCartStore(
	storage: StorageLike | null,
	key: string = CART_STORAGE_KEY,
): CartStore {
	const listeners = new Set<() => void>();

	function read(): CartLine[] {
		try {
			const raw = storage?.getItem(key);
			return raw ? parseCart(JSON.parse(raw)) : [];
		} catch {
			return [];
		}
	}

	function write(lines: CartLine[]) {
		try {
			storage?.setItem(key, JSON.stringify(lines));
		} catch {
			// Storage full or blocked: the cart stays in memory.
		}
	}

	let lines = read();

	function set(next: CartLine[]) {
		lines = next;
		for (const listener of listeners) listener();
	}

	return {
		getSnapshot: () => lines,
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		dispatch(action) {
			const next = cartReducer(lines, action);
			if (next === lines) return;
			write(next);
			set(next);
		},
		reload() {
			const stored = read();
			if (JSON.stringify(stored) !== JSON.stringify(lines)) set(stored);
		},
	};
}

interface StorageEventTarget {
	addEventListener(
		type: "storage",
		listener: (event: { key: string | null }) => void,
	): void;
	removeEventListener(
		type: "storage",
		listener: (event: { key: string | null }) => void,
	): void;
}

/**
 * Keeps the store in step with the other tabs: `target` is the window, whose
 * "storage" event fires when another tab writes. Returns the unsubscribe.
 */
export function followOtherTabs(
	store: CartStore,
	target: StorageEventTarget,
	key: string = CART_STORAGE_KEY,
): () => void {
	const onStorage = (event: { key: string | null }) => {
		// key is null when the whole storage was cleared.
		if (event.key === key || event.key === null) store.reload();
	};
	target.addEventListener("storage", onStorage);
	return () => target.removeEventListener("storage", onStorage);
}
