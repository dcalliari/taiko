"use client";

import { useActionState, useId } from "react";
import type { InviteLinkState } from "@/actions/turmas";
import { CopyButton } from "./CopyButton";
import { buttonPrimary, inputClass, linkButton } from "./styles";

interface InviteLinkFormProps {
	action: (
		state: InviteLinkState,
		formData: FormData,
	) => Promise<InviteLinkState>;
	labels: {
		create: string;
		ready: string;
		field: string;
		copy: string;
		copied: string;
	};
}

/** Gera o convite por link e o mostra para cópia: ele não volta a aparecer. */
export function InviteLinkForm({ action, labels }: InviteLinkFormProps) {
	const [state, formAction, pending] = useActionState(action, null);
	const fieldId = useId();

	return (
		<form action={formAction}>
			<button
				type="submit"
				disabled={pending}
				aria-busy={pending}
				className={buttonPrimary}
			>
				{labels.create}
			</button>
			{state?.error && (
				<p role="alert" className="mt-3 text-sm text-destructive">
					{state.error}
				</p>
			)}
			{state?.link && (
				<div className="mt-4">
					<p role="status" className="mb-2 text-sm text-secondary">
						{labels.ready}
					</p>
					<label htmlFor={fieldId} className="sr-only">
						{labels.field}
					</label>
					<input
						id={fieldId}
						readOnly
						value={state.link}
						onFocus={(event) => event.currentTarget.select()}
						className={`${inputClass} text-sm`}
					/>
					<CopyButton
						value={state.link}
						label={labels.copy}
						copiedLabel={labels.copied}
						className={`${linkButton} mt-2`}
					/>
				</div>
			)}
		</form>
	);
}
