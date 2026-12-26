import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Ni la vraie config ni le vrai `.env` : ce processus de test a les siens, vides.
process.env.PREEMDESK_CONFIG = join(tmpdir(), 'preemdesk-test-absent.yaml');
process.env.PREEMDESK_ENV = join(tmpdir(), 'preemdesk-test-absent.env');
process.env.PREEMDESK_PASSWORD = 'mot-de-passe-de-test';
delete process.env.PREEMDESK_READONLY;

const { KEYS, MAX_INPUT, parseClientMessage, sizeOf, withCtrl } =
	await import('#lib/terminal/protocol.js');
const { SHELL_HOME, shellCommand, shellEnv } = await import('#lib/terminal/shell.server.js');
const { machinesOf } = await import('#lib/terminal/machines.js');
const { IDLE_MS, MAX_MS, adminClosedBy, adminState, cookieValue, isUnlocked, lock, touch, unlock } =
	await import('#lib/auth/admin-mode.server.js');
const { verifySession } = await import('#lib/auth/session.server.js');
const { shellHint, handleUpgrade } = await import('#lib/terminal/socket.server.js');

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

test('terminal : le shell local ne reçoit rien des secrets de Preemdesk', () => {
	const env = shellEnv(
		{
			PATH: '/usr/bin:/bin',
			LANG: 'fr_FR.UTF-8',
			PREEMDESK_PASSWORD: 'secret-1',
			PREEMDESK_TERMINAL_PASSWORD: 'secret-2',
			PVE_TOKEN: 'secret-3',
			HOME: '/home/node'
		},
		'/data/home',
		'/bin/bash'
	);
	assert.equal(env.PATH, '/usr/bin:/bin');
	assert.equal(env.LANG, 'fr_FR.UTF-8');
	assert.equal(env.HOME, '/data/home', 'son dossier personnel, dans le volume');
	assert.equal(env.TERM, 'xterm-256color');
	assert.ok(
		!Object.values(env).some((value) => value.startsWith('secret')),
		'ni mot de passe ni clé'
	);
	assert.ok(SHELL_HOME.endsWith('home'));
	// Windows ne distingue pas la casse : deux variables du même nom cassent la liste de PowerShell.
	const windows = shellEnv(
		{ Path: 'C:\Windows', SystemRoot: 'C:\Windows', windir: 'C:\Windows' },
		'C:\home',
		'powershell.exe'
	);
	const names = Object.keys(windows).map((name) => name.toUpperCase());
	assert.equal(new Set(names).size, names.length);
	// bash si l'image l'a, sinon sh ; PowerShell en développement sous Windows.
	assert.deepEqual(
		shellCommand('linux', () => true),
		{ file: '/bin/bash', args: ['-l'] }
	);
	assert.deepEqual(
		shellCommand('linux', () => false),
		{ file: '/bin/sh', args: ['-l'] }
	);
	assert.equal(shellCommand('win32').file, 'powershell.exe');
	// L'astuce arrive en gris, et se referme : l'invite du shell garde ses couleurs.
	assert.ok(shellHint().startsWith('\x1b[90m') && shellHint().endsWith('\x1b[0m\r\n'));
});

test('terminal : les machines que Preemdesk connaît, en une commande à coller', () => {
	assert.deepEqual(
		machinesOf({
			proxmox: { url: 'https://192.168.1.10:8006', node: 'pve', token: 'x' },
			portainer: { url: 'https://192.168.1.20:9443', key: 'x' },
			unraid: { url: 'http://nas.lan', key: 'x' },
			'pve-garage': { kind: 'proxmox', url: 'https://[fd00::7]:8006', node: 'pve-02', token: 'x' },
			// Le même hôte deux fois ne fait qu'un bouton ; un service sans machine n'en fait pas.
			'docker-bis': { kind: 'portainer', url: 'https://192.168.1.20:9443', key: 'y' },
			radarr: { url: 'http://192.168.1.20:7878', key: 'x' },
			nut: { host: '192.168.1.10' }
		}),
		[
			{ name: 'PVE', role: 'nœud Proxmox', command: 'ssh root@192.168.1.10' },
			{ name: 'PORTAINER', role: 'hôte Docker', command: 'ssh root@192.168.1.20' },
			{ name: 'UNRAID', role: 'Unraid', command: 'ssh root@nas.lan' },
			{ name: 'PVE-02', role: 'nœud Proxmox', command: 'ssh root@fd00::7' }
		]
	);
	assert.deepEqual(machinesOf(undefined), []);
	assert.deepEqual(
		machinesOf({ proxmox: { url: 'pas une adresse', node: 'pve', token: 'x' } }),
		[]
	);
});

