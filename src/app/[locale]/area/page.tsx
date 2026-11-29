import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader, Section } from "@/components/area/primitives";
import { buttonOutline, cardClass } from "@/components/area/styles";
import { TurmaCard } from "@/components/area/TurmaCard";
import { db } from "@/db";
import { Link } from "@/i18n/navigation";
import { isStaff } from "@/lib/area/authorization";
import { listEnrolledTurmas, listManagedTurmas } from "@/lib/area/turmas";
import { requireActor } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("area.nav");
	return { title: t("home") };
}

export default async function AreaHomePage() {
	const actor = await requireActor();
	const t = await getTranslations("area");
	const staff = isStaff(actor);
	const [enrolled, managed] = await Promise.all([
		listEnrolledTurmas(db, actor),
		staff ? listManagedTurmas(db, actor) : [],
	]);

	return (
		<>
			<PageHeader
				label={t(`roles.${actor.role}`)}
				title={t("home.greeting", { name: actor.name })}
			/>

			{staff && (
				<>
					<Section title={t("home.managedTitle")}>
						{managed.length === 0 ? (
							<p className="text-muted-foreground">{t("home.managedEmpty")}</p>
						) : (
							<ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
								{managed.map((turma) => (
									<li key={turma.id}>
										<TurmaCard turma={turma} />
									</li>
								))}
							</ul>
						)}
						<Link href="/area/turmas" className={`${buttonOutline} mt-4`}>
							{t("home.manageTurmas")}
						</Link>
					</Section>

					<Section title={t("home.libraryTitle")}>
						<div className={cardClass}>
							<p className="text-muted-foreground">
								{t("home.libraryDescription")}
							</p>
							<Link href="/area/ficharios" className={`${buttonOutline} mt-4`}>
								{t("home.openLibrary")}
							</Link>
						</div>
					</Section>
				</>
			)}

			{/* A equipe só vê esta seção quando também é aluna de alguma turma. */}
			{(!staff || enrolled.length > 0) && (
				<Section title={t("home.enrolledTitle")}>
					{enrolled.length === 0 ? (
						<p className="text-muted-foreground">{t("home.enrolledEmpty")}</p>
					) : (
						<ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
							{enrolled.map((turma) => (
								<li key={turma.id}>
									<TurmaCard turma={turma} />
								</li>
							))}
						</ul>
					)}
				</Section>
			)}
		</>
	);
}
