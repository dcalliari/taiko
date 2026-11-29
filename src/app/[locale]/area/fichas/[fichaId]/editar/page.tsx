import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { restoreVersionAction, saveFichaAction } from "@/actions/ficharios";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import { FichaContentView } from "@/components/area/FichaContentView";
import { FichaEditor } from "@/components/area/FichaEditor";
import { Field, PageHeader, Section } from "@/components/area/primitives";
import {
	badge,
	buttonOutline,
	buttonPrimary,
	linkButton,
	textLink,
} from "@/components/area/styles";
import { db } from "@/db";
import { Link } from "@/i18n/navigation";
import { contentToSource } from "@/lib/area/ficha-content";
import {
	getFichaForEditing,
	getVersion,
	listVersions,
} from "@/lib/area/fichas";
import { loadOrNotFound } from "@/lib/area/pages";
import { requireActor } from "@/lib/auth/session";

type Props = PageProps<"/[locale]/area/fichas/[fichaId]/editar">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const actor = await requireActor();
	const { fichaId } = await params;
	const ficha = await loadOrNotFound(getFichaForEditing(db, actor, fichaId));
	return { title: ficha.title };
}

export default async function EditFichaPage({ params, searchParams }: Props) {
	const actor = await requireActor();
	const { fichaId } = await params;
	const ficha = await loadOrNotFound(getFichaForEditing(db, actor, fichaId));
	const versions = await listVersions(db, actor, fichaId);
	const t = await getTranslations("area");
	const format = await getFormatter();

	const requested = Number((await searchParams).versao);
	const viewing = versions.some((version) => version.number === requested)
		? await getVersion(db, actor, fichaId, requested)
		: null;

	const source = contentToSource(ficha.draft);
	const nextNumber = ficha.currentVersion + 1;

	return (
		<>
			<p className="mb-2 text-sm">
				<Link href={`/area/ficharios/${ficha.ficharioId}`} className={textLink}>
					{ficha.ficharioTitle}
				</Link>
			</p>
			<PageHeader label={t("ficha.editorLabel")} title={ficha.title}>
				{ficha.currentVersion > 0 && (
					<Link href={`/area/fichas/${ficha.id}`} className={buttonOutline}>
						{t("ficha.viewPublished")}
					</Link>
				)}
			</PageHeader>

			<p className="-mt-4 mb-6">
				<span
					className={
						ficha.hasUnpublishedChanges ? badge.warning : badge.success
					}
				>
					{ficha.currentVersion === 0
						? t("ficha.neverPublished")
						: ficha.hasUnpublishedChanges
							? t("fichario.unpublishedChanges")
							: t("ficha.upToDate")}
				</span>
			</p>

			<ActionForm
				action={saveFichaAction.bind(null, fichaId)}
				className="mb-10"
			>
				{/* A chave refaz o editor quando o rascunho muda no servidor, como ao restaurar uma versão. */}
				<FichaEditor
					key={source}
					initialSource={source}
					labels={{
						source: t("ficha.source"),
						sourceHint: t("ficha.sourceHint"),
						preview: t("ficha.preview"),
						issues: t("errors.source"),
					}}
				/>
				<div className="mt-5 flex flex-wrap items-end gap-3">
					<SubmitButton name="intent" value="save" className={buttonOutline}>
						{t("ficha.saveDraft")}
					</SubmitButton>
					<Field
						label={`${t("ficha.note")} (${t("common.optional")})`}
						name="note"
						maxLength={500}
						className="min-w-0 flex-1"
					/>
					<SubmitButton name="intent" value="publish" className={buttonPrimary}>
						{t("ficha.publish", { number: nextNumber })}
					</SubmitButton>
				</div>
				<p className="mt-2 text-xs text-muted-foreground">
					{t("ficha.publishDescription", { number: nextNumber })}
				</p>
			</ActionForm>

			<Section title={t("ficha.historyTitle")}>
				{versions.length === 0 ? (
					<p className="text-muted-foreground">{t("ficha.historyEmpty")}</p>
				) : (
					<ul className="divide-y divide-border border-y border-border">
						{versions.map((version) => (
							<li
								key={version.number}
								className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
							>
								<div className="min-w-0">
									<span className="block font-semibold">
										{t("ficha.historyItem", {
											number: version.number,
											date: format.dateTime(version.publishedAt, {
												dateStyle: "medium",
											}),
										})}
										{version.authorName && ` · ${version.authorName}`}
									</span>
									{version.note && (
										<span className="block break-words text-sm text-muted-foreground">
											{version.note}
										</span>
									)}
								</div>
								<div className="flex flex-wrap items-center gap-4">
									<Link
										href={{
											pathname: `/area/fichas/${ficha.id}/editar`,
											query: { versao: version.number },
										}}
										className={linkButton}
										aria-label={t("ficha.viewLabel", {
											number: version.number,
										})}
									>
										{t("ficha.view")}
									</Link>
									<form
										action={restoreVersionAction.bind(
											null,
											fichaId,
											version.number,
										)}
									>
										<button
											type="submit"
											className={linkButton}
											aria-label={t("ficha.restoreLabel", {
												number: version.number,
											})}
										>
											{t("ficha.restore")}
										</button>
									</form>
								</div>
							</li>
						))}
					</ul>
				)}
			</Section>

			{viewing && (
				<Section title={t("ficha.viewing", { number: viewing.number })}>
					<FichaContentView content={viewing.content} />
				</Section>
			)}
		</>
	);
}
