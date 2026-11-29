"use client";

import { Minus, Plus, ShoppingBag, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogTitle,
} from "@/components/ui/dialog";
import { Link } from "@/i18n/navigation";
import { MAX_LINE_QTY } from "@/lib/cart/cart";
import { productPath } from "@/lib/storefront/paths";
import { dispatchCart, useCart } from "./useCart";
import { useFormatPrice, useLineOptions, useLocalize } from "./useStoreText";

interface CartDrawerProps {
	open: boolean;
	onClose: () => void;
	mock: boolean;
}

export default function CartDrawer({ open, onClose, mock }: CartDrawerProps) {
	const t = useTranslations("store");
	const { lines, count, subtotalCents } = useCart();
	const formatPrice = useFormatPrice();
	const text = useLocalize();
	const lineOptions = useLineOptions();

	return (
		<Dialog open={open} onClose={onClose} overlayClassName="bg-black/50">
			<DialogContent
				initial={{ x: "100%" }}
				animate={{ x: 0 }}
				exit={{ x: "100%" }}
				transition={{ type: "spring", damping: 25, stiffness: 200 }}
				className="fixed top-0 right-0 h-full w-full max-w-md bg-background shadow-2xl z-50 flex flex-col"
			>
				<div className="flex items-center justify-between p-6 border-b border-border">
					<DialogTitle className="font-heading font-bold text-xl text-primary-foreground">
						{t("cart")} ({count})
					</DialogTitle>
					<DialogClose
						aria-label={t("closeCart")}
						className="p-2 text-muted-foreground hover:text-primary transition-colors"
					>
						<X className="w-6 h-6" aria-hidden="true" />
					</DialogClose>
				</div>

				<div className="flex-1 overflow-y-auto p-6">
					{lines.length === 0 ? (
						<div className="text-center py-12">
							<ShoppingBag
								className="w-16 h-16 text-muted-foreground mx-auto mb-4"
								aria-hidden="true"
							/>
							<p className="text-muted-foreground">{t("emptyCart")}</p>
						</div>
					) : (
						<ul className="space-y-4">
							{lines.map((line) => {
								const name = text(line.name);
								const max = Math.min(line.stock ?? MAX_LINE_QTY, MAX_LINE_QTY);
								return (
									<li
										key={line.variantId}
										className="flex gap-4 bg-muted p-4 rounded-lg"
									>
										{line.image && (
											<Image
												src={line.image}
												alt=""
												width={80}
												height={80}
												className="w-20 h-20 object-cover rounded-lg"
											/>
										)}
										<div className="flex-1">
											<h3 className="font-heading font-bold text-primary-foreground">
												<Link
													href={productPath(line.handle)}
													onClick={onClose}
													className="hover:text-primary transition-colors"
												>
													{name}
												</Link>
											</h3>
											{line.options.length > 0 && (
												<p className="text-sm text-muted-foreground">
													{lineOptions(line)}
												</p>
											)}
											<p className="text-primary font-bold">
												{formatPrice(line.priceCents)}
											</p>
											<div className="flex items-center gap-2 mt-2">
												<button
													type="button"
													onClick={() =>
														dispatchCart({
															type: "setQty",
															variantId: line.variantId,
															qty: line.qty - 1,
														})
													}
													aria-label={`${t("decrease")}: ${name}`}
													className="p-1 bg-background rounded hover:bg-primary/10 transition-colors"
												>
													<Minus className="w-4 h-4" aria-hidden="true" />
												</button>
												<span className="w-8 text-center font-semibold">
													{line.qty}
												</span>
												<button
													type="button"
													onClick={() =>
														dispatchCart({
															type: "setQty",
															variantId: line.variantId,
															qty: line.qty + 1,
														})
													}
													disabled={line.qty >= max}
													aria-label={`${t("increase")}: ${name}`}
													className="p-1 bg-background rounded hover:bg-primary/10 transition-colors disabled:opacity-40 disabled:hover:bg-background"
												>
													<Plus className="w-4 h-4" aria-hidden="true" />
												</button>
												<button
													type="button"
													onClick={() =>
														dispatchCart({
															type: "remove",
															variantId: line.variantId,
														})
													}
													aria-label={`${t("remove")}: ${name}`}
													className="ml-auto p-1 text-red-500 hover:bg-red-500/10 rounded transition-colors"
												>
													<X className="w-4 h-4" aria-hidden="true" />
												</button>
											</div>
										</div>
									</li>
								);
							})}
						</ul>
					)}
				</div>

				{lines.length > 0 && (
					<div className="p-6 border-t border-border">
						<div className="flex items-center justify-between mb-4">
							<span className="text-muted-foreground">{t("total")}</span>
							<span className="font-heading font-bold text-2xl text-primary">
								{formatPrice(subtotalCents)}
							</span>
						</div>
						<Link
							href="/loja/checkout"
							onClick={onClose}
							className="block w-full py-4 text-center bg-primary text-primary-foreground font-heading font-bold uppercase tracking-wider hover:bg-primary/90 transition-colors"
						>
							{t("checkout")}
						</Link>
						<p className="text-xs text-muted-foreground text-center mt-3">
							{mock ? t("checkoutDisclaimer") : t("shippingNote")}
						</p>
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}
