import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createTurmaAction } from "@/actions/turmas";
import { ActionForm, SubmitButton } from "@/components/area/ActionForm";
import {
	Field,
	PageHeader,
	Section,
	TextAreaField,
} from "@/components/area/primitives";
import { buttonPrimary, cardClass } from "@/components/area/styles";
import { TurmaCard } from "@/components/area/TurmaCard";
import { db } from "@/db";
import { canCreateTurma } from "@/lib/area/authorization";
import { listManagedTurmas } from "@/lib/area/turmas";
import { requireActor } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("area.turmas");
	return { title: t("title") };
}

export default async function TurmasPage() {
	const actor = await requireActor();
	if (!canCreateTurma(actor)) notFound();

	const t = await getTranslations("area");
	const turmas = await listManagedTurmas(db, actor);

	return (
		<>
			<PageHeader label={t("turmas.label")} title={t("turmas.title")} />

			{turmas.length === 0 ? (
				<p className="mb-10 text-muted-foreground">{t("turmas.empty")}</p>
			) : (
				<ul className="mb-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
					{turmas.map((turma) => (
						<li key={turma.id}>
							<TurmaCard turma={turma} />
						</li>
					))}
				</ul>
			)}

			<Section title={t("turmas.new")}>
				<ActionForm
					action={createTurmaAction}
					className={`${cardClass} max-w-xl space-y-4`}
				>
					<Field
						label={t("common.name")}
						name="name"
						maxLength={120}
						required
					/>
					<TextAreaField
						label={`${t("common.description")} (${t("common.optional")})`}
						name="description"
						rows={3}
						maxLength={2000}
					/>
					<SubmitButton className={buttonPrimary}>
						{t("turmas.create")}
					</SubmitButton>
				</ActionForm>
			</Section>
		</>
	);
}
