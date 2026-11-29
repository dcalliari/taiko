import { type ComponentProps, type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";
import {
	cardClass,
	eyebrowClass,
	hintClass,
	inputClass,
	labelClass,
	sectionTitleClass,
} from "./styles";

interface FieldProps extends ComponentProps<"input"> {
	label: string;
	hint?: string;
}

export function Field({ label, hint, className, ...props }: FieldProps) {
	const id = useId();
	const hintId = useId();

	return (
		<div className={className}>
			<label htmlFor={id} className={labelClass}>
				{label}
			</label>
			<input
				id={id}
				aria-describedby={hint ? hintId : undefined}
				className={inputClass}
				{...props}
			/>
			{hint && (
				<p id={hintId} className={hintClass}>
					{hint}
				</p>
			)}
		</div>
	);
}

interface TextAreaFieldProps extends ComponentProps<"textarea"> {
	label: string;
	hint?: string;
}

export function TextAreaField({
	label,
	hint,
	className,
	...props
}: TextAreaFieldProps) {
	const id = useId();
	const hintId = useId();

	return (
		<div className={className}>
			<label htmlFor={id} className={labelClass}>
				{label}
			</label>
			<textarea
				id={id}
				aria-describedby={hint ? hintId : undefined}
				className={inputClass}
				{...props}
			/>
			{hint && (
				<p id={hintId} className={hintClass}>
					{hint}
				</p>
			)}
		</div>
	);
}

interface SelectFieldProps extends ComponentProps<"select"> {
	label: string;
	/** Rótulo só para leitores de tela, quando o contexto visual já diz o que é. */
	hideLabel?: boolean;
}

export function SelectField({
	label,
	hideLabel = false,
	className,
	children,
	...props
}: SelectFieldProps) {
	const id = useId();

	return (
		<div className={className}>
			<label htmlFor={id} className={hideLabel ? "sr-only" : labelClass}>
				{label}
			</label>
			<select id={id} className={inputClass} {...props}>
				{children}
			</select>
		</div>
	);
}

/** Cartão centralizado das páginas de conta (entrar, cadastro, senha, convite). */
export function AuthShell({
	label,
	title,
	children,
}: {
	label: string;
	title: string;
	children: ReactNode;
}) {
	return (
		<section className="bg-muted px-4 pb-20 pt-32">
			<div className={cn(cardClass, "mx-auto w-full max-w-md")}>
				<span className={eyebrowClass}>{label}</span>
				<h1 className="mb-6 mt-1 font-heading text-2xl font-bold uppercase tracking-wide">
					{title}
				</h1>
				{children}
			</div>
		</section>
	);
}

/** Cabeçalho de uma página da área: rótulo, título e ações à direita. */
export function PageHeader({
	label,
	title,
	description,
	children,
}: {
	label: string;
	title: string;
	description?: string | null;
	children?: ReactNode;
}) {
	return (
		<div className="mb-8 flex flex-wrap items-start justify-between gap-4">
			<div className="min-w-0">
				<span className={eyebrowClass}>{label}</span>
				<h1 className="mt-1 break-words font-heading text-2xl font-black uppercase tracking-wide md:text-3xl">
					{title}
				</h1>
				{description && (
					<p className="mt-2 max-w-2xl text-muted-foreground">{description}</p>
				)}
			</div>
			{children && <div className="flex flex-wrap gap-2">{children}</div>}
		</div>
	);
}

export function Section({
	title,
	children,
	className,
}: {
	title: string;
	children: ReactNode;
	className?: string;
}) {
	const titleId = useId();

	return (
		<section aria-labelledby={titleId} className={cn("mb-10", className)}>
			<h2 id={titleId} className={cn(sectionTitleClass, "mb-4")}>
				{title}
			</h2>
			{children}
		</section>
	);
}

/**
 * Área com rolagem horizontal própria, para tabelas largas no celular.
 * Recebe foco para poder ser rolada pelo teclado.
 */
export function ScrollRegion({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<section
			aria-label={label}
			// biome-ignore lint/a11y/noNoninteractiveTabindex: uma região rolável precisa ser alcançável pelo teclado
			tabIndex={0}
			className="overflow-x-auto"
		>
			{children}
		</section>
	);
}
