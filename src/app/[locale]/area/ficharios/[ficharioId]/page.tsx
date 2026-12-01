import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import {
	createFichaAction,
	deleteFichaAction,
	deleteFicharioAction,
	duplicateFichaAction,
	moveFichaAction,
	shiftFichaAction,
	updateFicharioAction,
} from "@/actions/ficharios";
import {
	publishFicharioAction,
	unpublishFicharioAction,
} from "@/actions/turmas";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import { ConfirmButton } from "@/components/area/ConfirmButton";
import {
	Field,
	PageHeader,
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
import { canBrowseLibrary } from "@/lib/area/authorization";
import { FICHA_TEMPLATES } from "@/lib/area/ficha-templates";
import {
	type FicharioFicha,
	getFichario,
	listFicharioPublications,
	listFicharios,
} from "@/lib/area/ficharios";
import { loadOrNotFound } from "@/lib/area/pages";
import { requireActor } from "@/lib/auth/session";

type Props = PageProps<"/[locale]/area/ficharios/[ficharioId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const actor = await requireActor();
	const { ficharioId } = await params;
	const fichario = await loadOrNotFound(getFichario(db, actor, ficharioId));
	return { title: fichario.title };
}

const progressBadge = {
	praticando: badge.warning,
	aprendida: badge.success,
};

