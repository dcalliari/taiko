#!/usr/bin/env node
// Define o papel de uma conta existente, direto no banco. É assim que nasce o
// primeiro admin: a pessoa se cadastra no site, confirma o e-mail e então roda
//
//   DATABASE_URL=postgres://... node scripts/set-role.mjs maria@exemplo.com admin
//
// Daí em diante os papéis são geridos na tela de usuários. A conta precisa ter
// o e-mail confirmado, para que um papel nunca seja dado a um endereço que
// ninguém provou ser seu.

import pg from "pg";

const [email, role] = process.argv.slice(2);

if (!email || !role) {
	console.error("Uso: node scripts/set-role.mjs <email> <papel>");
	process.exit(2);
}
if (!process.env.DATABASE_URL) {
	console.error("Defina DATABASE_URL.");
	process.exit(2);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
	const { rows } = await client.query(
		'update "user" set role = $2, updated_at = now() where email = lower($1) and email_verified returning name, email, role',
		[email, role],
	);
	if (rows.length === 0) {
		console.error(
			`Nenhuma conta com e-mail confirmado para ${email}. Cadastre-se e confirme o e-mail antes.`,
		);
		process.exitCode = 1;
	} else {
		console.log(`${rows[0].name} <${rows[0].email}> agora é ${rows[0].role}.`);
	}
} catch (error) {
	// 23514: a restrição de papel em user.role, fonte única dos papéis válidos.
	if (error.code === "23514") {
		console.error(`"${role}" não é um papel válido.`);
		process.exitCode = 2;
	} else {
		throw error;
	}
} finally {
	await client.end();
}
