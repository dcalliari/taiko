import { notFound } from "next/navigation";
import { AccessDeniedError, NotFoundError } from "./errors";

/**
 * Carrega os dados de uma página. Para quem não pode ver, o recurso
 * simplesmente não existe: acesso negado e inexistente viram o mesmo 404, e a
 * página não confirma que um id é válido.
 */
export async function loadOrNotFound<T>(loading: Promise<T>): Promise<T> {
	try {
		return await loading;
	} catch (error) {
		if (error instanceof NotFoundError || error instanceof AccessDeniedError) {
			notFound();
		}
		throw error;
	}
}
