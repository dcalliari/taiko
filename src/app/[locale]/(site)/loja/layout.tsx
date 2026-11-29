import StoreShell from "@/components/store/StoreShell";
import { credsFromEnv } from "@/lib/nuvemshop/config";

/** Casca das páginas da loja: aviso de catálogo provisório e carrinho. */
export default function StoreLayout({
	children,
}: LayoutProps<"/[locale]/loja">) {
	return <StoreShell mock={credsFromEnv() === null}>{children}</StoreShell>;
}
