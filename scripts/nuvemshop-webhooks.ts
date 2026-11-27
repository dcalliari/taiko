/**
 * Registers the Nuvemshop webhooks of this site in the store.
 *
 *   npm run nuvemshop:webhooks                      uses APP_URL
 *   npm run nuvemshop:webhooks -- https://site.com  another public URL
 *
 * Reads the store credentials from the environment (.env.local is loaded by
 * the npm script). Safe to run again: see syncWebhooks.
 */
import { NuvemshopError } from "../src/lib/nuvemshop/client";
import { appUrl, credsFromEnv } from "../src/lib/nuvemshop/config";
import { syncWebhooks, webhookUrl } from "../src/lib/nuvemshop/webhooks";

async function main(): Promise<void> {
	const creds = credsFromEnv();
	if (!creds) {
		throw new Error(
			"NUVEMSHOP_STORE_ID and NUVEMSHOP_ACCESS_TOKEN are not set (see docs/nuvemshop.md)",
		);
	}
	const siteUrl = process.argv[2] ?? appUrl();
	if (!siteUrl) {
		throw new Error("Pass the public URL of the site or set APP_URL");
	}

	const report = await syncWebhooks(creds, webhookUrl(siteUrl));
	console.log(`Webhooks of store ${creds.storeId} -> ${report.url}`);
	for (const [label, events] of [
		["created", report.created],
		["moved to this URL", report.updated],
		["already registered", report.unchanged],
	] as const) {
		if (events.length > 0) console.log(`  ${label}: ${events.join(", ")}`);
	}
}

main().catch((e: unknown) => {
	console.error(e instanceof Error ? e.message : e);
	if (e instanceof NuvemshopError) console.error(e.body);
	process.exitCode = 1;
});
