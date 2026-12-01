import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import {
	createLinkInviteAction,
	deleteTurmaAction,
	leaveTurmaAction,
	publishChosenFicharioAction,
	removeStudentAction,
	revokeInviteAction,
	sendEmailInvitesAction,
	unpublishFicharioAction,
	updateTurmaAction,
} from "@/actions/turmas";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import { ConfirmButton } from "@/components/area/ConfirmButton";
import { InviteLinkForm } from "@/components/area/InviteLinkForm";
import {
	Field,
	PageHeader,
	ScrollRegion,
	Section,
	SelectField,
	TextAreaField,
} from "@/components/area/primitives";
import {
	badge,
	buttonDanger,
	buttonOutline,
	buttonPrimary,
	cardClass,
	linkButton,
} from "@/components/area/styles";
import { db } from "@/db";
import { Link } from "@/i18n/navigation";
import { listFicharios, listTurmaFicharios } from "@/lib/area/ficharios";
import {
	EMAIL_INVITE_VALID_DAYS,
	type InviteState,
	LINK_INVITE_VALID_DAYS,
	listInvites,
} from "@/lib/area/invites";
import { loadOrNotFound } from "@/lib/area/pages";
import { getTurmaProgress } from "@/lib/area/progress";
import { getTurma, listTurmaStudents } from "@/lib/area/turmas";
import { requireActor } from "@/lib/auth/session";

type Props = PageProps<"/[locale]/area/turmas/[turmaId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const actor = await requireActor();
	const { turmaId } = await params;
	const turma = await loadOrNotFound(getTurma(db, actor, turmaId));
	return { title: turma.name };
}

const inviteBadge: Record<InviteState, string> = {
	valid: badge.success,
	used: badge.neutral,
	expired: badge.neutral,
	revoked: badge.neutral,
};