test('terminal : le déverrouillage tombe avec l’inactivité, l’âge et le mot de passe', () => {
	assert.equal(adminClosedBy(), null);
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
	process.env.PREEMDESK_PASSWORD = 'un-autre';
	assert.ok(!isUnlocked(changed, now + 1000), 'un nouveau mot de passe referme tout');
	process.env.PREEMDESK_PASSWORD = 'mot-de-passe-de-test';

	const locked = unlock(now);
	lock(locked);
	assert.ok(!isUnlocked(locked, now + 1000));
	assert.ok(!isUnlocked(undefined));

	process.env.PREEMDESK_READONLY = '1';
	assert.ok(adminClosedBy());
	const readonly = unlock(now);
	assert.ok(!isUnlocked(readonly, now + 1000), 'en lecture seule, aucun shell');
	delete process.env.PREEMDESK_READONLY;
});

test('terminal : fermé, il dit pourquoi', () => {
	assert.equal(adminClosedBy(), null);
	process.env.PREEMDESK_READONLY = '1';
	assert.equal(adminClosedBy(), 'readonly');
	// Sans mot de passe, c'est lui qui manque d'abord : la lecture seule n'y changerait rien.
	process.env.PREEMDESK_PASSWORD = '';
	assert.equal(adminClosedBy(), 'password');
	delete process.env.PREEMDESK_READONLY;
	assert.equal(adminClosedBy(), 'password');
	assert.ok(adminClosedBy());
	process.env.PREEMDESK_PASSWORD = 'mot-de-passe-de-test';
	assert.equal(adminClosedBy(), null);
});

test('mode admin : le lire dit ce qu’il lui reste, sans le prolonger', () => {
	const token = unlock(Date.now() - 60_000);
	const first = adminState(token);
	assert.ok(first.unlocked && first.leftMs <= IDLE_MS - 60_000 && first.leftMs > 0);
	assert.ok(adminState(token).leftMs <= first.leftMs);
	assert.deepEqual(adminState(undefined), {
		closedBy: null,
		unlocked: false,
		leftMs: 0,
		idleMinutes: 15
	});
	lock(token);
});

test('mode admin : PREEMDESK_TERMINAL=off ferme le shell, pas le mode admin', () => {
	const token = unlock();
	process.env.PREEMDESK_TERMINAL = 'off';
	assert.ok(isUnlocked(token));
	let answer = '';
	const socket = /** @type {any} */ ({ end: (/** @type {string} */ text) => (answer = text) });
	const headers = {
		host: 'desk.lan',
		origin: 'http://desk.lan',
		cookie: `preemdesk_admin=${token}`
	};
	const request = {
		url: '/api/terminal/socket',
		headers,
		socket: { remoteAddress: '192.168.1.20' }
	};
	handleUpgrade(/** @type {any} */ (request), socket, Buffer.alloc(0));
	assert.equal(answer.split(' ')[1], '403');
	delete process.env.PREEMDESK_TERMINAL;
	lock(token);
});

