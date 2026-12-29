import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	hashPassword,
	isHash,
	passwordProblem,
	verifyHash,
	verifyPlain
} from '#lib/auth/password.server.js';
import { pageCookieOptions, settingsCookieOptions } from '#lib/auth/session.server.js';
import { setEnvValues } from '#lib/config/sources-file.js';
import { parseEnv } from 'node:util';
import { readdirSync, readFileSync } from 'node:fs';

test('mot de passe admin : empreinte scrypt, vérifiée, jamais le mot de passe en clair', async () => {
	const hash = await hashPassword('choom-preem-2077');
	assert.ok(isHash(hash));
	assert.ok(!hash.includes('choom'));
	assert.ok(!hash.includes('$'), 'docker compose lirait un $ comme une variable');
	assert.equal(await verifyHash('choom-preem-2077', hash), true);
	assert.equal(await verifyHash('choom-preem-2078', hash), false);
	assert.equal(await verifyHash(undefined, hash), false);
	assert.equal(await verifyHash('choom-preem-2077', 'scrypt:1:1:1:abc:def'), false);
	// Deux empreintes du même mot de passe diffèrent : un sel à chacune.
	assert.notEqual(await hashPassword('choom-preem-2077'), hash);
});

test('mot de passe admin : 8 caractères au moins, et son empreinte tient dans .env', async () => {
	assert.equal(passwordProblem('court'), '8 caractères au moins');
	assert.equal(passwordProblem(12345678), '8 caractères au moins');
	assert.equal(passwordProblem('assez-long'), null);
	const hash = await hashPassword('assez-long');
	const { text, errors } = setEnvValues('# clés\nRADARR_KEY=abc\nPREEMDESK_PASSWORD=vieux\n', {
		PREEMDESK_PASSWORD_HASH: hash,
		PREEMDESK_PASSWORD: ''
	});
	assert.deepEqual(errors, []);
	const read = parseEnv(text);
	assert.equal(read.PREEMDESK_PASSWORD_HASH, hash);
	assert.equal(read.PREEMDESK_PASSWORD, '');
	assert.equal(read.RADARR_KEY, 'abc');
});

test('cookie de session : suit le protocole réel du navigateur même si ORIGIN est en https', () => {
	const httpsOriginUrl = new URL('https://desk.example.org/api/settings/session');
	const lanHttp = new Request(httpsOriginUrl, {
		headers: { origin: 'http://192.168.1.201:3000' }
	});
	assert.equal(settingsCookieOptions(httpsOriginUrl, lanHttp).secure, false);
	assert.equal(pageCookieOptions(httpsOriginUrl, lanHttp).secure, false);

	const directHttps = new Request(httpsOriginUrl, {
		headers: { origin: 'https://desk.example.org' }
	});
	assert.equal(settingsCookieOptions(httpsOriginUrl, directHttps).secure, true);
	assert.equal(pageCookieOptions(httpsOriginUrl, directHttps).secure, true);

	const noHeaderHttps = new Request(httpsOriginUrl);
	assert.equal(settingsCookieOptions(httpsOriginUrl, noHeaderHttps).secure, true);

	const httpUrl = new URL('http://192.168.1.201:3000/api/settings/session');
	const noHeaderHttp = new Request(httpUrl);
	assert.equal(settingsCookieOptions(httpUrl, noHeaderHttp).secure, false);
});

test('mot de passe en clair et de page : vérification scrypt en mémoire et PREEMDESK_AUTH_PASSWORD_HASH', async () => {
	assert.equal(await verifyPlain('secret-page-42', 'secret-page-42'), true);
	assert.equal(await verifyPlain('secret-page-43', 'secret-page-42'), false);
	assert.equal(await verifyPlain('', 'secret-page-42'), false);
	assert.equal(await verifyPlain(null, 'secret-page-42'), false);
	assert.equal(await verifyPlain('secret-page-42', ''), false);

	const hash = await hashPassword('secret-page-42');
	assert.ok(isHash(hash));
	const { text, errors } = setEnvValues('PREEMDESK_AUTH_PASSWORD=ancien\n', {
		PREEMDESK_AUTH_PASSWORD_HASH: hash,
		PREEMDESK_AUTH_PASSWORD: ''
	});
	assert.deepEqual(errors, []);
	const read = parseEnv(text);
	assert.equal(read.PREEMDESK_AUTH_PASSWORD_HASH, hash);
	assert.equal(read.PREEMDESK_AUTH_PASSWORD, '');
	assert.equal(await verifyHash('secret-page-42', read.PREEMDESK_AUTH_PASSWORD_HASH), true);
});

test('écritures du navigateur : toutes annoncent leur type, sinon SvelteKit les refuse en HTTP direct', () => {
	const files = /** @type {string[]} */ (readdirSync('src', { recursive: true })).filter(
		(file) => file.endsWith('.svelte') || file.endsWith('hooks.client.js')
	);
	const calls = files.flatMap((file) =>
		readFileSync(`src/${file}`, 'utf8')
			.split(/\bfetch\(/)
			.slice(1)
			// Les options de l'appel : jusqu'à sa réponse, ou l'instruction suivante.
			.map((rest) => ({ file, options: rest.slice(0, rest.search(/;|\)\.(catch|then)/)) }))
			.filter(({ options }) => /method:/.test(options))
	);
	assert.ok(calls.length > 20, `${calls.length} écritures trouvées`);
	assert.deepEqual(
		calls.filter(({ options }) => !/content-type/i.test(options)).map(({ file }) => file),
		[]
	);
});
