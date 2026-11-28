"use client";

import { motion } from "framer-motion";
import { ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import {
	createContext,
	type ReactNode,
	useContext,
	useMemo,
	useState,
} from "react";
import CartDrawer from "./CartDrawer";
import { useCart } from "./useCart";

interface StoreUi {
	openCart: () => void;
}

const StoreUiContext = createContext<StoreUi | null>(null);

export function useStoreUi(): StoreUi {
	const ui = useContext(StoreUiContext);
	if (!ui) throw new Error("useStoreUi precisa estar dentro de <StoreShell>");
	return ui;
}

interface StoreShellProps {
	/** Modo MOCK: produtos fictícios e checkout sem pagamento. */
	mock: boolean;
	children: ReactNode;
}

/**
 * Moldura das páginas da loja: o aviso de catálogo provisório, o botão
 * flutuante e a gaveta do carrinho, que acompanham o cliente da vitrine ao
 * checkout.
 */
export default function StoreShell({ mock, children }: StoreShellProps) {
	const t = useTranslations("store");
	const { count } = useCart();
	const [isCartOpen, setIsCartOpen] = useState(false);
	const ui = useMemo(() => ({ openCart: () => setIsCartOpen(true) }), []);

	return (
		<StoreUiContext.Provider value={ui}>
			<div className="pt-24 pb-16">
				{mock && (
					<p
						role="note"
						className="bg-primary/10 border-b border-primary/30 px-4 py-3 text-center text-sm text-foreground"
					>
						{t("disclaimer")}
					</p>
				)}
				{children}
			</div>

			<motion.button
				type="button"
				initial={{ scale: 0 }}
				animate={{ scale: 1 }}
				onClick={ui.openCart}
				aria-label={t("openCart", { count })}
				className="fixed bottom-6 right-6 w-16 h-16 bg-primary text-primary-foreground rounded-full shadow-lg hover:bg-primary/90 transition-colors flex items-center justify-center z-40"
			>
				<ShoppingBag className="w-6 h-6" aria-hidden="true" />
				{count > 0 && (
					<span
						aria-hidden="true"
						className="absolute -top-1 -right-1 w-6 h-6 bg-red-600 text-white text-xs font-bold rounded-full flex items-center justify-center"
					>
						{count}
					</span>
				)}
			</motion.button>

			<CartDrawer
				open={isCartOpen}
				onClose={() => setIsCartOpen(false)}
				mock={mock}
			/>
		</StoreUiContext.Provider>
	);
}
