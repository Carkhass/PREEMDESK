#!/usr/bin/env node
/**
 * Génère une empreinte scrypt prête à coller dans `.env` ou `docker-compose.yml`
 * (`PREEMDESK_AUTH_PASSWORD_HASH` ou `PREEMDESK_PASSWORD_HASH`, sans `$`).
 *
 * Usage :
 *   npm run hash-password
 *   echo "mon-mot-de-passe" | npm run hash-password
 */
import { createInterface } from 'node:readline';
import { hashPassword, passwordProblem } from '../src/lib/auth/password.server.js';

async function readSecret() {
	if (!process.stdin.isTTY) {
		const chunks = [];
		for await (const chunk of process.stdin) chunks.push(chunk);
		return Buffer.concat(chunks)
			.toString('utf8')
			.replace(/\r?\n$/, '');
	}
	return new Promise((resolve) => {
		const rl = createInterface({ input: process.stdin, output: process.stderr });
		rl._writeToOutput = (str) => {
			if (!rl.line) process.stderr.write(str);
		};
		rl.question('Mot de passe (8 caractères au moins) : ', (answer) => {
			process.stderr.write('\n');
			rl.close();
			resolve(answer);
		});
	});
}

const password = await readSecret();
const problem = passwordProblem(password);
if (problem) {
	console.error(`Erreur : ${problem}.`);
	process.exit(1);
}
const hash = await hashPassword(password);
console.log(`PREEMDESK_AUTH_PASSWORD_HASH=${hash}`);
console.log(`# Ou pour le mot de passe admin : PREEMDESK_PASSWORD_HASH=${hash}`);
