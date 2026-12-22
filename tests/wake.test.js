import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as v from 'valibot';
import { parse } from 'yaml';
import { magicPacket, wakeRows } from '#lib/actions/wake.server.js';
import { ADMIN_COOKIE, lock, unlock } from '#lib/auth/admin-mode.server.js';
import { CONFIG_PATH } from '#lib/config/load.server.js';
import { EditsSchema } from '#lib/config/schema.js';
import { applyEdits } from '#lib/config/write.js';

const NAS = 'aa:bb:cc:dd:ee:01';
const PC = 'aa:bb:cc:dd:ee:02';

/** @param {object} fields @returns {any} */
const device = (fields) => ({
	mac: PC,
	name: 'pc',
	kind: 'computer',
	link: null,
	online: false,
	...fields
});

test('réveil : six FF, puis seize fois l’adresse', () => {
	const packet = magicPacket(NAS);
	assert.equal(packet.length, 102);
	assert.equal(packet.subarray(0, 6).toString('hex'), 'ffffffffffff');
	assert.equal(packet.subarray(6).toString('hex'), 'aabbccddee01'.repeat(16));
});

test('réveil : les autorisés d’abord, puis ce qu’un paquet peut atteindre', () => {
	const rows = wakeRows(
		[NAS],
		[
			device({}),
			device({ mac: 'aa:bb:cc:dd:ee:03', name: 'portable', link: 'wifi' }),
			device({ mac: 'aa:bb:cc:dd:ee:04', name: 'tel', kind: 'phone' }),
			device({ mac: null, name: 'sans adresse' })
		],
		{ [NAS]: 'NAS' }
	);
	assert.deepEqual(rows, [
		// Plus vu de personne : il reste, sous son nom du YAML, sans état.
		{ mac: NAS, name: 'NAS', online: null, allowed: true },
		{ mac: PC, name: 'pc', online: false, allowed: false }
	]);
});

test('réveil : la liste s’écrit dans le YAML, mais pas par la route ouverte sans mot de passe', () => {
	const text = applyEdits('title: x\nactions: { wake: { port: 9009 } } # relais\n', {
		wakeDevices: [NAS]
	});
	assert.deepEqual(parse(text).actions, { wake: { port: 9009, devices: [NAS] } });
	assert.match(text, /# relais/);
	const edits = v.parse(EditsSchema, { revision: 1, wakeDevices: [NAS] });
	assert.ok(!('wakeDevices' in edits));
});

test('réveil : la route exige le mode admin, PREEMDESK_ACTIONS=1, une origine locale et un appareil autorisé', async () => {
	const { GET, POST, PUT } = await import('../src/routes/api/actions/wake/+server.js');
	const savedPassword = process.env.PREEMDESK_PASSWORD;
	const savedActions = process.env.PREEMDESK_ACTIONS;
	const savedReadonly = process.env.PREEMDESK_READONLY;
	process.env.PREEMDESK_PASSWORD = 'mot-de-passe-de-test';
	delete process.env.PREEMDESK_READONLY;
	delete process.env.PREEMDESK_ACTIONS;
	/** @type {Map<string, string>} */
	const jar = new Map();
	const cookies = { get: (/** @type {string} */ name) => jar.get(name) };
	const url = new URL('http://desk.lan/api/actions/wake');
	/** @param {string} method @param {any} body @param {string} [origin] */
	const req = (method, body, origin = 'http://desk.lan') =>
		new Request(url, {
			method,
			headers: { origin, host: 'desk.lan', 'content-type': 'application/json' },
			body: body ? JSON.stringify(body) : undefined
		});
	let token = '';
	// Sur CI, aucun `config/preemdesk.yaml` n'existe encore : `canEditConfig()` exigerait le fichier.
	const createdConfig = !existsSync(CONFIG_PATH);
	if (createdConfig) {
		mkdirSync(dirname(CONFIG_PATH), { recursive: true });
		writeFileSync(CONFIG_PATH, 'title: test\n', 'utf8');
	}
	try {
		await assert.rejects(async () => GET(/** @type {any} */ ({ cookies })), { status: 401 });
		token = unlock();
		jar.set(ADMIN_COOKIE, token);
		const disabled = await (await GET(/** @type {any} */ ({ cookies }))).json();
		assert.deepEqual(disabled, { enabled: false, devices: [] });

		await assert.rejects(
			async () => POST(/** @type {any} */ ({ request: req('POST', { id: 'x' }), url, cookies })),
			{ status: 403 }
		);

		process.env.PREEMDESK_ACTIONS = '1';
		await assert.rejects(
			async () =>
				POST(
					/** @type {any} */ ({
						request: req('POST', { id: 'x' }, 'https://evil.example'),
						url,
						cookies
					})
				),
			{ status: 403 }
		);
		await assert.rejects(
			async () => PUT(/** @type {any} */ ({ request: req('PUT', {}), url, cookies })),
			{ status: 400 }
		);
		const refused = await POST(
			/** @type {any} */ ({ request: req('POST', { id: 'inconnu' }), url, cookies })
		);
		assert.equal(refused.status, 409);

		process.env.PREEMDESK_READONLY = '1';
		await assert.rejects(
			async () => POST(/** @type {any} */ ({ request: req('POST', { id: 'x' }), url, cookies })),
			{ status: 403 }
		);
	} finally {
		if (token) lock(token);
		if (createdConfig) rmSync(CONFIG_PATH, { force: true });
		if (savedPassword === undefined) delete process.env.PREEMDESK_PASSWORD;
		else process.env.PREEMDESK_PASSWORD = savedPassword;
		if (savedActions === undefined) delete process.env.PREEMDESK_ACTIONS;
		else process.env.PREEMDESK_ACTIONS = savedActions;
		if (savedReadonly === undefined) delete process.env.PREEMDESK_READONLY;
		else process.env.PREEMDESK_READONLY = savedReadonly;
	}
});
