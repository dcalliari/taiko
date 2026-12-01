"use client";

import { Link, usePathname } from "@/i18n/navigation";

interface AreaNavProps {
	label: string;
	items: { href: string; label: string }[];
}

export function AreaNav({ label, items }: AreaNavProps) {
	const pathname = usePathname();

	return (
		<nav aria-label={label}>
			<ul className="flex flex-wrap items-center gap-x-6 gap-y-2">
				{items.map((item) => {
					// "/area" é o início: só ele mesmo o marca, não as páginas abaixo.
					const current =
						item.href === "/area"
							? pathname === "/area"
							: pathname === item.href || pathname.startsWith(`${item.href}/`);

					return (
						<li key={item.href}>
							<Link
								href={item.href}
								aria-current={current ? "page" : undefined}
								className={`font-heading text-xs font-semibold uppercase tracking-wide transition-colors ${
									current
										? "text-primary"
										: "text-muted-foreground hover:text-primary"
								}`}
							>
								{item.label}
							</Link>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}
