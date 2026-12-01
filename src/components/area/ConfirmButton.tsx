"use client";

import type { ComponentProps } from "react";

interface ConfirmButtonProps extends ComponentProps<"button"> {
	/** A pergunta feita antes de enviar o formulário. */
	confirmMessage: string;
}

/**
 * Botão de envio para ações que não têm volta: pergunta antes, e só envia o
 * formulário se a pessoa confirmar.
 */
export function ConfirmButton({
	confirmMessage,
	children,
	...props
}: ConfirmButtonProps) {
	return (
		<button
			type="submit"
			{...props}
			onClick={(event) => {
				if (!window.confirm(confirmMessage)) event.preventDefault();
			}}
		>
			{children}
		</button>
	);
}
