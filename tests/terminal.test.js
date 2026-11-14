import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Ni la vraie config ni le vrai `.env` : ce processus de test a les siens, vides.
process.env.PREEMDESK_CONFIG = join(tmpdir(), 'preemdesk-test-absent.yaml');
process.env.PREEMDESK_ENV = join(tmpdir(), 'preemdesk-test-absent.env');
process.env.PREEMDESK_TERMINAL_PASSWORD = 'mot-de-passe-de-test';
delete process.env.PREEMDESK_READONLY;

const { KEYS, MAX_INPUT, parseClientMessage, sizeOf, withCtrl } =
	await import('#lib/terminal/protocol.js');
const { fingerprintOf, parseSshHost, sshErrorText } = await import('#lib/terminal/ssh.server.js');
const { IDLE_MS, MAX_MS, cookieValue, isUnlocked, lock, touch, unlock, terminalAvailable } =
	await import('#lib/terminal/unlock.server.js');
const { handleUpgrade } = await import('#lib/terminal/socket.server.js');
const { parseConfigText } = await import('#lib/config/parse.js');
const { SOURCES } = await import('#lib/config/sources.js');

test('terminal : seuls les messages prévus passent, bornés', () => {
	assert.deepEqual(parseClientMessage('{"t":"d","d":"ls\\r"}'), { t: 'd', d: 'ls\r' });
	assert.deepEqual(parseClientMessage('{"t":"r","cols":120,"rows":40}'), {
		t: 'r',
		cols: 120,
		rows: 40
	});
	for (const bad of [
		null,
		42,
		'pas du json',
		'{"t":"x"}',
		'{"t":"d","d":5}',
		'{"t":"r","cols":0,"rows":40}',
		'{"t":"r","cols":80.5,"rows":24}',
		'{"t":"r","cols":9999,"rows":24}',
		JSON.stringify({ t: 'd', d: 'a'.repeat(MAX_INPUT + 1) })
	]) {
		assert.equal(parseClientMessage(bad), null, String(bad).slice(0, 40));
	}
	assert.deepEqual(sizeOf(new URLSearchParams('cols=132&rows=50')), { cols: 132, rows: 50 });
	assert.deepEqual(sizeOf(new URLSearchParams('cols=-3&rows=abc')), { cols: 80, rows: 24 });
});

test('terminal : les touches du téléphone et Ctrl', () => {
	assert.equal(withCtrl('c'), '\x03');
	assert.equal(withCtrl('C'), '\x03');
	assert.equal(withCtrl('d'), '\x04');
	assert.equal(withCtrl('['), '\x1b');
	assert.equal(withCtrl('é'), 'é');
	assert.equal(withCtrl('ls'), 'ls');
	assert.equal(KEYS.up, '\x1b[A');
	assert.equal(KEYS.esc, '\x1b');
});

test('terminal : empreinte au format OpenSSH, adresse et erreurs lisibles', () => {
	assert.equal(
		fingerprintOf(Buffer.from('abc')),
		'SHA256:ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0'
	);
	assert.deepEqual(parseSshHost('pve.lan'), { host: 'pve.lan', port: 22 });
	assert.deepEqual(parseSshHost('192.168.1.10:2222'), { host: '192.168.1.10', port: 2222 });
	assert.deepEqual(parseSshHost('[fd00::1]:22'), { host: 'fd00::1', port: 22 });
	for (const bad of ['', 'ssh://pve', 'a b', 'pve:70000', 'pve:0', ':22']) {
		assert.equal(parseSshHost(bad), null, bad);
	}
	assert.match(sshErrorText({ level: 'client-authentication' }), /identifiants refusés/);
	assert.match(sshErrorText({ code: 'ECONNREFUSED' }), /refusée/);
	assert.match(sshErrorText({ code: 'ENOENT' }), /clé privée introuvable/);
	assert.match(sshErrorText(new Error('Cannot parse privateKey: bad passphrase')), /illisible/);
	// Rien de ce que dit l'erreur ne passe tel quel : elle pourrait citer une clé.
	assert.equal(sshErrorText(new Error('secret-123')), 'connexion impossible');
});