export default async function TurmaPage({ params }: Props) {
	const actor = await requireActor();
	const { turmaId } = await params;
	const turma = await loadOrNotFound(getTurma(db, actor, turmaId));
	const ficharios = await listTurmaFicharios(db, actor, turmaId);
	const t = await getTranslations("area");

	const ficharioList =
		ficharios.length === 0 ? (
			<p className="text-muted-foreground">{t("turma.fichariosEmpty")}</p>
		) : (
			<ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
				{ficharios.map((fichario) => (
					<li key={fichario.id} className={cardClass}>
						<Link
							href={`/area/ficharios/${fichario.id}`}
							className="break-words font-heading text-lg font-bold hover:text-primary"
						>
							{fichario.title}
						</Link>
						<p className="mt-1 text-sm text-muted-foreground">
							{turma.enrolled
								? t("turma.fichasProgress", {
										learned: fichario.learnedCount,
										total: fichario.publishedCount,
									})
								: t("turma.fichasCount", { count: fichario.publishedCount })}
						</p>
						{turma.enrolled && fichario.publishedCount > 0 && (
							<div className="mt-3 h-1 bg-border" aria-hidden="true">
								<div
									className="h-1 bg-secondary"
									style={{
										width: `${(fichario.learnedCount / fichario.publishedCount) * 100}%`,
									}}
								/>
							</div>
						)}
						{turma.manageable && (
							<form
								action={unpublishFicharioAction.bind(
									null,
									fichario.id,
									turmaId,
								)}
								className="mt-3"
							>
								<button
									type="submit"
									className={linkButton}
									aria-label={t("turma.unpublishLabel", {
										title: fichario.title,
									})}
								>
									{t("turma.unpublish")}
								</button>
							</form>
						)}
					</li>
				))}
			</ul>
		);

	if (!turma.manageable) {
		return (
			<>
				<PageHeader
					label={t("turma.label")}
					title={turma.name}
					description={turma.description}
				>
					<form action={leaveTurmaAction.bind(null, turmaId)}>
						<button type="submit" className={buttonOutline}>
							{t("turma.leave")}
						</button>
					</form>
				</PageHeader>
				<p className="-mt-4 mb-8 text-sm text-muted-foreground">
					{t("turmas.instructor", { name: turma.instructorName })}
				</p>
				<Section title={t("turma.fichariosTitle")}>{ficharioList}</Section>
			</>
		);
	}

	const format = await getFormatter();
	const [students, invites, library, progress] = await Promise.all([
		listTurmaStudents(db, actor, turmaId),
		listInvites(db, actor, turmaId),
		listFicharios(db, actor),
		getTurmaProgress(db, actor, turmaId),
	]);
	const publishedIds = new Set(ficharios.map((fichario) => fichario.id));
	const publishable = library.filter((item) => !publishedIds.has(item.id));
	const marks = new Map(
		progress.marks.map((mark) => [
			`${mark.studentId}:${mark.fichaId}`,
			mark.status,
		]),
	);

	return (
		<>
			<PageHeader
				label={t("turma.label")}
				title={turma.name}
				description={turma.description}
			/>
			<p className="-mt-4 mb-8 text-sm text-muted-foreground">
				{t("turmas.instructor", { name: turma.instructorName })}
			</p>

			<Section title={t("turma.studentsTitle")}>
				{students.length === 0 ? (
					<p className="text-muted-foreground">{t("turma.studentsEmpty")}</p>
				) : (
					<ul className="divide-y divide-border border-y border-border">
						{students.map((student) => (
							<li
								key={student.id}
								className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
							>
								<div className="min-w-0">
									<span className="block break-words font-semibold">
										{student.name}
									</span>
									<span className="block break-all text-sm text-muted-foreground">
										{student.email} ·{" "}
										{t("turma.enrolledAt", {
											date: format.dateTime(student.enrolledAt, {
												dateStyle: "medium",
											}),
										})}
									</span>
								</div>
								<form
									action={removeStudentAction.bind(null, turmaId, student.id)}
								>
									<button
										type="submit"
										className={linkButton}
										aria-label={t("turma.removeLabel", { name: student.name })}
									>
										{t("turma.remove")}
									</button>
								</form>
							</li>
						))}
					</ul>
				)}
			</Section>

			<Section title={t("turma.invitesTitle")}>
				<div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
					<div className={`${cardClass} min-w-0`}>
						<h3 className="font-semibold">{t("turma.linkTitle")}</h3>
						<p className="mb-4 mt-1 text-sm text-muted-foreground">
							{t("turma.linkDescription", { days: LINK_INVITE_VALID_DAYS })}
						</p>
						<InviteLinkForm
							action={createLinkInviteAction.bind(null, turmaId)}
							labels={{
								create: t("turma.createLink"),
								ready: t("turma.linkReady"),
								field: t("turma.linkField"),
								copy: t("common.copy"),
								copied: t("common.copied"),
							}}
						/>
					</div>
					<div className={`${cardClass} min-w-0`}>
						<h3 className="font-semibold">{t("turma.emailTitle")}</h3>
						<p className="mb-4 mt-1 text-sm text-muted-foreground">
							{t("turma.emailDescription", { days: EMAIL_INVITE_VALID_DAYS })}
						</p>
						<ActionForm
							action={sendEmailInvitesAction.bind(null, turmaId)}
							resetOnSuccess
						>
							<TextAreaField
								label={t("turma.emailsField")}
								hint={t("turma.emailsHint")}
								name="emails"
								rows={3}
								required
								className="mb-4"
							/>
							<SubmitButton className={buttonPrimary}>
								{t("turma.sendInvites")}
							</SubmitButton>
						</ActionForm>
					</div>
				</div>

				{invites.length === 0 ? (
					<p className="text-muted-foreground">{t("turma.invitesEmpty")}</p>
				) : (
					<ul className="divide-y divide-border border-y border-border">
						{invites.map((invite) => {
							const target = invite.email ?? t("turma.inviteLink");
							return (
								<li
									key={invite.id}
									className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
								>
									<div className="min-w-0">
										<span className="block break-all font-semibold">
											{target}
										</span>
										<span className="block text-sm text-muted-foreground">
											{t("turma.inviteUses", { count: invite.uses })} ·{" "}
											{t("turma.inviteExpires", {
												date: format.dateTime(invite.expiresAt, {
													dateStyle: "medium",
												}),
											})}
										</span>
									</div>
									<div className="flex items-center gap-4">
										<span className={inviteBadge[invite.state]}>
											{t(`turma.state.${invite.state}`)}
										</span>
										{invite.state === "valid" && (
											<form
												action={revokeInviteAction.bind(
													null,
													turmaId,
													invite.id,
												)}
											>
												<button
													type="submit"
													className={linkButton}
													aria-label={t("turma.revokeLabel", { target })}
												>
													{t("turma.revoke")}
												</button>
											</form>
										)}
									</div>
								</li>
							);
						})}
					</ul>
				)}
			</Section>

			<Section title={t("turma.fichariosTitle")}>
				{ficharioList}
				<div className={`${cardClass} mt-4 max-w-xl`}>
					<h3 className="mb-3 font-semibold">{t("turma.publishTitle")}</h3>
					{publishable.length === 0 ? (
						<p className="text-sm text-muted-foreground">
							{t("turma.publishNone")}
						</p>
					) : (
						<ActionForm
							action={publishChosenFicharioAction.bind(null, turmaId)}
							className="flex flex-wrap items-end gap-3"
						>
							<SelectField
								label={t("turma.publishField")}
								name="ficharioId"
								className="min-w-0 flex-1"
								required
							>
								{publishable.map((item) => (
									<option key={item.id} value={item.id}>
										{item.title} ({item.ownerName})
									</option>
								))}
							</SelectField>
							<SubmitButton className={buttonPrimary}>
								{t("turma.publish")}
							</SubmitButton>
						</ActionForm>
					)}
				</div>
			</Section>

			<Section title={t("turma.progressTitle")}>
				{progress.students.length === 0 || progress.fichas.length === 0 ? (
					<p className="text-muted-foreground">{t("turma.progressEmpty")}</p>
				) : (
					<ScrollRegion label={t("turma.progressTitle")}>
						<table className="w-full min-w-[32rem] border-collapse text-sm">
							<thead>
								<tr className="border-b border-border text-left">
									<th scope="col" className="py-2 pr-4 font-semibold">
										{t("turma.progressStudent")}
									</th>
									{progress.fichas.map((ficha) => (
										<th
											key={ficha.id}
											scope="col"
											className="px-2 py-2 font-semibold"
										>
											{ficha.title}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{progress.students.map((student) => (
									<tr key={student.id} className="border-b border-border">
										<th scope="row" className="py-2 pr-4 text-left font-normal">
											{student.name}
										</th>
										{progress.fichas.map((ficha) => {
											const status =
												marks.get(`${student.id}:${ficha.id}`) ??
												"nao_iniciada";
											return (
												<td key={ficha.id} className="px-2 py-2">
													<span
														className={
															status === "aprendida"
																? badge.success
																: status === "praticando"
																	? badge.warning
																	: badge.neutral
														}
													>
														{t(`ficha.progress.${status}`)}
													</span>
												</td>
											);
										})}
									</tr>
								))}
							</tbody>
						</table>
					</ScrollRegion>
				)}
			</Section>

			<Section title={t("turma.editTitle")}>
				<ActionForm
					action={updateTurmaAction.bind(null, turmaId)}
					className={`${cardClass} max-w-xl space-y-4`}
				>
					<Field
						label={t("common.name")}
						name="name"
						defaultValue={turma.name}
						maxLength={120}
						required
					/>
					<TextAreaField
						label={`${t("common.description")} (${t("common.optional")})`}
						name="description"
						defaultValue={turma.description ?? ""}
						rows={3}
						maxLength={2000}
					/>
					<SubmitButton className={buttonPrimary}>
						{t("common.save")}
					</SubmitButton>
				</ActionForm>
			</Section>

			<Section title={t("turma.deleteTitle")}>
				<div className={`${cardClass} max-w-xl`}>
					<p className="mb-4 text-sm text-muted-foreground">
						{t("turma.deleteWarning")}
					</p>
					<form action={deleteTurmaAction.bind(null, turmaId)}>
						<ConfirmButton
							className={buttonDanger}
							confirmMessage={t("turma.deletePrompt", { name: turma.name })}
						>
							{t("turma.deleteConfirm")}
						</ConfirmButton>
					</form>
				</div>
			</Section>
		</>
	);
}
