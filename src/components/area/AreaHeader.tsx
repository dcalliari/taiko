import { getTranslations } from "next-intl/server";
import { signOutAction } from "@/actions/auth";
import LanguageSwitch from "@/components/LanguageSwitch";
import { Link } from "@/i18n/navigation";
import { canManageUsers, isStaff } from "@/lib/area/authorization";
import type { SignedInActor } from "@/lib/auth/create-auth";
import { AreaNav } from "./AreaNav";

/** Cabeçalho da área: a marca do site, a navegação do papel e a saída. */
export async function AreaHeader({ actor }: { actor: SignedInActor }) {
	const t = await getTranslations();

	const items = [
		{ href: "/area", label: t("area.nav.home") },
		...(isStaff(actor)
			? [
					{ href: "/area/turmas", label: t("area.nav.turmas") },
					{ href: "/area/ficharios", label: t("area.nav.ficharios") },
				]
			: []),
		...(canManageUsers(actor)
			? [{ href: "/area/usuarios", label: t("area.nav.users") }]
			: []),
		{ href: "/area/conta", label: t("area.nav.account") },
	];

	return (
		<header className="border-b border-border bg-muted">
			<div className="container mx-auto flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-4">
				<Link href="/" className="flex items-center gap-2">
					<span className="font-heading text-lg font-black tracking-wider text-primary-foreground md:text-xl">
						{t("header.title1")}{" "}
						<span className="text-primary">{t("header.title2")}</span>{" "}
						{t("header.title3")}
					</span>
				</Link>

				<AreaNav label={t("area.nav.label")} items={items} />

				<div className="flex flex-wrap items-center gap-4">
					<span className="text-sm text-muted-foreground">
						{actor.name} · {t(`area.roles.${actor.role}`)}
					</span>
					<LanguageSwitch />
					<form action={signOutAction}>
						<button
							type="submit"
							className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-foreground transition-colors hover:text-primary"
						>
							{t("auth.signOut")}
						</button>
					</form>
				</div>
			</div>
		</header>
	);
}
