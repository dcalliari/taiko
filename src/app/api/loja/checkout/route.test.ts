import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubEnv, stubFetch } from "@/lib/nuvemshop/testing";
import { MOCK_PRODUCTS } from "@/lib/storefront/catalog";

const STORE = { NUVEMSHOP_STORE_ID: "123", NUVEMSHOP_ACCESS_TOKEN: "tok" };

const CONTACT = {
	firstName: "Aiko",
	lastName: "Tanaka",
	email: "aiko@example.com",
};

const variants = MOCK_PRODUCTS.flatMap((product) =>
	product.variants.map((variant) => ({ product, variant })),
);
const inStock = variants.find(({ variant }) => (variant.stock ?? 0) > 0);
const soldOut = variants.find(({ variant }) => variant.stock === 0);
if (!inStock || !soldOut) {
	throw new Error("o catálogo mock perdeu os casos que os testes usam");
}

function checkoutRequest(body: unknown, headers: Record<string, string> = {}) {
	return new Request("https://kodon.test/api/loja/checkout", {
		method: "POST",
		body: typeof body === "string" ? body : JSON.stringify(body),
		headers: {
			"Content-Type": "application/json",
			"Sec-Fetch-Site": "same-origin",
			...headers,
		},
	});
}

async function checkout(request: Request, vars: Record<string, string> = {}) {
	stubEnv(vars);
	const { POST } = await import("./route");
	return POST(request);
}

function nsProduct(stock: number) {
	return {
		id: 10,
		name: { pt: "Camiseta" },
		description: {},
		handle: { pt: "camiseta" },
		attributes: [],
		variants: [
			{
				id: 501,
				product_id: 10,
				price: "89.90",
				promotional_price: null,
				stock_management: true,
				stock,
				sku: null,
				values: [],
			},
		],
		images: [],
		categories: [],
		published: true,
	};
}

const REAL_LINES = [{ productId: "10", variantId: "501", qty: 2 }];

describe("POST /api/loja/checkout", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	describe("modo MOCK", () => {
		it("termina em uma prévia, sem chamar a Nuvemshop", async () => {
			const { requests } = stubFetch();

			const response = await checkout(
				checkoutRequest({
					lines: [
						{
							productId: inStock.product.id,
							variantId: inStock.variant.id,
							qty: 1,
						},
					],
					contact: CONTACT,
				}),
			);

			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({ kind: "preview" });
			expect(response.headers.get("cache-control")).toBe("no-store");
			expect(requests).toHaveLength(0);
		});

		it("responde 409 com o que sobrou quando o estoque não cobre o carrinho", async () => {
			const response = await checkout(
				checkoutRequest({
					lines: [
						{
							productId: soldOut.product.id,
							variantId: soldOut.variant.id,
							qty: 1,
						},
					],
					contact: CONTACT,
				}),
			);

			expect(response.status).toBe(409);
			expect(await response.json()).toEqual({
				kind: "unavailable",
				shortages: [
					{
						productId: soldOut.product.id,
						variantId: soldOut.variant.id,
						availableQty: 0,
					},
				],
			});
		});
	});

	describe("loja real", () => {
		it("confere o estoque, cria o draft order e devolve a URL do pagamento", async () => {
			const { requests } = stubFetch(
				jsonResponse(nsProduct(5)),
				jsonResponse({ id: 77, checkout_url: "https://loja.example/c/77" }),
			);

			const response = await checkout(
				checkoutRequest({ lines: REAL_LINES, contact: CONTACT }),
				STORE,
			);

			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({
				kind: "redirect",
				url: "https://loja.example/c/77",
			});
			expect(requests[1].body).toMatchObject({
				products: [{ variant_id: 501, quantity: 2 }],
			});
		});

		it("não cria pedido quando o estoque acabou no meio do caminho", async () => {
			const { requests } = stubFetch(jsonResponse(nsProduct(1)));

			const response = await checkout(
				checkoutRequest({ lines: REAL_LINES, contact: CONTACT }),
				STORE,
			);

			expect(response.status).toBe(409);
			expect(await response.json()).toMatchObject({
				shortages: [{ variantId: "501", availableQty: 1 }],
			});
			expect(requests).toHaveLength(1);
		});

		it("responde 502 sem detalhe e registra a falta do scope de draft orders", async () => {
			const logged = vi.spyOn(console, "error").mockImplementation(() => {});
			stubFetch(
				jsonResponse(nsProduct(5)),
				jsonResponse(
					{ code: 403, message: "Forbidden", description: "missing scope" },
					{ status: 403 },
				),
			);

			const response = await checkout(
				checkoutRequest({ lines: REAL_LINES, contact: CONTACT }),
				STORE,
			);

			expect(response.status).toBe(502);
			expect(await response.json()).toEqual({ error: "checkout_failed" });
			expect(logged).toHaveBeenCalledWith(
				expect.stringContaining("write_draft_orders"),
			);
		});

		it("responde 502 quando a Nuvemshop está fora do ar", async () => {
			vi.spyOn(console, "error").mockImplementation(() => {});
			stubFetch(jsonResponse({ message: "Unauthorized" }, { status: 401 }));

			const response = await checkout(
				checkoutRequest({ lines: REAL_LINES, contact: CONTACT }),
				STORE,
			);

			expect(response.status).toBe(502);
			expect(await response.json()).toEqual({ error: "checkout_failed" });
		});
	});

	it.each([
		["invalid_payload", "{not json"],
		["empty_cart", { lines: [], contact: CONTACT }],
		["invalid_line", { lines: [{ productId: "10" }], contact: CONTACT }],
		["invalid_contact", { lines: REAL_LINES, contact: { email: "aiko" } }],
	])("responde 400 %s a um pedido inválido", async (error, body) => {
		const response = await checkout(checkoutRequest(body));

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error });
	});

	it.each(["cross-site", "same-site", "none"])(
		"recusa a chamada que o navegador marca como %s",
		async (site) => {
			const { requests } = stubFetch();

			const response = await checkout(
				checkoutRequest(
					{ lines: REAL_LINES, contact: CONTACT },
					{ "Sec-Fetch-Site": site },
				),
				STORE,
			);

			expect(response.status).toBe(403);
			expect(requests).toHaveLength(0);
		},
	);
});
