import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { TurmaSummary } from "@/lib/area/turmas";
import { cardClass } from "./styles";

export async function TurmaCard({ turma }: { turma: TurmaSummary }) {
	const t = await getTranslations("area.turmas");

	return (
		<Link
			href={`/area/turmas/${turma.id}`}
			className={`${cardClass} block h-full transition-colors hover:border-primary`}
		>
			<span className="block break-words font-heading text-lg font-bold">
				{turma.name}
			</span>
			<span className="mt-1 block text-sm text-muted-foreground">
				{t("instructor", { name: turma.instructorName })}
			</span>
			<span className="mt-3 block text-sm text-muted-foreground">
				{t("students", { count: turma.studentCount })} ·{" "}
				{t("ficharios", { count: turma.ficharioCount })}
			</span>
		</Link>
	);
}
