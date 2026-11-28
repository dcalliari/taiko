"use client";

import { ArrowLeft, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Link } from "@/i18n/navigation";
import type { Shortage } from "@/lib/cart/cart";
import {
	MAX_EMAIL_LENGTH,
	MAX_NAME_LENGTH,
	MAX_PHONE_LENGTH,
} from "@/lib/storefront/checkout";
import { dispatchCart, useCart } from "./useCart";
import { useFormatPrice, useLineOptions, useLocalize } from "./useStoreText";

type Status =
	| { kind: "idle" | "submitting" | "preview" }
	| { kind: "error"; message: string };

/** Resposta de POST /api/loja/checkout (ver a rota). */
type CheckoutResponse =
	| { kind: "redirect"; url: string }
	| { kind: "preview" }
	| { kind: "unavailable"; shortages: Shortage[] }
	| { error: string };

const fieldClassName =
	"w-full bg-muted border border-border px-4 py-3 text-foreground focus:border-primary";

/**
 * Última etapa no site: o contato. O servidor confere o estoque e cria o
 * pedido, e o cliente segue para o checkout hospedado da Nuvemshop, onde
 * informa endereço, escolhe o frete e paga. Pagamento nunca passa por aqui.
 */
export default function CheckoutForm() {
	const t = useTranslations("store.checkoutPage");
	const tStore = useTranslations("store");
	const { lines, subtotalCents, ready } = useCart();
	const formatPrice = useFormatPrice();
	const text = useLocalize();
	const lineOptions = useLineOptions();
	const [status, setStatus] = useState<Status>({ kind: "idle" });

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (status.kind === "submitting") return;
		const form = new FormData(event.currentTarget);
		setStatus({ kind: "submitting" });

		let response: Response;
		let data: CheckoutResponse;
		try {
			response = await fetch("/api/loja/checkout", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					lines: lines.map(({ productId, variantId, qty }) => ({
						productId,
						variantId,
						qty,
					})),
					contact: {
						firstName: form.get("firstName"),
						lastName: form.get("lastName"),
						email: form.get("email"),
						phone: form.get("phone"),
					},
				}),
			});
			data = await response.json();
		} catch {
			setStatus({ kind: "error", message: t("errors.network") });
			return;
		}

		if ("kind" in data && data.kind === "redirect") {
			// Segue em "submitting" até o navegador sair para o checkout hospedado.
			window.location.assign(data.url);
		} else if ("kind" in data && data.kind === "preview") {
			setStatus({ kind: "preview" });
		} else if ("kind" in data && data.kind === "unavailable") {
			dispatchCart({ type: "applyShortages", shortages: data.shortages });
			setStatus({ kind: "error", message: t("errors.unavailable") });
		} else if ("error" in data && data.error === "invalid_contact") {
			setStatus({ kind: "error", message: t("errors.contact") });
		} else {
			setStatus({ kind: "error", message: t("errors.generic") });
		}
	}

	return (
		<section className="container mx-auto px-4 py-12">
			<Link
				href="/loja"
				className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors mb-8"
			>
				<ArrowLeft className="w-4 h-4" aria-hidden="true" />
				{tStore("backToStore")}
			</Link>
			<h1 className="heading-section text-primary-foreground mb-10">
				{t("title")}
			</h1>

			{status.kind === "error" && (
				<p
					role="alert"
					className="mb-8 border border-destructive bg-destructive/10 px-4 py-3 text-foreground"
				>
					{status.message}
				</p>
			)}

			{!ready ? null : lines.length === 0 ? (
				<p className="text-muted-foreground">{t("empty")}</p>
			) : (
				<form
					onSubmit={submit}
					className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16"
				>
					<fieldset className="space-y-5">
						<legend className="font-heading font-bold text-xl text-primary-foreground mb-5">
							{t("contact")}
						</legend>
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
							<label className="block">
								<span className="mb-2 block text-sm font-semibold">
									{t("firstName")}
								</span>
								<input
									name="firstName"
									autoComplete="given-name"
									required
									maxLength={MAX_NAME_LENGTH}
									className={fieldClassName}
								/>
							</label>
							<label className="block">
								<span className="mb-2 block text-sm font-semibold">
									{t("lastName")}
								</span>
								<input
									name="lastName"
									autoComplete="family-name"
									required
									maxLength={MAX_NAME_LENGTH}
									className={fieldClassName}
								/>
							</label>
						</div>
						<label className="block">
							<span className="mb-2 block text-sm font-semibold">
								{t("email")}
							</span>
							<input
								name="email"
								type="email"
								autoComplete="email"
								required
								maxLength={MAX_EMAIL_LENGTH}
								className={fieldClassName}
							/>
						</label>
						<label className="block">
							<span className="mb-2 block text-sm font-semibold">
								{t("phone")}
							</span>
							<input
								name="phone"
								type="tel"
								autoComplete="tel"
								maxLength={MAX_PHONE_LENGTH}
								className={fieldClassName}
							/>
						</label>
						<p className="text-sm text-muted-foreground">{t("contactHelp")}</p>
					</fieldset>

					<div>
						<h2 className="font-heading font-bold text-xl text-primary-foreground mb-5">
							{t("summary")}
						</h2>
						<ul className="divide-y divide-border border border-border">
							{lines.map((line) => (
								<li
									key={line.variantId}
									className="flex justify-between gap-4 px-4 py-3"
								>
									<span>
										{line.qty} × {text(line.name)}
										{line.options.length > 0 && (
											<span className="block text-sm text-muted-foreground">
												{lineOptions(line)}
											</span>
										)}
									</span>
									<span className="whitespace-nowrap font-semibold">
										{formatPrice(line.priceCents * line.qty)}
									</span>
								</li>
							))}
							<li className="flex justify-between gap-4 px-4 py-3 text-muted-foreground">
								<span>{t("shipping")}</span>
								<span>{t("shippingValue")}</span>
							</li>
							<li className="flex justify-between gap-4 px-4 py-4 font-heading text-lg font-bold">
								<span>{t("subtotal")}</span>
								<span className="text-primary">
									{formatPrice(subtotalCents)}
								</span>
							</li>
						</ul>

						{status.kind === "preview" && (
							<p
								role="status"
								className="mt-6 border border-primary/30 bg-primary/10 px-4 py-3 text-foreground"
							>
								{t("preview")}
							</p>
						)}

						<button
							type="submit"
							disabled={status.kind === "submitting"}
							className="mt-6 w-full py-4 bg-primary text-primary-foreground font-heading font-bold uppercase tracking-wider hover:bg-primary/90 transition-colors disabled:opacity-60"
						>
							{status.kind === "submitting" ? t("submitting") : t("submit")}
						</button>
						<p className="mt-3 flex items-center justify-center gap-2 text-xs text-muted-foreground">
							<Lock className="w-3 h-3" aria-hidden="true" />
							{t("secure")}
						</p>
					</div>
				</form>
			)}
		</section>
	);
}
