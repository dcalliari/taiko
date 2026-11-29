"use client";

import {
	type ComponentProps,
	createContext,
	type ReactNode,
	startTransition,
	use,
	useActionState,
	useEffect,
	useRef,
} from "react";
import { cn } from "@/lib/utils";

/** O que uma ação de formulário devolve. Os textos já vêm no idioma da pessoa. */
export type FormState = { error?: string; message?: string } | null;

export type FormAction = (
	state: FormState,
	formData: FormData,
) => Promise<FormState>;

const PendingContext = createContext(false);

interface ActionFormProps {
	action: FormAction;
	children: ReactNode;
	className?: string;
	/** Limpa os campos quando a ação termina com mensagem de sucesso. */
	resetOnSuccess?: boolean;
}

/**
 * Formulário ligado a uma ação do servidor, com o erro ou a confirmação
 * anunciados logo abaixo dos campos. Sem JavaScript continua funcionando como
 * um formulário comum.
 */
export function ActionForm({
	action,
	children,
	className,
	resetOnSuccess = false,
}: ActionFormProps) {
	const [state, formAction, pending] = useActionState(action, null);
	const formRef = useRef<HTMLFormElement>(null);

	useEffect(() => {
		if (resetOnSuccess && state?.message) {
			formRef.current?.reset();
		}
	}, [resetOnSuccess, state]);

	return (
		<form
			ref={formRef}
			action={formAction}
			className={className}
			// O envio padrão de uma ação limpa os campos ao terminar, até quando
			// ela devolve erro. Disparando a ação à mão, o que a pessoa digitou
			// fica no lugar para ser corrigido.
			onSubmit={(event) => {
				event.preventDefault();
				const submitter = (event.nativeEvent as SubmitEvent).submitter;
				const formData = new FormData(event.currentTarget, submitter);
				startTransition(() => formAction(formData));
			}}
		>
			<PendingContext value={pending}>{children}</PendingContext>
			{state?.error && (
				<p role="alert" className="mt-3 text-sm text-destructive">
					{state.error}
				</p>
			)}
			{state?.message && (
				<p role="status" className="mt-3 text-sm text-secondary">
					{state.message}
				</p>
			)}
		</form>
	);
}

/** Botão de envio de um `ActionForm`: fica desabilitado enquanto a ação roda. */
export function SubmitButton({
	className,
	children,
	...props
}: ComponentProps<"button">) {
	const pending = use(PendingContext);

	return (
		<button
			type="submit"
			disabled={pending}
			aria-busy={pending}
			className={cn(className)}
			{...props}
		>
			{children}
		</button>
	);
}
