"use client";

import { ArrowLeft, Minus, Plus } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { lineFromVariant, MAX_LINE_QTY } from "@/lib/cart/cart";
import type { UIProduct } from "@/lib/storefront/catalogAdapter";
import { defaultSelection, findVariant } from "@/lib/storefront/variants";
import { useStoreUi } from "./StoreShell";
import { dispatchCart, useCartSync } from "./useCart";
import { useFormatPrice, useLocalize } from "./useStoreText";
import VariantPicker from "./VariantPicker";

/** A partir de quantas unidades o estoque baixo é avisado. */
const LOW_STOCK = 5;

/** Página de um produto: fotos, descrição, escolha da variação e da quantidade. */
export default function ProductDetail({ product }: { product: UIProduct }) {
	const t = useTranslations("store");
	const text = useLocalize();
	const formatPrice = useFormatPrice();
	const { openCart } = useStoreUi();
	const [selection, setSelection] = useState(() => defaultSelection(product));
	const [qty, setQty] = useState(1);
	const [imageIndex, setImageIndex] = useState(0);

	useCartSync(
		useMemo(() => [product], [product]),
		false,
	);

	const variant = findVariant(product, selection);
	const canBuy = variant?.available === true;
	const maxQty = Math.min(variant?.stock ?? MAX_LINE_QTY, MAX_LINE_QTY);
	const wantedQty = Math.min(qty, Math.max(maxQty, 1));
	const name = text(product.name);
	const image = product.images[imageIndex] ?? product.images[0];
	const description = text(product.description);

	const addToCart = () => {
		if (!variant) return;
		dispatchCart({
			type: "add",
			line: lineFromVariant(product, variant),
			qty: wantedQty,
		});
		setQty(1);
		openCart();
	};

	return (
		<section className="container mx-auto px-4 py-12">
			<Link
				href="/loja"
				className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors mb-8"
			>
				<ArrowLeft className="w-4 h-4" aria-hidden="true" />
				{t("backToStore")}
			</Link>

			<div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16">
				<div>
					<div className="relative aspect-square overflow-hidden rounded-lg bg-muted">
						{image && (
							<Image
								src={image.src}
								alt={text(image.alt)}
								fill
								priority
								sizes="(min-width: 1024px) 50vw, 100vw"
								className="object-cover"
							/>
						)}
					</div>
					{product.images.length > 1 && (
						<ul className="mt-4 flex flex-wrap gap-3">
							{product.images.map((thumb, index) => (
								<li key={thumb.src}>
									<button
										type="button"
										onClick={() => setImageIndex(index)}
										aria-label={`${text(thumb.alt)} (${index + 1}/${product.images.length})`}
										aria-pressed={thumb.src === image?.src}
										className={`relative block h-20 w-20 overflow-hidden rounded border-2 transition-colors ${
											thumb.src === image?.src
												? "border-primary"
												: "border-border hover:border-primary"
										}`}
									>
										<Image
											src={thumb.src}
											alt=""
											fill
											sizes="80px"
											className="object-cover"
										/>
									</button>
								</li>
							))}
						</ul>
					)}
				</div>

				<div>
					{product.categories[0] && (
						<span className="inline-block text-primary font-heading font-semibold uppercase tracking-widest text-sm mb-3">
							{text(product.categories[0].name)}
						</span>
					)}
					<h1 className="heading-section text-primary-foreground mb-4">
						{name}
					</h1>

					<p className="mb-6 font-heading text-3xl font-bold text-primary">
						{formatPrice(variant?.priceCents ?? product.priceCents)}
						{(variant ?? product).compareAtCents !== null && (
							<s className="ml-3 text-lg font-normal text-muted-foreground">
								{formatPrice((variant ?? product).compareAtCents ?? 0)}
							</s>
						)}
					</p>

					{description && (
						<p className="mb-8 whitespace-pre-line text-muted-foreground">
							{description}
						</p>
					)}

					{product.options.length > 0 && (
						<div className="mb-8">
							<VariantPicker
								product={product}
								selection={selection}
								onChange={(next) => {
									setSelection(next);
									setQty(1);
									// A foto da variação escolhida vem para a frente.
									const chosen = findVariant(product, next)?.image;
									const index = product.images.findIndex(
										(candidate) => candidate.src === chosen,
									);
									if (index >= 0) setImageIndex(index);
								}}
							/>
						</div>
					)}

					<p aria-live="polite" className="mb-4 min-h-6 text-sm font-semibold">
						{!canBuy ? (
							<span className="text-muted-foreground">{t("soldOut")}</span>
						) : variant.stock !== null && variant.stock <= LOW_STOCK ? (
							<span className="text-primary">
								{t("lowStock", { count: variant.stock })}
							</span>
						) : null}
					</p>

					<div className="flex flex-wrap items-center gap-4">
						<div className="flex items-center gap-2">
							<span id="product-qty-label" className="sr-only">
								{t("quantity")}
							</span>
							<button
								type="button"
								onClick={() => setQty(wantedQty - 1)}
								disabled={!canBuy || wantedQty <= 1}
								aria-label={t("decrease")}
								className="p-3 bg-muted rounded hover:bg-primary/10 transition-colors disabled:opacity-40 disabled:hover:bg-muted"
							>
								<Minus className="w-4 h-4" aria-hidden="true" />
							</button>
							<output
								aria-labelledby="product-qty-label"
								className="w-10 text-center font-semibold"
							>
								{wantedQty}
							</output>
							<button
								type="button"
								onClick={() => setQty(wantedQty + 1)}
								disabled={!canBuy || wantedQty >= maxQty}
								aria-label={t("increase")}
								className="p-3 bg-muted rounded hover:bg-primary/10 transition-colors disabled:opacity-40 disabled:hover:bg-muted"
							>
								<Plus className="w-4 h-4" aria-hidden="true" />
							</button>
						</div>

						<button
							type="button"
							onClick={addToCart}
							disabled={!canBuy}
							className="flex-1 px-8 py-4 bg-primary text-primary-foreground font-heading font-bold uppercase tracking-wider hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:hover:bg-primary"
						>
							{canBuy ? t("addToCart") : t("soldOut")}
						</button>
					</div>
				</div>
			</div>
		</section>
	);
}
