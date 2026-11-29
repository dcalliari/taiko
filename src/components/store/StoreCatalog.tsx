"use client";

import { motion, useInView } from "framer-motion";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Link } from "@/i18n/navigation";
import { lineFromVariant } from "@/lib/cart/cart";
import {
	catalogCategories,
	type UIProduct,
	type UIVariant,
} from "@/lib/storefront/catalogAdapter";
import { productPath } from "@/lib/storefront/paths";
import {
	defaultSelection,
	findVariant,
	type Selection,
} from "@/lib/storefront/variants";
import { useStoreUi } from "./StoreShell";
import { dispatchCart, useCartSync } from "./useCart";
import { useFormatPrice, useLocalize } from "./useStoreText";
import VariantPicker from "./VariantPicker";

interface StoreCatalogProps {
	/** O catálogo inteiro. */
	products: UIProduct[];
}

/** Vitrine: filtros por categoria, grade de produtos e escolha rápida de variação. */
export default function StoreCatalog({ products }: StoreCatalogProps) {
	const t = useTranslations("store");
	const text = useLocalize();
	const formatPrice = useFormatPrice();
	const { openCart } = useStoreUi();
	const ref = useRef(null);
	const isInView = useInView(ref, { once: true, margin: "-100px" });
	const [activeCategory, setActiveCategory] = useState<string | null>(null);
	const [picking, setPicking] = useState<UIProduct | null>(null);
	const [selection, setSelection] = useState<Selection>([]);

	useCartSync(products, true);

	const categories = useMemo(() => catalogCategories(products), [products]);
	const filters = [
		{ id: null, label: t("filters.all") },
		...categories.map((c) => ({ id: c.id, label: text(c.name) })),
	];
	const visibleProducts =
		activeCategory === null
			? products
			: products.filter((p) =>
					p.categories.some((c) => c.id === activeCategory),
				);

	const addToCart = (product: UIProduct, variant: UIVariant) => {
		dispatchCart({
			type: "add",
			line: lineFromVariant(product, variant),
			qty: 1,
		});
		setPicking(null);
		openCart();
	};

	const chooseProduct = (product: UIProduct) => {
		const onlyVariant = product.variants[0];
		if (product.options.length === 0 && onlyVariant) {
			addToCart(product, onlyVariant);
		} else {
			setPicking(product);
			setSelection(defaultSelection(product));
		}
	};

	const pickedVariant = picking ? findVariant(picking, selection) : null;

	return (
		<>
			{/* Hero Section */}
			<section className="bg-muted py-16">
				<div className="container mx-auto px-4">
					<Link
						href="/"
						className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors mb-8"
					>
						<ArrowLeft className="w-4 h-4" aria-hidden="true" />
						{t("backHome")}
					</Link>

					<motion.div
						initial={{ opacity: 0, y: 20 }}
						animate={{ opacity: 1, y: 0 }}
						transition={{ duration: 0.6 }}
					>
						<span className="inline-block text-primary font-heading font-semibold uppercase tracking-widest text-sm mb-4">
							{t("label")}
						</span>
						<h1 className="heading-section text-primary-foreground mb-4">
							{t("title")}
						</h1>
						<p className="text-lg text-muted-foreground max-w-2xl">
							{t("description")}
						</p>
					</motion.div>
				</div>
			</section>

			{/* Products Section */}
			<section ref={ref} className="section-padding">
				<div className="container mx-auto px-4">
					{/* Filters */}
					<motion.div
						initial={{ opacity: 0, y: 20 }}
						animate={isInView ? { opacity: 1, y: 0 } : {}}
						transition={{ duration: 0.5 }}
						className="flex flex-wrap gap-3 mb-12 justify-center"
					>
						{filters.map((filter) => (
							<button
								key={filter.id ?? "all"}
								type="button"
								onClick={() => setActiveCategory(filter.id)}
								aria-pressed={activeCategory === filter.id}
								className={`px-6 py-2 font-heading font-semibold uppercase tracking-wider text-sm transition-all duration-300 ${
									activeCategory === filter.id
										? "bg-primary text-primary-foreground"
										: "bg-muted text-muted-foreground hover:text-primary"
								}`}
							>
								{filter.label}
							</button>
						))}
					</motion.div>

					{/* Products Grid */}
					<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
						{visibleProducts.map((product, index) => {
							const name = text(product.name);
							const href = productPath(product.handle);
							const price = formatPrice(product.priceCents);
							return (
								<motion.div
									key={product.id}
									initial={{ opacity: 0, y: 30 }}
									animate={isInView ? { opacity: 1, y: 0 } : {}}
									transition={{ duration: 0.5, delay: index * 0.1 }}
									className="group bg-muted rounded-lg overflow-hidden hover:shadow-xl transition-all duration-300"
								>
									<div className="relative aspect-square overflow-hidden">
										{product.images[0] && (
											<Link href={href} tabIndex={-1} aria-hidden="true">
												<Image
													src={product.images[0].src}
													alt=""
													fill
													sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
													className="object-cover group-hover:scale-110 transition-transform duration-500"
												/>
											</Link>
										)}
										{product.available ? (
											<div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-300 flex items-end justify-center pb-4">
												<button
													type="button"
													onClick={() => chooseProduct(product)}
													className="pointer-events-auto px-6 py-2 bg-primary text-primary-foreground font-heading font-semibold uppercase tracking-wider text-sm hover:bg-primary/90 transition-colors"
												>
													{t("addToCart")}
												</button>
											</div>
										) : (
											<span className="absolute top-3 left-3 bg-background/90 px-3 py-1 text-xs font-heading font-semibold uppercase tracking-wider text-foreground">
												{t("soldOut")}
											</span>
										)}
									</div>
									<div className="p-4">
										{product.categories[0] && (
											<span className="text-xs text-primary font-semibold uppercase tracking-wider">
												{text(product.categories[0].name)}
											</span>
										)}
										<h3 className="font-heading font-bold text-primary-foreground mt-1 mb-2">
											<Link
												href={href}
												className="hover:text-primary transition-colors"
											>
												{name}
											</Link>
										</h3>
										<p className="text-sm text-muted-foreground mb-3 line-clamp-2">
											{text(product.description)}
										</p>
										<div className="flex items-center justify-between">
											<span className="font-heading font-bold text-lg text-primary">
												{product.priceVaries
													? t("priceFrom", { price })
													: price}
												{product.compareAtCents !== null && (
													<s className="ml-2 text-sm font-normal text-muted-foreground">
														{formatPrice(product.compareAtCents)}
													</s>
												)}
											</span>
											<button
												type="button"
												onClick={() => chooseProduct(product)}
												disabled={!product.available}
												aria-label={`${t("addToCart")}: ${name}`}
												className="p-2 bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors disabled:opacity-40 disabled:hover:bg-primary/10"
											>
												<ShoppingBag className="w-5 h-5" aria-hidden="true" />
											</button>
										</div>
									</div>
								</motion.div>
							);
						})}
					</div>
				</div>
			</section>

			{/* Variant Selection Modal */}
			<Dialog
				open={picking !== null}
				onClose={() => setPicking(null)}
				overlayClassName="bg-black/70"
			>
				{picking && (
					<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
						<DialogContent
							initial={{ scale: 0.9, opacity: 0 }}
							animate={{ scale: 1, opacity: 1 }}
							exit={{ scale: 0.9, opacity: 0 }}
							className="bg-background rounded-lg max-w-md w-full p-6"
						>
							<div className="flex items-start gap-4 mb-6">
								{picking.images[0] && (
									<Image
										src={pickedVariant?.image ?? picking.images[0].src}
										alt=""
										width={96}
										height={96}
										className="w-24 h-24 object-cover rounded-lg"
									/>
								)}
								<div>
									<DialogTitle className="font-heading font-bold text-lg text-primary-foreground">
										{text(picking.name)}
									</DialogTitle>
									<p className="text-primary font-bold">
										{formatPrice(
											pickedVariant?.priceCents ?? picking.priceCents,
										)}
									</p>
								</div>
							</div>

							<div className="mb-6">
								<VariantPicker
									product={picking}
									selection={selection}
									onChange={setSelection}
								/>
							</div>

							<div className="flex gap-3">
								<button
									type="button"
									onClick={() => setPicking(null)}
									className="flex-1 px-6 py-3 border border-border text-muted-foreground font-semibold hover:bg-muted transition-colors"
								>
									{t("cancel")}
								</button>
								<button
									type="button"
									onClick={() =>
										pickedVariant && addToCart(picking, pickedVariant)
									}
									disabled={!pickedVariant?.available}
									className="flex-1 px-6 py-3 bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:hover:bg-primary"
								>
									{pickedVariant?.available === false
										? t("soldOut")
										: t("addToCart")}
								</button>
							</div>
						</DialogContent>
					</div>
				)}
			</Dialog>
		</>
	);
}
