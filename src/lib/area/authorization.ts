import type { Role } from "./roles";

/**
 * Regras de acesso da área autenticada, como funções puras.
 *
 * Cada regra recebe quem age e os fatos de que precisa sobre o recurso, já
 * carregados por quem chama, e responde sim ou não. Nada aqui toca banco,
 * sessão ou requisição: a matriz inteira é testável isolada e este é o único
 * lugar para ler ou mudar quem pode o quê.
 *
 * O modelo em um parágrafo: o admin pode tudo. A turma é do instrutor que a
 * criou. O fichário é do seu dono, mas a biblioteca é compartilhada: qualquer
 * instrutor lê a versão publicada de qualquer ficha, copia e publica o
 * fichário nas próprias turmas. O aluno só chega a um fichário por uma turma
 * em que está matriculado.
 */

export type Actor = {
	id: string;
	role: Role;
};

type TurmaFacts = { instructorId: string };
type InviteFacts = { email: string | null };
type FicharioFacts = { ownerId: string };

function isAdmin(actor: Actor): boolean {
	return actor.role === "admin";
}

/** Instrutores e admins: quem monta e publica material. */
export function isStaff(actor: Actor): boolean {
	return actor.role === "instrutor" || actor.role === "admin";
}

// Usuários e papéis

export function canManageUsers(actor: Actor): boolean {
	return isAdmin(actor);
}

/**
 * Ninguém muda o próprio papel nem bloqueia a própria conta. Além de evitar um
 * bloqueio acidental, isso garante que sempre exista um admin: o último só
 * pode ser rebaixado por outro admin.
 */
export function canChangeUserAccess(
	actor: Actor,
	target: { id: string },
): boolean {
	return isAdmin(actor) && actor.id !== target.id;
}

// Turmas

export function canCreateTurma(actor: Actor): boolean {
	return isStaff(actor);
}

/**
 * Ser o dono no registro não basta: um instrutor rebaixado a aluno mantém as
 * linhas, mas perde o controle sobre elas na hora.
 */
export function canManageTurma(actor: Actor, turma: TurmaFacts): boolean {
	if (isAdmin(actor)) return true;
	return actor.role === "instrutor" && turma.instructorId === actor.id;
}

export function canViewTurma(
	actor: Actor,
	turma: TurmaFacts,
	facts: { enrolled: boolean },
): boolean {
	return facts.enrolled || canManageTurma(actor, turma);
}

/**
 * O token do convite é a credencial: qualquer usuário logado que tenha um
 * válido pode se matricular. A exceção é o instrutor da própria turma, que já
 * a conduz.
 */
export function canAcceptInvite(actor: Actor, turma: TurmaFacts): boolean {
	return turma.instructorId !== actor.id;
}

/**
 * O convite por e-mail é de quem o recebeu: além do token, a conta precisa ter
 * o endereço convidado. O convite por link não tem destinatário.
 */
export function isInviteAddressee(
	invite: InviteFacts,
	account: { email: string },
): boolean {
	return (
		invite.email === null ||
		invite.email.toLowerCase() === account.email.toLowerCase()
	);
}

export function canLeaveTurma(facts: { enrolled: boolean }): boolean {
	return facts.enrolled;
}

// Fichários e fichas

export function canCreateFichario(actor: Actor): boolean {
	return isStaff(actor);
}

/** Edição, organização, rascunhos e histórico de versões. */
export function canManageFichario(
	actor: Actor,
	fichario: FicharioFacts,
): boolean {
	if (isAdmin(actor)) return true;
	return actor.role === "instrutor" && fichario.ownerId === actor.id;
}

/** Navegar por todos os fichários do grupo, na forma publicada. */
export function canBrowseLibrary(actor: Actor): boolean {
	return isStaff(actor);
}

/**
 * `publishedToActor`: o fichário está publicado em pelo menos uma turma em que
 * quem age está matriculado.
 */
export function canViewFichario(
	actor: Actor,
	fichario: FicharioFacts,
	facts: { publishedToActor: boolean },
): boolean {
	return (
		facts.publishedToActor ||
		canBrowseLibrary(actor) ||
		canManageFichario(actor, fichario)
	);
}

/**
 * Rascunho é privado de quem gerencia o fichário. Todos os outros, inclusive
 * os demais instrutores, só veem uma ficha que tenha versão publicada.
 */
export function canViewFicha(
	actor: Actor,
	fichario: FicharioFacts,
	facts: { publishedToActor: boolean; hasPublishedVersion: boolean },
): boolean {
	if (canManageFichario(actor, fichario)) return true;
	return facts.hasPublishedVersion && canViewFichario(actor, fichario, facts);
}

/**
 * Publicar é uma decisão sobre a turma: exige o controle da turma e nada além
 * de leitura do fichário.
 */
export function canPublishFicharioToTurma(
	actor: Actor,
	turma: TurmaFacts,
): boolean {
	return canBrowseLibrary(actor) && canManageTurma(actor, turma);
}

/** Qualquer um dos lados retira: quem conduz a turma ou o dono do material. */
export function canUnpublishFicharioFromTurma(
	actor: Actor,
	fichario: FicharioFacts,
	turma: TurmaFacts,
): boolean {
	return canManageTurma(actor, turma) || canManageFichario(actor, fichario);
}

// Progresso

/**
 * O progresso pertence à matrícula, não ao papel: um instrutor matriculado na
 * turma de um colega marca progresso como qualquer aluno, e ninguém marca
 * progresso em material que não foi publicado para si.
 */
export function canTrackProgress(facts: {
	publishedToActor: boolean;
	hasPublishedVersion: boolean;
}): boolean {
	return facts.publishedToActor && facts.hasPublishedVersion;
}

export function canViewTurmaProgress(actor: Actor, turma: TurmaFacts): boolean {
	return canManageTurma(actor, turma);
}
