import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createFicharioAction } from "@/actions/ficharios";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import {
	Field,
	PageHeader,
	Section,
	TextAreaField,
} from "@/components/area/primitives";
import { buttonPrimary, cardClass } from "@/components/area/styles";
import { db } from "@/db";
import { Link } from "@/i18n/navigation";
import { canBrowseLibrary } from "@/lib/area/authorization";
import { type FicharioSummary, listFicharios } from "@/lib/area/ficharios";
import { requireActor } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("area.ficharios");
	return { title: t("title") };
}

async function FicharioList({ items }: { items: FicharioSummary[] }) {
	const t = await getTranslations("area");

	return (
		<ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
			{items.map((item) => (
				<li key={item.id}>
					<Link
						href={`/area/ficharios/${item.id}`}
						className={`${cardClass} block h-full transition-colors hover:border-primary`}
					>
						<span className="block break-words font-heading text-lg font-bold">
							{item.title}
						</span>
						<span className="mt-1 block text-sm text-muted-foreground">
							{t("common.by", { name: item.ownerName })}
						</span>
						<span className="mt-3 block text-sm text-muted-foreground">
							{item.fichaCount !== null &&
								`${t("ficharios.fichas", { count: item.fichaCount })} · `}
							{t("ficharios.published", { count: item.publishedCount })}
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

export default async function FichariosPage() {
	const actor = await requireActor();
	if (!canBrowseLibrary(actor)) notFound();

	const t = await getTranslations("area");
	const ficharios = await listFicharios(db, actor);
	const mine = ficharios.filter((item) => item.ownerId === actor.id);
	const others = ficharios.filter((item) => item.ownerId !== actor.id);

	return (
		<>
			<PageHeader label={t("ficharios.label")} title={t("ficharios.title")} />

			<Section title={t("ficharios.mine")}>
				{mine.length === 0 ? (
					<p className="text-muted-foreground">{t("ficharios.mineEmpty")}</p>
				) : (
					<FicharioList items={mine} />
				)}
			</Section>

			<Section title={t("ficharios.group")}>
				{others.length === 0 ? (
					<p className="text-muted-foreground">{t("ficharios.groupEmpty")}</p>
				) : (
					<FicharioList items={others} />
				)}
			</Section>

			<Section title={t("ficharios.new")}>
				<ActionForm
					action={createFicharioAction}
					className={`${cardClass} max-w-xl space-y-4`}
				>
					<Field
						label={t("common.title")}
						name="title"
						maxLength={160}
						required
					/>
					<TextAreaField
						label={`${t("common.description")} (${t("common.optional")})`}
						name="description"
						rows={3}
						maxLength={2000}
					/>
					<SubmitButton className={buttonPrimary}>
						{t("ficharios.create")}
					</SubmitButton>
				</ActionForm>
			</Section>
		</>
	);
}
