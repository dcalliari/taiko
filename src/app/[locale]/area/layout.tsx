import type { Metadata } from "next";
import { AreaHeader } from "@/components/area/AreaHeader";
import { requireActor } from "@/lib/auth/session";

export const metadata: Metadata = {
	robots: { index: false, follow: false },
};

/** Casca da área autenticada: exige sessão e monta a navegação do papel. */
export default async function AreaLayout({
	children,
}: LayoutProps<"/[locale]/area">) {
	const actor = await requireActor();

	return (
		<div className="min-h-screen">
			<AreaHeader actor={actor} />
			<main id="conteudo" className="container mx-auto px-4 py-10">
				{children}
			</main>
		</div>
	);
}