export default async function FicharioPage({ params }: Props) {
	const actor = await requireActor();
	const { ficharioId } = await params;
	const fichario = await loadOrNotFound(getFichario(db, actor, ficharioId));
	const t = await getTranslations("area");
	const staff = canBrowseLibrary(actor);
	const [library, publications] = staff
		? await Promise.all([
				listFicharios(db, actor),
				listFicharioPublications(db, actor, ficharioId),
			])
		: [[], []];
	// Destinos possíveis de uma cópia ou de uma mudança: os fichários que quem
	// age gerencia.
	const ownFicharios = library.filter((item) => item.manageable);
	const moveTargets = ownFicharios.filter((item) => item.id !== ficharioId);

	function statusBadges(ficha: FicharioFicha) {
		return (
			<>
				{ficha.currentVersion === 0 ? (
					<span className={badge.neutral}>{t("fichario.draft")}</span>
				) : (
					fichario.manageable && (
						<span className={badge.success}>
							{t("fichario.version", { number: ficha.currentVersion })}
						</span>
					)
				)}
				{ficha.currentVersion > 0 && ficha.hasUnpublishedChanges && (
					<span className={badge.warning}>
						{t("fichario.unpublishedChanges")}
					</span>
				)}
				{ficha.progress && (
					<span className={progressBadge[ficha.progress]}>
						{t(`ficha.progress.${ficha.progress}`)}
					</span>
				)}
			</>
		);
	}

	return (
		<>
			<PageHeader
				label={t("fichario.label")}
				title={fichario.title}
				description={fichario.description}
			/>
			<p className="-mt-4 mb-8 text-sm text-muted-foreground">
				{t("common.by", { name: fichario.ownerName })}
			</p>

			<Section title={t("fichario.fichasTitle")}>
				{fichario.fichas.length === 0 ? (
					<p className="text-muted-foreground">
						{fichario.manageable
							? t("fichario.fichasEmpty")
							: t("fichario.fichasEmptyReader")}
					</p>
				) : (
					<ol className="space-y-3">
						{fichario.fichas.map((ficha, index) => (
							<li key={ficha.id} className={cardClass}>
								<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
									<Link
										href={
											fichario.manageable
												? `/area/fichas/${ficha.id}/editar`
												: `/area/fichas/${ficha.id}`
										}
										className="min-w-0 flex-1 break-words font-heading text-lg font-bold hover:text-primary"
									>
										{ficha.title}
									</Link>
									<div className="flex flex-wrap items-center gap-2">
										{statusBadges(ficha)}
									</div>
								</div>

								{fichario.manageable && (
									<div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
										{ficha.currentVersion > 0 && (
											<Link
												href={`/area/fichas/${ficha.id}`}
												className={linkButton}
											>
												{t("ficha.viewPublished")}
											</Link>
										)}
										<form
											action={shiftFichaAction.bind(
												null,
												ficharioId,
												ficha.id,
												"up",
											)}
										>
											<button
												type="submit"
												className={linkButton}
												disabled={index === 0}
												aria-label={t("fichario.moveUpLabel", {
													title: ficha.title,
												})}
											>
												{t("fichario.moveUp")}
											</button>
										</form>
										<form
											action={shiftFichaAction.bind(
												null,
												ficharioId,
												ficha.id,
												"down",
											)}
										>
											<button
												type="submit"
												className={linkButton}
												disabled={index === fichario.fichas.length - 1}
												aria-label={t("fichario.moveDownLabel", {
													title: ficha.title,
												})}
											>
												{t("fichario.moveDown")}
											</button>
										</form>
										<form action={deleteFichaAction.bind(null, ficha.id)}>
											<ConfirmButton
												className={linkButton}
												aria-label={t("fichario.deleteFichaLabel", {
													title: ficha.title,
												})}
												confirmMessage={t("fichario.deleteFichaPrompt", {
													title: ficha.title,
												})}
											>
												{t("fichario.deleteFicha")}
											</ConfirmButton>
										</form>
									</div>
								)}

								{staff && (
									<details className="mt-3">
										<summary className="cursor-pointer text-sm font-semibold text-primary">
											{t("fichario.organize")}
										</summary>
										{ownFicharios.length === 0 ? (
											<p className="mt-3 text-sm text-muted-foreground">
												{t("fichario.noOwnFichario")}
											</p>
										) : (
											<div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
												<ActionForm
													action={duplicateFichaAction.bind(null, ficha.id)}
													className="space-y-3"
												>
													<Field
														label={t("fichario.duplicateTitle")}
														name="title"
														defaultValue={t("fichario.copyOf", {
															title: ficha.title,
														})}
														maxLength={200}
														required
													/>
													<SelectField
														label={t("fichario.duplicateTo")}
														name="targetFicharioId"
														defaultValue={
															fichario.manageable ? ficharioId : undefined
														}
														required
													>
														{ownFicharios.map((item) => (
															<option key={item.id} value={item.id}>
																{item.title}
															</option>
														))}
													</SelectField>
													<SubmitButton
														className={buttonOutline}
														aria-label={t("fichario.duplicateLabel", {
															title: ficha.title,
														})}
													>
														{t("fichario.duplicate")}
													</SubmitButton>
												</ActionForm>

												{fichario.manageable && moveTargets.length > 0 && (
													<ActionForm
														action={moveFichaAction.bind(null, ficha.id)}
														className="space-y-3"
													>
														<SelectField
															label={t("fichario.moveTo")}
															name="targetFicharioId"
															required
														>
															{moveTargets.map((item) => (
																<option key={item.id} value={item.id}>
																	{item.title}
																</option>
															))}
														</SelectField>
														<SubmitButton
															className={buttonOutline}
															aria-label={t("fichario.moveLabel", {
																title: ficha.title,
															})}
														>
															{t("fichario.move")}
														</SubmitButton>
													</ActionForm>
												)}
											</div>
										)}
									</details>
								)}
							</li>
						))}
					</ol>
				)}
			</Section>

			{fichario.manageable && (
				<Section title={t("fichario.newFicha")}>
					<ActionForm
						action={createFichaAction.bind(null, ficharioId)}
						className={`${cardClass} flex max-w-xl flex-wrap items-end gap-3`}
					>
						<Field
							label={t("common.title")}
							name="title"
							maxLength={200}
							required
							className="min-w-0 flex-1"
						/>
						<SelectField
							label={t("fichario.template")}
							name="template"
							defaultValue="blank"
						>
							{FICHA_TEMPLATES.map((template) => (
								<option key={template} value={template}>
									{t(`fichario.templates.${template}`)}
								</option>
							))}
						</SelectField>
						<SubmitButton className={buttonPrimary}>
							{t("fichario.createFicha")}
						</SubmitButton>
					</ActionForm>
				</Section>
			)}

			{staff && (
				<Section title={t("fichario.publicationsTitle")}>
					{publications.length === 0 ? (
						<p className="text-muted-foreground">
							{t("fichario.publicationsEmpty")}
						</p>
					) : (
						<ul className="divide-y divide-border border-y border-border">
							{publications.map((publication) => (
								<li
									key={publication.turmaId}
									className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
								>
									<div className="min-w-0">
										<span className="block break-words font-semibold">
											{publication.turmaName}
										</span>
										<span className="block text-sm text-muted-foreground">
											{t("fichario.turmaOf", {
												name: publication.instructorName,
											})}
										</span>
									</div>
									<div className="flex items-center gap-4">
										<span
											className={
												publication.published ? badge.success : badge.neutral
											}
										>
											{publication.published
												? t("fichario.published")
												: t("fichario.notPublished")}
										</span>
										{publication.published ? (
											<form
												action={unpublishFicharioAction.bind(
													null,
													ficharioId,
													publication.turmaId,
												)}
											>
												<button
													type="submit"
													className={linkButton}
													aria-label={t("fichario.unpublishFrom", {
														turma: publication.turmaName,
													})}
												>
													{t("turma.unpublish")}
												</button>
											</form>
										) : (
											<form
												action={publishFicharioAction.bind(
													null,
													ficharioId,
													publication.turmaId,
												)}
											>
												<button
													type="submit"
													className={linkButton}
													aria-label={t("fichario.publishIn", {
														turma: publication.turmaName,
													})}
												>
													{t("turma.publish")}
												</button>
											</form>
										)}
									</div>
								</li>
							))}
						</ul>
					)}
				</Section>
			)}

			{fichario.manageable && (
				<>
					<Section title={t("fichario.editTitle")}>
						<ActionForm
							action={updateFicharioAction.bind(null, ficharioId)}
							className={`${cardClass} max-w-xl space-y-4`}
						>
							<Field
								label={t("common.title")}
								name="title"
								defaultValue={fichario.title}
								maxLength={160}
								required
							/>
							<TextAreaField
								label={`${t("common.description")} (${t("common.optional")})`}
								name="description"
								defaultValue={fichario.description ?? ""}
								rows={3}
								maxLength={2000}
							/>
							<SubmitButton className={buttonPrimary}>
								{t("common.save")}
							</SubmitButton>
						</ActionForm>
					</Section>

					<Section title={t("fichario.deleteTitle")}>
						<div className={`${cardClass} max-w-xl`}>
							<p className="mb-4 text-sm text-muted-foreground">
								{t("fichario.deleteWarning")}
							</p>
							<form action={deleteFicharioAction.bind(null, ficharioId)}>
								<ConfirmButton
									className={buttonDanger}
									confirmMessage={t("fichario.deletePrompt", {
										title: fichario.title,
									})}
								>
									{t("fichario.deleteConfirm")}
								</ConfirmButton>
							</form>
						</div>
					</Section>
				</>
			)}
		</>
	);
}
