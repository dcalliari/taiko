"use client";

import { useEffect } from "react";
import { dispatchCart } from "./useCart";

/**
 * Esvazia o carrinho ao chegar à página de pedido confirmado: o que estava
 * nele já virou pedido na Nuvemshop.
 */
export default function ClearCart() {
	useEffect(() => {
		dispatchCart({ type: "clear" });
	}, []);

	return null;
}
