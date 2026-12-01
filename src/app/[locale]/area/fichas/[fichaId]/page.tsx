import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { markProgressAction } from "@/actions/ficharios";
import { goTo } from "@/actions/support";
import { FichaContentView } from "@/components/area/FichaContentView";
import { PageHeader } from "@/components/area/primitives";
import {
	buttonOutline,
	buttonPrimary,
	sectionTitleClass,
	textLink,
} from "@/components/area/styles";
import { db } from "@/db";
import { Link } from "@/i18n/navigation";
import { InvalidInputError } from "@/lib/area/errors";
import { getPublishedFicha, type PublishedFicha } from "@/lib/area/fichas";
import { loadOrNotFound } from "@/lib/area/pages";
import { PROGRESS_MARKS } from "@/lib/area/progress";
import { requireActor } from "@/lib/auth/session";

type Props = PageProps<"/[locale]/area/fichas/[fichaId]">;

async function loadFicha(fichaId: string): Promise<PublishedFicha> {
	const actor = await requireActor();
	try {
		return await loadOrNotFound(getPublishedFicha(db, actor, fichaId));
	} catch (error) {
		// Quem gerencia chega a uma ficha que ainda não tem versão publicada: o
		// lugar dela é o editor.
		if (error instanceof InvalidInputError) {
			return goTo(`/area/fichas/${fichaId}/editar`);
		}
		throw error;
	}
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	return { title: (await loadFicha((await params).fichaId)).title };
}

export default async function FichaPage({ params }: Props) {
	const { fichaId } = await params;
	const ficha = await loadFicha(fichaId);
	const t = await getTranslations("area");
	const format = await getFormatter();
	const currentMark = ficha.progress ?? "nao_iniciada";

	return (
		<>
			<p className="mb-2 text-sm">
				<Link href={`/area/ficharios/${ficha.ficharioId}`} className={textLink}>
					{ficha.ficharioTitle}
				</Link>
			</p>
			<PageHeader
				label={t("fichario.fichasTitle")}
				title={ficha.title}
				description={t("ficha.version", {
					number: ficha.version,
					date: format.dateTime(ficha.publishedAt, { dateStyle: "medium" }),
				})}
			>
				{ficha.manageable && (
					<Link
						href={`/area/fichas/${ficha.id}/editar`}
						className={buttonOutline}
					>
						{t("ficha.edit")}
					</Link>
				)}
			</PageHeader>

			<FichaContentView content={ficha.content} />

			{ficha.canTrackProgress && (
				<section className="mt-8">
					<h2 className={`${sectionTitleClass} mb-3`}>
						{t("ficha.progressTitle")}
					</h2>
					<div className="flex flex-wrap gap-2">
						{PROGRESS_MARKS.map((mark) => (
							<form
								key={mark}
								action={markProgressAction.bind(null, ficha.id, mark)}
							>
								<button
									type="submit"
									aria-pressed={currentMark === mark}
									className={
										currentMark === mark ? buttonPrimary : buttonOutline
									}
								>
									{t(`ficha.progress.${mark}`)}
								</button>
							</form>
						))}
					</div>
				</section>
			)}
		</>
	);
}
