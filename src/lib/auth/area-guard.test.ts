import { describe, expect, it } from "vitest";
import { loginRedirect, safeNextPath } from "./area-guard";

const anonymous = (pathname: string, search = "") =>
	loginRedirect({ pathname, search, hasSessionCookie: false });

describe("loginRedirect", () => {
	it("manda quem não tem sessão para o login, lembrando o destino", () => {
		expect(anonymous("/area")).toBe("/entrar?next=%2Farea");
		expect(anonymous("/area/turmas/123", "?aba=convites")).toBe(
			"/entrar?next=%2Farea%2Fturmas%2F123%3Faba%3Dconvites",
		);
	});

	it("mantém o idioma da rota", () => {
		expect(anonymous("/ja/area/ficharios")).toBe(
			"/ja/entrar?next=%2Fja%2Farea%2Fficharios",
		);
	});

	it("deixa passar quem tem o cookie de sessão", () => {
		expect(
			loginRedirect({
				pathname: "/area",
				search: "",
				hasSessionCookie: true,
			}),
		).toBeNull();
	});

	it("não toca nas páginas públicas nem em rotas parecidas", () => {
		for (const pathname of [
			"/",
			"/ja",
			"/loja",
			"/entrar",
			"/convite/abc",
			"/areas",
			"/area-restrita",
			"/ja/areas",
		]) {
			expect(anonymous(pathname)).toBeNull();
		}
	});
});

describe("safeNextPath", () => {
	it("aceita caminhos internos, com busca e fragmento", () => {
		for (const path of [
			"/area",
			"/ja/area/turmas/123?aba=convites",
			"/convite/abc-DEF_123",
			"/area#topo",
		]) {
			expect(safeNextPath(path)).toBe(path);
		}
	});

	it("recusa tudo o que pode sair do site", () => {
		for (const value of [
			"https://exemplo.com/roubo",
			"//exemplo.com/roubo",
			"/\\exemplo.com",
			"\\\\exemplo.com",
			"/area\\..\\exemplo.com",
			"/area\nSet-Cookie: x=1",
			"/\texemplo.com",
			"javascript:alert(1)",
			"area",
			"",
		]) {
			expect(safeNextPath(value), JSON.stringify(value)).toBeNull();
		}
	});

	it("recusa o que não é texto, como um parâmetro repetido", () => {
		expect(safeNextPath(undefined)).toBeNull();
		expect(safeNextPath(["/area", "/area"])).toBeNull();
	});
});
