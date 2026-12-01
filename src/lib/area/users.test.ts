import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db";
import { createTestDatabase } from "@/db/testing";
import type { Actor } from "./authorization";
import { AccessDeniedError } from "./errors";
import { createTestUser } from "./testing";
import { listUsers } from "./users";

let db: Database;
let close: () => Promise<void>;
let admin: Actor;
let instructor: Actor;
let student: Actor;

beforeAll(async () => {
	({ db, close } = await createTestDatabase());
	admin = await createTestUser(db, "admin", "Ana Admin");
	instructor = await createTestUser(db, "instrutor", "Bruno Instrutor");
	student = await createTestUser(db, "aluno", "Carla 100%_Aluna");
});

afterAll(async () => {
	await close();
});

describe("listUsers", () => {
	it("o admin lista todos, em ordem de nome, com papel e situação", async () => {
		const users = await listUsers(db, admin);
		expect(users.map((item) => item.name)).toEqual([
			"Ana Admin",
			"Bruno Instrutor",
			"Carla 100%_Aluna",
		]);
		expect(users[1]).toMatchObject({
			id: instructor.id,
			role: "instrutor",
			blocked: false,
			emailVerified: true,
		});
	});

	it("busca por nome ou e-mail, sem diferenciar maiúsculas", async () => {
		expect(
			(await listUsers(db, admin, "bruno")).map((item) => item.id),
		).toEqual([instructor.id]);
		expect(
			(await listUsers(db, admin, `${student.id}@TESTE`)).map(
				(item) => item.id,
			),
		).toEqual([student.id]);
		expect(await listUsers(db, admin, "ninguém")).toEqual([]);
	});

	it("trata % e _ da busca como texto, não como curinga", async () => {
		expect(
			(await listUsers(db, admin, "100%_")).map((item) => item.id),
		).toEqual([student.id]);
		expect(await listUsers(db, admin, "%")).toHaveLength(1);
		expect(await listUsers(db, admin, "A_a")).toEqual([]);
	});

	it("instrutor e aluno são recusados", async () => {
		await expect(listUsers(db, instructor)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
		await expect(listUsers(db, student)).rejects.toBeInstanceOf(
			AccessDeniedError,
		);
	});
});