test('terminal : le déverrouillage tombe avec l’inactivité, l’âge et le mot de passe', () => {
	assert.ok(terminalAvailable());
	const now = 1_000_000;
	const token = unlock(now);
	assert.ok(isUnlocked(token, now + 1000));
	// Taper repousse l'inactivité, pas la durée maximale.
	touch(token, now + IDLE_MS - 1000);
	assert.ok(isUnlocked(token, now + IDLE_MS + 1000));
	assert.ok(!isUnlocked(token, now + 2 * IDLE_MS + 1000));
	assert.ok(!isUnlocked(token, now + 1000), 'un déverrouillage tombé ne revient pas');

	const old = unlock(now);
	for (let t = now; t < now + MAX_MS; t += IDLE_MS / 2) touch(old, t);
	assert.ok(!isUnlocked(old, now + MAX_MS + 1));

	const changed = unlock(now);
	process.env.PREEMDESK_TERMINAL_PASSWORD = 'un-autre';
	assert.ok(!isUnlocked(changed, now + 1000), 'un nouveau mot de passe referme tout');
	process.env.PREEMDESK_TERMINAL_PASSWORD = 'mot-de-passe-de-test';

	const locked = unlock(now);
	lock(locked);
	assert.ok(!isUnlocked(locked, now + 1000));
	assert.ok(!isUnlocked(undefined));

	process.env.PREEMDESK_READONLY = '1';
	assert.ok(!terminalAvailable());
	const readonly = unlock(now);
	assert.ok(!isUnlocked(readonly, now + 1000), 'en lecture seule, aucun shell');
	delete process.env.PREEMDESK_READONLY;
});

test('terminal : le cookie se lit dans l’en-tête brut', () => {
	assert.equal(cookieValue('a=1; preemdesk_terminal=xyz; b=2', 'preemdesk_terminal'), 'xyz');
	assert.equal(cookieValue('preemdesk_terminal_old=1', 'preemdesk_terminal'), undefined);
	assert.equal(cookieValue(undefined, 'preemdesk_terminal'), undefined);
});

test('terminal : le WebSocket refuse une autre origine, un navigateur verrouillé, une machine inconnue', () => {
	/** @param {Record<string, string>} headers @param {string} [url] @param {string} [peer] */
	const knock = (headers, url = '/api/terminal/socket?target=pve', peer = '192.168.1.20') => {
		let answer = '';
		const socket = /** @type {any} */ ({ end: (/** @type {string} */ text) => (answer = text) });
		const request = { url, headers, socket: { remoteAddress: peer } };
		const handled = handleUpgrade(/** @type {any} */ (request), socket, Buffer.alloc(0));
		return { handled, status: answer.split(' ')[1] };
	};
	// Le rechargement à chaud de Vite, par exemple : pas pour le terminal.
	assert.deepEqual(knock({ host: 'desk.lan' }, '/?token=vite'), {
		handled: false,
		status: undefined
	});
	assert.equal(knock({ host: 'desk.lan', origin: 'https://evil.example' }).status, '403');
	assert.equal(knock({ host: 'desk.lan' }).status, '403', 'sans origine');
	assert.equal(knock({ host: 'desk.lan', origin: 'http://desk.lan' }).status, '401');
	const token = unlock();
	const cookie = `preemdesk_terminal=${token}`;
	assert.equal(knock({ host: 'desk.lan', origin: 'http://desk.lan', cookie }).status, '404');
	// Derrière un proxy, l'hôte public est celui que le proxy transmet.
	assert.equal(
		knock({
			host: 'preemdesk:3000',
			'x-forwarded-host': 'desk.example.org',
			origin: 'https://desk.example.org',
			cookie
		}).status,
		'404'
	);
	// De l'extérieur, la porte reste fermée, même déverrouillé.
	const lan = { host: 'desk.lan', origin: 'http://desk.lan', cookie };
	assert.equal(knock(lan, undefined, '203.0.113.9').status, '403');
	assert.equal(knock({ ...lan, 'cf-ray': '8f00aa' }).status, '403');
	assert.equal(knock({ ...lan, cookie: `${cookie}; preemdesk_zone=outside` }).status, '403');
	lock(token);
});

test('terminal : une source SSH demande un identifiant, et une empreinte au bon format', () => {
	const fingerprint = `SHA256:${'A'.repeat(43)}`;
	/** @param {string} source */
	const errorsOf = (source) =>
		parseConfigText(`providers:\n  ${source}\n`, {}).errors.filter((error) =>
			String(error.key).startsWith('providers')
		);
	assert.deepEqual(
		errorsOf(
			`ssh: { host: "pve.lan:22", user: root, keyFile: ssh/id_ed25519, fingerprint: "${fingerprint}" }`
		),
		[]
	);
	assert.deepEqual(errorsOf('pve-ssh: { kind: ssh, host: pve.lan, user: root, password: x }'), []);
	assert.ok(errorsOf('ssh: { host: pve.lan, user: root }').length, 'sans clé ni mot de passe');
	assert.ok(errorsOf('ssh: { host: "ssh://pve", user: root, password: x }').length);
	assert.ok(errorsOf('ssh: { host: pve.lan, user: root, password: x, fingerprint: md5 }').length);
	// La page de réglages la connaît, avec des champs en camelCase comme le YAML.
	const ssh = SOURCES.find((source) => source.id === 'ssh');
	assert.deepEqual(
		ssh?.fields.map((field) => field.key),
		['host', 'user', 'keyFile', 'passphrase', 'password', 'fingerprint']
	);
});
