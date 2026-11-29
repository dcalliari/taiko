// Classes compartilhadas pelas telas da área, no mesmo desenho do site:
// botões retos em caixa alta, superfícies escuras e o vermelho como destaque.

const buttonBase =
	"inline-flex items-center justify-center gap-2 px-5 py-2.5 font-heading font-bold uppercase tracking-wider text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-60";

export const buttonPrimary = `${buttonBase} bg-primary text-primary-foreground hover:bg-primary/90`;

export const buttonOutline = `${buttonBase} border border-border text-foreground hover:bg-foreground/10`;

export const buttonDanger = `${buttonBase} border border-destructive text-destructive hover:bg-destructive/10`;

/** Ação secundária dentro de listas e tabelas. */
export const linkButton =
	"text-sm font-semibold text-primary underline-offset-4 hover:underline disabled:opacity-60";

/** Link sozinho na linha, como um caminho de volta. */
export const textLink = "text-primary underline-offset-4 hover:underline";

/**
 * Link no meio de uma frase. Sublinhado sempre: só a cor não o distingue do
 * texto ao redor (WCAG 1.4.1).
 */
export const inlineLink = "text-primary underline underline-offset-4";

export const inputClass =
	"w-full border border-border bg-background px-3 py-2 text-foreground placeholder:text-muted-foreground";

export const labelClass = "mb-1 block text-sm font-semibold text-foreground";

export const hintClass = "mt-1 text-xs text-muted-foreground";

export const cardClass =
	"rounded-lg border border-border bg-foreground/[0.03] p-5";

export const eyebrowClass =
	"inline-block font-heading text-xs font-semibold uppercase tracking-widest text-primary";

export const sectionTitleClass =
	"font-heading text-lg font-bold uppercase tracking-wide text-foreground";

const badgeBase =
	"inline-block whitespace-nowrap px-2 py-0.5 font-heading text-[0.65rem] font-bold uppercase tracking-wider";

export const badge = {
	success: `${badgeBase} bg-secondary text-secondary-foreground`,
	warning: `${badgeBase} bg-kodon-gold text-kodon-black`,
	danger: `${badgeBase} bg-primary text-primary-foreground`,
	neutral: `${badgeBase} border border-border text-muted-foreground`,
};
