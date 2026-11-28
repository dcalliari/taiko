/**
 * O carrinho como um store observável que se persiste sozinho. Segue o
 * contrato do useSyncExternalStore do React (`subscribe` + `getSnapshot`, com
 * um snapshot que mantém a identidade até o carrinho mudar) sem depender do
 * React.
 *
 * O armazenamento é injetado: localStorage no navegador, null no servidor ou
 * quando ele não está disponível (aba anônima, cookies bloqueados), caso em
 * que o carrinho vive só na memória.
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
	/** Lê o carrinho de novo do armazenamento, para a mudança feita em outra aba. */
	reload(): void;
}

/** Snapshot de um carrinho que ainda não foi lido (renderização no servidor). */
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
			// Armazenamento cheio ou bloqueado: o carrinho segue na memória.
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
 * Mantém o store em dia com as outras abas: `target` é a window, cujo evento
 * "storage" dispara quando outra aba grava. Devolve a função que desliga.
 */
export function followOtherTabs(
	store: CartStore,
	target: StorageEventTarget,
	key: string = CART_STORAGE_KEY,
): () => void {
	const onStorage = (event: { key: string | null }) => {
		// key é null quando o armazenamento inteiro foi limpo.
		if (event.key === key || event.key === null) store.reload();
	};
	target.addEventListener("storage", onStorage);
	return () => target.removeEventListener("storage", onStorage);
}
