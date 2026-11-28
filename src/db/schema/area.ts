import { relations, sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	timestamp,
	unique,
	uuid,
} from "drizzle-orm/pg-core";
import type { FichaContent } from "../../lib/area/ficha-content";
import { user } from "./auth";

const createdAt = () =>
	timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

const updatedAt = () =>
	timestamp("updated_at", { withTimezone: true })
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull();

/**
 * Turma e fichário nunca somem como efeito colateral de remover o dono: é
 * preciso trocar o dono ou remover o conteúdo antes.
 */
const owner = (column: string) =>
	text(column)
		.notNull()
		.references(() => user.id, { onDelete: "restrict" });

export const turma = pgTable(
	"turma",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		name: text("name").notNull(),
		description: text("description"),
		instructorId: owner("instructor_id"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [index("turma_instructor_idx").on(table.instructorId)],
);

export const enrollment = pgTable(
	"enrollment",
	{
		turmaId: uuid("turma_id")
			.notNull()
			.references(() => turma.id, { onDelete: "cascade" }),
		studentId: text("student_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		createdAt: createdAt(),
	},
	(table) => [
		primaryKey({ columns: [table.turmaId, table.studentId] }),
		index("enrollment_student_idx").on(table.studentId),
	],
);

export const inviteKind = pgEnum("invite_kind", ["link", "email"]);

/**
 * Dois tipos de convite dividem esta tabela. O de `link` vale para quantas
 * pessoas o abrirem, até expirar ou ser revogado. O de `email` é endereçado a
 * uma pessoa e se gasta no primeiro uso. Só o hash do token é guardado: o
 * token existe apenas no link entregue ao instrutor ou enviado por e-mail.
 */
export const invite = pgTable(
	"invite",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		turmaId: uuid("turma_id")
			.notNull()
			.references(() => turma.id, { onDelete: "cascade" }),
		kind: inviteKind("kind").notNull(),
		email: text("email"),
		tokenHash: text("token_hash").notNull().unique(),
		createdById: text("created_by_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		revokedAt: timestamp("revoked_at", { withTimezone: true }),
		uses: integer("uses").default(0).notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		index("invite_turma_idx").on(table.turmaId),
		check(
			"invite_email_check",
			sql`(${table.kind} = 'email') = (${table.email} is not null)`,
		),
	],
);

export const fichario = pgTable(
	"fichario",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		title: text("title").notNull(),
		description: text("description"),
		ownerId: owner("owner_id"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [index("fichario_owner_idx").on(table.ownerId)],
);

/**
 * `draft` é a cópia de trabalho, que só quem gerencia o fichário vê. Publicar
 * a congela em uma linha de `ficha_version` e avança `currentVersion`, que é
 * também o número da versão que todos os outros leem (0 enquanto a ficha
 * nunca foi publicada).
 */
export const ficha = pgTable(
	"ficha",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		ficharioId: uuid("fichario_id")
			.notNull()
			.references(() => fichario.id, { onDelete: "cascade" }),
		title: text("title").notNull(),
		position: integer("position").notNull(),
		draft: jsonb("draft").$type<FichaContent>().notNull(),
		currentVersion: integer("current_version").default(0).notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		index("ficha_fichario_idx").on(table.ficharioId, table.position),
		check("ficha_current_version_check", sql`${table.currentVersion} >= 0`),
	],
);

export const fichaVersion = pgTable(
	"ficha_version",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		fichaId: uuid("ficha_id")
			.notNull()
			.references(() => ficha.id, { onDelete: "cascade" }),
		number: integer("number").notNull(),
		title: text("title").notNull(),
		content: jsonb("content").$type<FichaContent>().notNull(),
		note: text("note"),
		// O histórico sobrevive à conta de quem publicou.
		authorId: text("author_id").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: createdAt(),
	},
	(table) => [
		unique("ficha_version_number_unique").on(table.fichaId, table.number),
		check("ficha_version_number_check", sql`${table.number} >= 1`),
	],
);

export const ficharioTurma = pgTable(
	"fichario_turma",
	{
		ficharioId: uuid("fichario_id")
			.notNull()
			.references(() => fichario.id, { onDelete: "cascade" }),
		turmaId: uuid("turma_id")
			.notNull()
			.references(() => turma.id, { onDelete: "cascade" }),
		publishedById: text("published_by_id").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: createdAt(),
	},
	(table) => [
		primaryKey({ columns: [table.ficharioId, table.turmaId] }),
		index("fichario_turma_turma_idx").on(table.turmaId),
	],
);

export const progressStatus = pgEnum("progress_status", [
	"praticando",
	"aprendida",
]);

/** Sem linha, o aluno ainda não começou aquela ficha. */
export const progress = pgTable(
	"progress",
	{
		studentId: text("student_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		fichaId: uuid("ficha_id")
			.notNull()
			.references(() => ficha.id, { onDelete: "cascade" }),
		status: progressStatus("status").notNull(),
		updatedAt: updatedAt(),
	},
	(table) => [
		primaryKey({ columns: [table.studentId, table.fichaId] }),
		index("progress_ficha_idx").on(table.fichaId),
	],
);

export const turmaRelations = relations(turma, ({ one, many }) => ({
	instructor: one(user, {
		fields: [turma.instructorId],
		references: [user.id],
	}),
	enrollments: many(enrollment),
	invites: many(invite),
	publications: many(ficharioTurma),
}));

export const enrollmentRelations = relations(enrollment, ({ one }) => ({
	turma: one(turma, {
		fields: [enrollment.turmaId],
		references: [turma.id],
	}),
	student: one(user, {
		fields: [enrollment.studentId],
		references: [user.id],
	}),
}));

export const inviteRelations = relations(invite, ({ one }) => ({
	turma: one(turma, {
		fields: [invite.turmaId],
		references: [turma.id],
	}),
}));

export const ficharioRelations = relations(fichario, ({ one, many }) => ({
	owner: one(user, {
		fields: [fichario.ownerId],
		references: [user.id],
	}),
	fichas: many(ficha),
	publications: many(ficharioTurma),
}));

export const fichaRelations = relations(ficha, ({ one, many }) => ({
	fichario: one(fichario, {
		fields: [ficha.ficharioId],
		references: [fichario.id],
	}),
	versions: many(fichaVersion),
}));

export const fichaVersionRelations = relations(fichaVersion, ({ one }) => ({
	ficha: one(ficha, {
		fields: [fichaVersion.fichaId],
		references: [ficha.id],
	}),
	author: one(user, {
		fields: [fichaVersion.authorId],
		references: [user.id],
	}),
}));

export const ficharioTurmaRelations = relations(ficharioTurma, ({ one }) => ({
	fichario: one(fichario, {
		fields: [ficharioTurma.ficharioId],
		references: [fichario.id],
	}),
	turma: one(turma, {
		fields: [ficharioTurma.turmaId],
		references: [turma.id],
	}),
}));

export const progressRelations = relations(progress, ({ one }) => ({
	student: one(user, {
		fields: [progress.studentId],
		references: [user.id],
	}),
	ficha: one(ficha, {
		fields: [progress.fichaId],
		references: [ficha.id],
	}),
}));
