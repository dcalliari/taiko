/**
 * Erros que as funções de domínio da área lançam. A camada de rotas decide
 * como mostrar cada um; nada aqui conhece HTTP.
 */

export class AreaError extends Error {
	constructor(message: string) {
		super(message);
		this.name = new.target.name;
	}
}

export class NotFoundError extends AreaError {
	readonly resource: string;

	constructor(resource: string) {
		super(`${resource} não encontrado`);
		this.resource = resource;
	}
}

export class AccessDeniedError extends AreaError {
	constructor() {
		super("acesso negado");
	}
}

export type InvalidInputReason =
	| "format"
	| "no_changes"
	| "no_published_version"
	| "fichas_mismatch";

export class InvalidInputError extends AreaError {
	readonly reason: InvalidInputReason;
	/** Caminhos dos campos que falharam, quando a causa é o formato da entrada. */
	readonly fields: string[];

	constructor(reason: InvalidInputReason, fields: string[] = []) {
		super(`entrada inválida: ${reason}`);
		this.reason = reason;
		this.fields = fields;
	}
}

export type InvalidInviteReason = "unknown" | "expired" | "revoked" | "used";

export class InvalidInviteError extends AreaError {
	readonly reason: InvalidInviteReason;

	constructor(reason: InvalidInviteReason) {
		super(`convite inválido: ${reason}`);
		this.reason = reason;
	}
}
