import { expect, type Page, test } from "@playwright/test";

// Estes fluxos rodam em modo MOCK (sem credenciais da Nuvemshop): o catálogo é
// o provisório de src/data/store-mock.json.

/** O carrinho salvo no navegador, como src/lib/cart/cartStore.ts o grava. */
async function savedCart(page: Page) {
	return page.evaluate(() =>
		JSON.parse(localStorage.getItem("kodon.cart.v1") ?? "[]"),
	);
}

test.describe("loja", () => {
	test("abre a partir do menu da página inicial", async ({ page }) => {
		await page.goto("/");

		await page
			.getByRole("navigation", { name: "Navegação principal" })
			.getByRole("link", { name: "Loja" })
			.click();

		await expect(page).toHaveURL("/loja");
		await expect(page).toHaveTitle("Loja Oficial | Kodon Amazon Taiko");
		await expect(
			page.getByRole("heading", { level: 1, name: "NOSSA LOJA" }),
		).toBeVisible();
	});

	test("avisa que o catálogo é provisório", async ({ page }) => {
		await page.goto("/loja");

		await expect(page.getByRole("note")).toContainText("loja demonstrativa");
	});

	test("lista os produtos e filtra por categoria", async ({ page }) => {
		await page.goto("/loja");
		const products = page.getByRole("main").getByRole("heading", { level: 3 });

		await expect(products).toHaveCount(8);

		await page.getByRole("button", { name: "Música" }).click();
		await expect(products).toHaveCount(2);
		await expect(
			page.getByRole("heading", { name: "CD - Ritmos da Amazônia" }),
		).toBeVisible();
	});

	test("mostra os produtos em japonês", async ({ page }) => {
		await page.goto("/ja/loja");

		await expect(
			page.getByRole("heading", { name: "鼓動公式Tシャツ" }),
		).toBeVisible();
		await expect(page.getByRole("button", { name: "衣類" })).toBeVisible();
	});

	test("adiciona ao carrinho um produto com tamanho e soma o total", async ({
		page,
	}) => {
		await page.goto("/loja");

		await page
			.getByRole("button", { name: "Adicionar: Camiseta Kodon Oficial" })
			.click();
		const sizeDialog = page.getByRole("dialog", {
			name: "Camiseta Kodon Oficial",
		});
		await sizeDialog.getByRole("button", { name: "G", exact: true }).click();
		await sizeDialog.getByRole("button", { name: "Adicionar" }).click();

		const cart = page.getByRole("dialog", { name: "Carrinho (1)" });
		await expect(cart).toBeVisible();
		await expect(cart.getByText("Tamanho: G")).toBeVisible();

		await cart
			.getByRole("button", {
				name: "Aumentar quantidade: Camiseta Kodon Oficial",
			})
			.click();
		await expect(
			page.getByRole("dialog", { name: "Carrinho (2)" }),
		).toBeVisible();
		await expect(page.getByText("R$ 179,80")).toBeVisible();

		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog")).toBeHidden();
	});

	test("não deixa a quantidade passar do estoque", async ({ page }) => {
		await page.goto("/loja");

		// O vinil tem 3 unidades no catálogo provisório.
		await page
			.getByRole("button", { name: "Adicionar: Vinil - Edição Limitada" })
			.click();
		const increase = page.getByRole("button", {
			name: "Aumentar quantidade: Vinil - Edição Limitada",
		});
		await increase.click();
		await increase.click();

		await expect(
			page.getByRole("dialog", { name: "Carrinho (3)" }),
		).toBeVisible();
		await expect(increase).toBeDisabled();
	});

	test("mantém o carrinho ao recarregar e ao trocar de página", async ({
		page,
	}) => {
		await page.goto("/loja");
		await page
			.getByRole("button", { name: "Adicionar: Bachi Artesanal" })
			.click();
		await expect(
			page.getByRole("dialog", { name: "Carrinho (1)" }),
		).toBeVisible();

		await page.reload();
		await expect(
			page.getByRole("button", { name: "Abrir carrinho: 1 item" }),
		).toBeVisible();

		await page.goto("/loja/produto/poster-kodon-art");
		await page.getByRole("button", { name: "Abrir carrinho: 1 item" }).click();
		await expect(
			page
				.getByRole("dialog", { name: "Carrinho (1)" })
				.getByRole("link", { name: "Bachi Artesanal" }),
		).toBeVisible();
	});

	test("tira do carrinho o que não está mais à venda", async ({ page }) => {
		// O carrinho antigo já existe antes de a página abrir: gravado depois,
		// a vitrine ainda em hidratação poderia avisar e limpar antes da hora.
		await page.addInitScript(() =>
			localStorage.setItem(
				"kodon.cart.v1",
				JSON.stringify([
					{
						productId: "produto-antigo",
						variantId: "produto-antigo",
						handle: "produto-antigo",
						name: { pt: "Produto antigo" },
						options: [],
						priceCents: 1000,
						image: null,
						stock: null,
						qty: 1,
					},
				]),
			),
		);

		await page.goto("/loja");

		await expect(page.getByText("Seu carrinho foi atualizado")).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Abrir carrinho: vazio" }),
		).toBeVisible();
		expect(await savedCart(page)).toEqual([]);
	});
});

