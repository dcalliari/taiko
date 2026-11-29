"use client";

import { useState } from "react";

interface CopyButtonProps {
	value: string;
	label: string;
	copiedLabel: string;
	className?: string;
}

export function CopyButton({
	value,
	label,
	copiedLabel,
	className,
}: CopyButtonProps) {
	const [copied, setCopied] = useState(false);

	return (
		<button
			type="button"
			className={className}
			onClick={async () => {
				await navigator.clipboard.writeText(value);
				setCopied(true);
			}}
		>
			<span aria-live="polite">{copied ? copiedLabel : label}</span>
		</button>
	);
}
