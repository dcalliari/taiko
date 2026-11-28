"use client";

import { useTranslations } from "next-intl";
import type { UIProduct } from "@/lib/storefront/catalogAdapter";
import {
	chooseValue,
	isValueAvailable,
	type Selection,
} from "@/lib/storefront/variants";
import { useLocalize } from "./useStoreText";

interface VariantPickerProps {
	product: UIProduct;
	selection: Selection;
	onChange: (selection: Selection) => void;
}

/**
 * Um grupo de botões por opção do produto (tamanho, cor...). Valor sem
 * nenhuma variação à venda fica desabilitado; escolher um valor ajusta as
 * outras opções para uma combinação que pode ser comprada.
 */
export default function VariantPicker({
	product,
	selection,
	onChange,
}: VariantPickerProps) {
	const t = useTranslations("store");
	const text = useLocalize();

	return (
		<div className="space-y-5">
			{product.options.map((option, optionIndex) => {
				const name = text(option.name);
				return (
					<fieldset key={name}>
						<legend className="block text-sm font-semibold text-primary-foreground mb-3">
							{name}
						</legend>
						<div className="flex flex-wrap gap-2">
							{option.values.map((value) => {
								const selected = selection[optionIndex] === value.key;
								const available = isValueAvailable(
									product,
									optionIndex,
									value.key,
								);
								return (
									<button
										key={value.key}
										type="button"
										onClick={() =>
											onChange(
												chooseValue(product, selection, optionIndex, value.key),
											)
										}
										disabled={!available}
										aria-pressed={selected}
										title={available ? undefined : t("soldOut")}
										className={`px-4 py-2 border-2 font-semibold transition-colors disabled:opacity-40 disabled:line-through disabled:cursor-not-allowed ${
											selected
												? "border-primary bg-primary text-primary-foreground"
												: "border-border text-muted-foreground enabled:hover:border-primary"
										}`}
									>
										{text(value.label)}
									</button>
								);
							})}
						</div>
					</fieldset>
				);
			})}
		</div>
	);
}