test('mode admin : POST l’ouvre avec la session des réglages, DELETE referme les deux', async () => {
	const { DELETE, POST } = await import('../src/routes/api/admin/+server.js');
	/** @type {Map<string, string>} */
	const jar = new Map();
	const cookies = {
		get: (/** @type {string} */ name) => jar.get(name),
		set: (/** @type {string} */ name, /** @type {string} */ value) => jar.set(name, value),
		delete: (/** @type {string} */ name) => jar.delete(name)
	};
	const call = (
		/** @type {any} */ handler,
		/** @type {string} */ origin,
		/** @type {any} */ body
	) => {
		const url = new URL('http://desk.lan/api/admin');
		const request = new Request(url, {
			method: 'POST',
			headers: { origin, host: 'desk.lan', 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		return handler({ request, url, cookies, locals: { visitor: 'test' } });
	};
	const password = 'mot-de-passe-de-test';
	await assert.rejects(call(POST, 'https://evil.example', { password }), { status: 403 });
	assert.equal((await call(POST, 'http://desk.lan', { password: 'faux' })).status, 401);
	assert.equal(jar.size, 0);

	const opened = await (await call(POST, 'http://desk.lan', { password })).json();
	assert.ok(opened.ok && opened.unlocked);
	const token = jar.get('preemdesk_admin');
	assert.ok(isUnlocked(token));
	assert.ok(verifySession(jar.get('preemdesk_session'), password));

	// L'assistant suit le mode admin (15 min), pas la seule session /settings (12 h).
	const { GET: assistantGet } = await import('../src/routes/api/assistant/chat/+server.js');
	assert.equal((await assistantGet(/** @type {any} */ ({ cookies }))).status, 200);
	lock(token);
	assert.throws(() => assistantGet(/** @type {any} */ ({ cookies })), { status: 401 });
	const reopened = await (await call(POST, 'http://desk.lan', { password })).json();
	assert.ok(reopened.ok && reopened.unlocked);
	const token2 = jar.get('preemdesk_admin');

	const closed = await (await call(DELETE, 'http://desk.lan', {})).json();
	assert.equal(closed.unlocked, false);
	assert.ok(!isUnlocked(token2), 'le jeton est mort côté serveur, pas seulement le cookie');
	assert.equal(jar.size, 0);

	// Un jeton expiré ne se ressuscite jamais par touch().
	const expired = unlock(1000);
	assert.equal(touch(expired, 1000 + IDLE_MS + 1), false);
	assert.equal(isUnlocked(expired, 1000 + IDLE_MS + 2), false);

	process.env.PREEMDESK_READONLY = '1';
	await assert.rejects(call(POST, 'http://desk.lan', { password }), { status: 403 });
	delete process.env.PREEMDESK_READONLY;
});

test('terminal : le cookie se lit dans l’en-tête brut', () => {
	assert.equal(cookieValue('a=1; preemdesk_admin=xyz; b=2', 'preemdesk_admin'), 'xyz');
	assert.equal(cookieValue('preemdesk_admin_old=1', 'preemdesk_admin'), undefined);
	assert.equal(cookieValue(undefined, 'preemdesk_admin'), undefined);
});

test('terminal : le WebSocket refuse une autre origine, un navigateur verrouillé, l’extérieur', () => {
	/** @param {Record<string, string>} headers @param {string} [url] @param {string} [peer] */
	const knock = (headers, url = '/api/terminal/socket?cols=80&rows=24', peer = '192.168.1.20') => {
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
	const cookie = `preemdesk_admin=${token}`;
	// Derrière un proxy, l'hôte public est celui que le proxy transmet : une autre origine reste dehors.
	assert.equal(
		knock({
			host: 'preemdesk:3000',
			'x-forwarded-host': 'desk.example.org',
			origin: 'https://ailleurs.example.org',
			cookie
		}).status,
		'403'
	);
	// De l'extérieur, la porte reste fermée, même déverrouillé.
	const lan = { host: 'desk.lan', origin: 'http://desk.lan', cookie };
	assert.equal(knock(lan, undefined, '203.0.113.9').status, '403');
	assert.equal(knock({ ...lan, 'cf-ray': '8f00aa' }).status, '403');
	assert.equal(knock({ ...lan, cookie: `${cookie}; preemdesk_zone=outside` }).status, '403');
	lock(token);
});
