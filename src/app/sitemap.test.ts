import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubEnv, stubFetch } from "@/lib/nuvemshop/testing";
import robots from "./robots";
import sitemap from "./sitemap";

vi.mock("@/assets/hero-taiko.jpg", () => ({
	default: { src: "/hero-taiko.jpg", width: 1920, height: 1080 },
}));

vi.mock("next/cache", () => ({
	unstable_cache: (fn: unknown) => fn,
}));

const STATIC_URLS = [
	"https://kodon.test/",
	"https://kodon.test/ja",
	"https://kodon.test/loja",
	"https://kodon.test/ja/loja",
];

describe("sitemap", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	it("lista cada página pública em português e japonês", async () => {
		const urls = (await sitemap()).map((entry) => entry.url);

		expect(urls).toEqual(STATIC_URLS);
	});

	it("cruza os idiomas de cada página com hreflang", async () => {
		const home = (await sitemap()).find(
			(entry) => entry.url === "https://kodon.test/ja",
		);

		expect(home?.alternates?.languages).toMatchObject({
			"pt-BR": "https://kodon.test/",
			ja: "https://kodon.test/ja",
		});
	});

	it("deixa de fora os produtos fictícios do catálogo provisório", async () => {
		const urls = (await sitemap()).map((entry) => entry.url);

		expect(urls.some((url) => url.includes("/produto/"))).toBe(false);
	});

	describe("com a loja real", () => {
		async function realSitemap() {
			stubEnv({ NUVEMSHOP_STORE_ID: "123", NUVEMSHOP_ACCESS_TOKEN: "tok" });
			return (await import("./sitemap")).default();
		}

		it("inclui a página de cada produto nos dois idiomas", async () => {
			stubFetch(
				jsonResponse([
					{
						id: 10,
						name: { pt: "Camiseta" },
						description: {},
						handle: { pt: "camiseta-kodon" },
						attributes: [],
						variants: [],
						images: [],
						categories: [],
						published: true,
					},
				]),
			);

			const urls = (await realSitemap()).map((entry) => entry.url);

			expect(urls).toEqual([
				...STATIC_URLS,
				"https://kodon.test/loja/produto/camiseta-kodon",
				"https://kodon.test/ja/loja/produto/camiseta-kodon",
			]);
		});

		it("continua publicando as páginas fixas quando a Nuvemshop falha", async () => {
			vi.spyOn(console, "error").mockImplementation(() => {});
			stubFetch(jsonResponse({ message: "Unauthorized" }, { status: 401 }));

			const urls = (await realSitemap()).map((entry) => entry.url);

			expect(urls).toEqual(STATIC_URLS);
		});
	});
});

describe("robots", () => {
	it("libera o site, protege /api e aponta para o sitemap", () => {
		expect(robots()).toEqual({
			rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
			sitemap: "https://kodon.test/sitemap.xml",
		});
	});
});
