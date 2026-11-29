import { expect, type Page, test } from "@playwright/test";

// Modo MOCK: o checkout confere o estoque do catálogo provisório e termina em
// uma prévia, sem criar pedido nem sair do site.

async function addBachiToCart(page: Page) {
	await page.goto("/loja");
	await page
		.getByRole("button", { name: "Adicionar: Bachi Artesanal" })
		.click();
	await expect(
		page.getByRole("dialog", { name: "Carrinho (1)" }),
	).toBeVisible();
}

async function fillContact(page: Page) {
	await page.getByLabel("Nome", { exact: true }).fill("Aiko");
	await page.getByLabel("Sobrenome").fill("Tanaka");
	await page.getByLabel("E-mail").fill("aiko@example.com");
}

test.describe("checkout", () => {
	test("leva do carrinho ao checkout e termina na prévia do modo MOCK", async ({
		page,
	}) => {
		await addBachiToCart(page);

		await page.getByRole("link", { name: "Finalizar Compra" }).click();

		await expect(page).toHaveURL("/loja/checkout");
		await expect(
			page.getByRole("heading", { level: 1, name: "Finalizar compra" }),
		).toBeVisible();
		await expect(page.getByText("1 × Bachi Artesanal")).toBeVisible();
		await expect(page.getByText("Calculado no pagamento")).toBeVisible();

		await fillContact(page);
		await page.getByRole("button", { name: "Ir para o pagamento" }).click();

		await expect(page.getByRole("status")).toContainText(
			"Loja em demonstração",
		);
		await expect(page).toHaveURL("/loja/checkout");
	});

	test("envia ao servidor só as variações, as quantidades e o contato", async ({
		page,
	}) => {
		await addBachiToCart(page);
		await page.getByRole("link", { name: "Finalizar Compra" }).click();
		await fillContact(page);

		const request = page.waitForRequest("**/api/loja/checkout");
		await page.getByRole("button", { name: "Ir para o pagamento" }).click();

		expect((await request).postDataJSON()).toEqual({
			lines: [
				{ productId: "bachi-artesanal", variantId: "bachi-artesanal", qty: 1 },
			],
			contact: {
				firstName: "Aiko",
				lastName: "Tanaka",
				email: "aiko@example.com",
				phone: "",
			},
		});
	});

	test("não envia sem nome, sobrenome e e-mail", async ({ page }) => {
		await addBachiToCart(page);
		await page.getByRole("link", { name: "Finalizar Compra" }).click();
		let sent = false;
		page.on("request", (request) => {
			if (request.url().includes("/api/loja/checkout")) sent = true;
		});

		await page.getByRole("button", { name: "Ir para o pagamento" }).click();

		await expect(page.locator("input:invalid")).toHaveCount(3);
		expect(sent).toBe(false);
	});

	test("ajusta o carrinho quando o estoque não cobre o pedido", async ({
		page,
	}) => {
		// Um carrinho antigo: 5 vinis, de quando o estoque não era conhecido.
		// O catálogo provisório tem 3.
		await page.goto("/loja/checkout");
		await page.evaluate(() =>
			localStorage.setItem(
				"kodon.cart.v1",
				JSON.stringify([
					{
						productId: "vinil-edicao-limitada",
						variantId: "vinil-edicao-limitada",
						handle: "vinil-edicao-limitada",
						name: { pt: "Vinil - Edição Limitada" },
						options: [],
						priceCents: 12990,
						image: null,
						stock: null,
						qty: 5,
					},
				]),
			),
		);
		await page.reload();
		await expect(page.getByText("5 × Vinil - Edição Limitada")).toBeVisible();

		await fillContact(page);
		await page.getByRole("button", { name: "Ir para o pagamento" }).click();

		await expect(
			page
				.getByRole("alert")
				.filter({ hasText: "não estão mais disponíveis na quantidade pedida" }),
		).toBeVisible();
		await expect(page.getByText("3 × Vinil - Edição Limitada")).toBeVisible();
		await expect(
			page.getByRole("listitem").filter({ hasText: "Subtotal" }),
		).toContainText("R$ 389,70");
	});

	test("avisa quando o carrinho está vazio", async ({ page }) => {
		await page.goto("/loja/checkout");

		await expect(page.getByText("Seu carrinho está vazio.")).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Ir para o pagamento" }),
		).toBeHidden();
	});

	test("fica fora dos buscadores", async ({ page }) => {
		await page.goto("/loja/checkout");

		await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
			"content",
			/noindex/,
		);
	});
});

test.describe("pedido confirmado", () => {
	test("agradece e esvazia o carrinho", async ({ page }) => {
		await addBachiToCart(page);

		await page.goto("/loja/pedido-confirmado");

		await expect(
			page.getByRole("heading", { level: 1, name: "Pedido recebido" }),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Abrir carrinho: vazio" }),
		).toBeVisible();

		await page.getByRole("link", { name: "Voltar à loja" }).click();
		await expect(page).toHaveURL("/loja");
		await expect(
			page.getByRole("button", { name: "Abrir carrinho: vazio" }),
		).toBeVisible();
	});
});

test.describe("rotas /api da loja", () => {
	const order = {
		lines: [
			{ productId: "bachi-artesanal", variantId: "bachi-artesanal", qty: 1 },
		],
		contact: {
			firstName: "Aiko",
			lastName: "Tanaka",
			email: "aiko@example.com",
		},
	};

	test("o checkout responde a prévia no modo MOCK", async ({ request }) => {
		const response = await request.post("/api/loja/checkout", { data: order });

		expect(response.status()).toBe(200);
		expect(await response.json()).toEqual({ kind: "preview" });
		expect(response.headers()["cache-control"]).toBe("no-store");
	});

	test("o checkout recusa um pedido inválido", async ({ request }) => {
		const response = await request.post("/api/loja/checkout", {
			data: { ...order, contact: { email: "aiko" } },
		});

		expect(response.status()).toBe(400);
		expect(await response.json()).toEqual({ error: "invalid_contact" });
	});

	test("o checkout recusa a chamada feita a partir de outro site", async ({
		request,
	}) => {
		const response = await request.post("/api/loja/checkout", {
			data: order,
			headers: { "Sec-Fetch-Site": "cross-site" },
		});

		expect(response.status()).toBe(403);
	});

	test("os webhooks recusam notificação sem assinatura", async ({
		request,
	}) => {
		const response = await request.post("/api/nuvemshop/webhooks", {
			data: { store_id: 1, event: "product/updated" },
		});

		expect(response.status()).toBe(401);
	});

	for (const path of [
		"/api/nuvemshop/install",
		"/api/nuvemshop/callback?code=abc&state=def",
	]) {
		test(`a instalação fica desligada em produção: ${path}`, async ({
			request,
		}) => {
			const response = await request.get(path, { maxRedirects: 0 });

			expect(response.status()).toBe(404);
			expect(await response.text()).toContain("ambiente local");
		});
	}
});
