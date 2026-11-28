"use client";

import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { type CartAction, cartTotals } from "@/lib/cart/cart";
import {
	type CartStore,
	createCartStore,
	EMPTY_CART,
	followOtherTabs,
} from "@/lib/cart/cartStore";
import type { UIProduct } from "@/lib/storefront/catalogAdapter";

let store: CartStore | undefined;

function browserStorage(): Storage | null {
	try {
		return window.localStorage;
	} catch {
		// Com o armazenamento bloqueado, só tocar em localStorage já lança.
		return null;
	}
}

/** O carrinho deste navegador, criado no primeiro uso. */
function cartStore(): CartStore {
	if (!store) {
		store = createCartStore(browserStorage());
		followOtherTabs(store, window);
	}
	return store;
}

const subscribe = (listener: () => void) => cartStore().subscribe(listener);
const getSnapshot = () => cartStore().getSnapshot();
const getServerSnapshot = () => EMPTY_CART;

export function useCart() {
	const lines = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
	return {
		lines,
		...cartTotals(lines),
		/**
		 * false no servidor e durante a hidratação, quando o carrinho salvo ainda
		 * não foi lido: vazio aqui não quer dizer carrinho vazio.
		 */
		ready: lines !== EMPTY_CART,
	};
}

/** Aplica uma ação ao carrinho e diz se ele mudou. */
export function dispatchCart(action: CartAction): boolean {
	const before = cartStore().getSnapshot();
	cartStore().dispatch(action);
	return cartStore().getSnapshot() !== before;
}

/**
 * Renova o carrinho com o catálogo que a página acabou de receber: preço e
 * estoque atuais, e fora o que não está mais à venda. Avisa quando algo mudou.
 * `complete` diz se `products` é o catálogo inteiro (ver a ação `sync`).
 */
export function useCartSync(products: UIProduct[], complete: boolean) {
	const notice = useTranslations("store")("cartUpdated");

	useEffect(() => {
		if (dispatchCart({ type: "sync", products, complete })) toast(notice);
	}, [products, complete, notice]);
}