test.describe("página do produto", () => {
	test("abre a partir da vitrine", async ({ page }) => {
		await page.goto("/loja");

		await page.getByRole("link", { name: "Moletom Kodon Premium" }).click();

		await expect(page).toHaveURL("/loja/produto/moletom-kodon-premium");
		await expect(page).toHaveTitle(
			"Moletom Kodon Premium | Kodon Amazon Taiko",
		);
		await expect(
			page.getByRole("heading", { level: 1, name: "Moletom Kodon Premium" }),
		).toBeVisible();
		await expect(page.getByText("R$ 189,90")).toBeVisible();
	});

	test("escolhe a variação e a quantidade e adiciona ao carrinho", async ({
		page,
	}) => {
		await page.goto("/loja/produto/moletom-kodon-premium");

		await page.getByRole("button", { name: "M", exact: true }).click();
		await expect(
			page.getByRole("button", { name: "M", exact: true }),
		).toHaveAttribute("aria-pressed", "true");
		await page.getByRole("button", { name: "Aumentar quantidade" }).click();
		await page.getByRole("button", { name: "Adicionar" }).click();

		const cart = page.getByRole("dialog", { name: "Carrinho (2)" });
		await expect(cart).toBeVisible();
		await expect(cart.getByText("Tamanho: M")).toBeVisible();
		await expect(cart.getByText("R$ 379,80")).toBeVisible();
	});

	test("mostra a variação esgotada sem deixar escolher", async ({ page }) => {
		await page.goto("/loja/produto/moletom-kodon-premium");

		await expect(
			page.getByRole("button", { name: "GG", exact: true }),
		).toBeDisabled();
	});

	test("avisa quando restam poucas unidades e limita a quantidade", async ({
		page,
	}) => {
		await page.goto("/loja/produto/moletom-kodon-premium");

		// O tamanho P tem 3 unidades.
		await expect(page.getByText("Últimas 3 unidades")).toBeVisible();
		const increase = page.getByRole("button", { name: "Aumentar quantidade" });
		await increase.click();
		await increase.click();

		await expect(page.getByRole("status", { name: "Quantidade" })).toHaveText(
			"3",
		);
		await expect(increase).toBeDisabled();
	});

	test("responde 404 para um produto que não existe", async ({ page }) => {
		const response = await page.goto("/loja/produto/nao-existe");

		expect(response?.status()).toBe(404);
		await expect(page.getByText("Página não encontrada")).toBeVisible();
	});

	test("não indexa produto do catálogo provisório", async ({ page }) => {
		await page.goto("/loja/produto/bachi-artesanal");

		await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
			"content",
			/noindex/,
		);
	});
});
