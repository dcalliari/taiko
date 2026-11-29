import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { acceptInviteAction, signOutToInviteAction } from "@/actions/auth";
import { localizedPath } from "@/actions/support";
import { AuthShell } from "@/components/area/primitives";
import { buttonOutline, buttonPrimary } from "@/components/area/styles";
import { db } from "@/db";
import { Link } from "@/i18n/navigation";
import { canAcceptInvite, isInviteAddressee } from "@/lib/area/authorization";
import { lookupInvite } from "@/lib/area/invites";
import { isEnrolled, loadTurma } from "@/lib/area/loaders";
import { getActor } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("invite");
	// O token está na URL: a página não pode ser indexada nem vazar por Referer.
	return {
		title: t("label"),
		robots: { index: false },
		referrer: "no-referrer",
	};
}

export default async function InvitePage({
	params,
}: PageProps<"/[locale]/convite/[token]">) {
	const { token } = await params;
	const t = await getTranslations("invite");
	const invite = await lookupInvite(db, token);

	if (!invite) {
		return (
			<AuthShell label={t("label")} title={t("invalid.title")}>
				<p role="alert" className="text-muted-foreground">
					{t("invalid.unknown")}
				</p>
			</AuthShell>
		);
	}

	const actor = await getActor();
	const turmaLink = (
		<Link
			href={`/area/turmas/${invite.turmaId}`}
			className={`${buttonPrimary} mt-6 w-full`}
		>
			{t("openTurma")}
		</Link>
	);
	const heading = (
		<p className="text-muted-foreground">
			{t("instructor", { name: invite.instructorName })}
		</p>
	);

	if (actor) {
		const turma = await loadTurma(db, invite.turmaId);
		if (!canAcceptInvite(actor, turma)) {
			return (
				<AuthShell label={t("label")} title={invite.turmaName}>
					{heading}
					<p className="mt-3 text-sm text-muted-foreground">{t("ownTurma")}</p>
					{turmaLink}
				</AuthShell>
			);
		}
		// Quem já entrou não precisa de um convite válido para voltar à turma.
		if (await isEnrolled(db, invite.turmaId, actor.id)) {
			return (
				<AuthShell label={t("label")} title={invite.turmaName}>
					{heading}
					{turmaLink}
				</AuthShell>
			);
		}
	}

	if (invite.state !== "valid") {
		return (
			<AuthShell label={t("label")} title={t("invalid.title")}>
				<p role="alert" className="text-muted-foreground">
					{t(`invalid.${invite.state}`)}
				</p>
			</AuthShell>
		);
	}

	if (actor && !isInviteAddressee(invite, actor)) {
		return (
			<AuthShell label={t("label")} title={invite.turmaName}>
				{heading}
				<p role="alert" className="mt-3 text-sm text-muted-foreground">
					{t("wrongAccount")}
				</p>
				<form action={signOutToInviteAction.bind(null, token)} className="mt-6">
					<button type="submit" className={`${buttonOutline} w-full`}>
						{t("switchAccount")}
					</button>
				</form>
			</AuthShell>
		);
	}

	if (actor) {
		return (
			<AuthShell label={t("label")} title={invite.turmaName}>
				{heading}
				<form action={acceptInviteAction.bind(null, token)} className="mt-6">
					<button type="submit" className={`${buttonPrimary} w-full`}>
						{t("join")}
					</button>
				</form>
			</AuthShell>
		);
	}

	const query = {
		next: await localizedPath(`/convite/${encodeURIComponent(token)}`),
	};

	return (
		<AuthShell label={t("label")} title={invite.turmaName}>
			{heading}
			<p className="mt-3 text-sm text-muted-foreground">{t("signedOutHint")}</p>
			<div className="mt-6 flex flex-col gap-3">
				<Link href={{ pathname: "/cadastro", query }} className={buttonPrimary}>
					{t("createAccount")}
				</Link>
				<Link href={{ pathname: "/entrar", query }} className={buttonOutline}>
					{t("haveAccount")}
				</Link>
			</div>
		</AuthShell>
	);
}
