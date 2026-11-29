/**
 * Registra na loja os webhooks da Nuvemshop que este site recebe.
 *
 *   npm run nuvemshop:webhooks                      usa NEXT_PUBLIC_SITE_URL
 *   npm run nuvemshop:webhooks -- https://site.com  outro endereço público
 *
 * Lê as credenciais da loja do ambiente (o script do npm carrega .env.local).
 * Pode ser rodado de novo sem duplicar nada: ver syncWebhooks.
 */
import { env } from "@/env";
import { NuvemshopError } from "@/lib/nuvemshop/client";
import { credsFromEnv } from "@/lib/nuvemshop/config";
import { syncWebhooks, webhookUrl } from "@/lib/nuvemshop/webhooks";

async function main(): Promise<void> {
	const creds = credsFromEnv();
	if (!creds) {
		throw new Error(
			"NUVEMSHOP_STORE_ID e NUVEMSHOP_ACCESS_TOKEN não estão definidos (ver docs/nuvemshop.md)",
		);
	}
	const siteUrl = process.argv[2] ?? env.NEXT_PUBLIC_SITE_URL;

	const report = await syncWebhooks(creds, webhookUrl(siteUrl));
	console.log(`Webhooks da loja ${creds.storeId} -> ${report.url}`);
	for (const [label, events] of [
		["criados", report.created],
		["movidos para este endereço", report.updated],
		["já registrados", report.unchanged],
	] as const) {
		if (events.length > 0) console.log(`  ${label}: ${events.join(", ")}`);
	}
}

main().catch((e: unknown) => {
	console.error(e instanceof Error ? e.message : e);
	if (e instanceof NuvemshopError) console.error(e.body);
	process.exitCode = 1;
});
