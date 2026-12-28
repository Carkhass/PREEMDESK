import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Ni la vraie config ni le vrai `.env` : ce processus de test a les siens, vides.
process.env.PREEMDESK_CONFIG = join(tmpdir(), 'preemdesk-test-absent.yaml');
process.env.PREEMDESK_ENV = join(tmpdir(), 'preemdesk-test-absent.env');

const {
	DEFAULT_LAN,
	explainVisit,
	inRanges,
	parseAddress,
	parseRange,
	zoneAllows,
	zoneOf,
	zonesSummary
} = await import('#lib/zones.js');
const { screenLines, screenWidget } = await import('#lib/zones.server.js');
const { handle } = await import('../src/hooks.server.js');
const { parseConfigText } = await import('#lib/config/parse.js');

/**
 * @param {string | null} peer
 * @param {Record<string, string>} [headers]
 * @param {{ lan?: string[], proxies?: string[], strict?: boolean }} [ranges]
 */
const zone = (peer, headers = {}, ranges = {}) =>
	zoneOf({ peer, header: (name) => headers[name] ?? null, ...ranges });

test('zones : les adresses et les plages, IPv4 comme IPv6', () => {
	assert.equal(parseAddress('192.168.1.5')?.version, 4);
	assert.equal(parseAddress('::ffff:192.168.1.5')?.version, 4, 'IPv4 écrite en IPv6');
	assert.equal(parseAddress('[fd00::1]')?.version, 6);
	assert.equal(parseAddress('fe80::1%eth0')?.version, 6);
	for (const bad of ['', 'localhost', '256.1.1.1', '1.2.3', '1::2::3', 'g::1', null]) {
		assert.equal(parseAddress(bad), null, String(bad));
	}
	assert.ok(parseRange('192.168.1.0/24'));
	assert.ok(parseRange('192.168.1.42'), 'une adresse seule vaut pour elle-même');
	for (const bad of ['192.168.1.0/33', '10.0.0.0/8/1', '10.0.0.0/x', 'fd00::/129']) {
		assert.equal(parseRange(bad), null, bad);
	}
	const home = /** @type {any} */ (parseAddress('192.168.1.42'));
	assert.ok(inRanges(home, ['192.168.1.0/24']));
	assert.ok(!inRanges(home, ['192.168.10.0/24']));
	assert.ok(!inRanges(home, ['fd00::/8']), 'une IPv4 ne tombe pas dans une plage IPv6');
	assert.ok(inRanges(/** @type {any} */ (parseAddress('fd12:3456::1')), DEFAULT_LAN));
});

test('zones : d’où vient une visite', () => {
	// Directement depuis le réseau local, ou la machine elle-même.
	assert.equal(zone('192.168.1.20'), 'lan');
	assert.equal(zone('::1'), 'lan');
	assert.equal(zone('::ffff:192.168.1.20'), 'lan');
	// Par Caddy, dans son réseau Docker : c'est l'adresse qu'il a vue qui compte.
	assert.equal(zone('10.0.0.5', { 'x-forwarded-for': '192.168.1.20' }), 'lan');
	assert.equal(zone('10.0.0.5', { 'x-forwarded-for': '203.0.113.9' }), 'outside');
	// Par un tunnel Cloudflare, toujours dehors, même arrivé d'une adresse locale.
	assert.equal(zone('172.18.0.9', { 'cf-connecting-ip': '192.168.1.20' }), 'outside');
	assert.equal(zone('192.168.1.20', { 'cf-ray': '8f00aa' }), 'outside');
	// Un visiteur direct ne choisit pas son adresse.
	assert.equal(zone('203.0.113.9', { 'x-forwarded-for': '192.168.1.42' }), 'outside');
	// Seule la dernière adresse vient du proxy ; les premières, du visiteur.
	assert.equal(zone('10.0.0.5', { 'x-forwarded-for': '192.168.1.42, 203.0.113.9' }), 'outside');
	// Illisible : dehors.
	assert.equal(zone(null), 'outside');
	assert.equal(zone('10.0.0.5', { 'x-forwarded-for': 'n/importe quoi' }), 'outside');
	// La plage de Tailscale sert aussi aux opérateurs (CGNAT) : dehors, sauf si zones.lan la nomme.
	assert.equal(zone('100.101.102.103'), 'outside');
	assert.equal(zone('100.101.102.103', {}, { lan: [...DEFAULT_LAN, '100.64.0.0/10'] }), 'lan');
});

test('zones : un proxy déclaré qui se tait ne fait pas passer l’extérieur pour local', () => {
	const strict = { proxies: ['10.0.0.5'], strict: true };
	const visit = (
		/** @type {Record<string, string>} */ headers,
		/** @type {any} */ ranges = strict
	) => explainVisit({ peer: '10.0.0.5', header: (name) => headers[name] ?? null, ...ranges });
	assert.deepEqual(visit({}), {
		zone: 'outside',
		reason: 'silent-proxy',
		address: '10.0.0.5',
		proxied: false
	});
	assert.deepEqual(visit({ 'x-forwarded-for': '192.168.1.20' }), {
		zone: 'lan',
		reason: 'lan',
		address: '192.168.1.20',
		proxied: true
	});
	// Sans proxies déclarés, impossible de le distinguer d'un voisin : local, comme avant.
	assert.equal(visit({}, {}).zone, 'lan');
	// Un voisin direct, hors des proxies, reste local.
	assert.equal(zone('192.168.1.20', {}, strict), 'lan');
	assert.match(zonesSummary(undefined), /non déclarés/);
	assert.match(zonesSummary({ proxies: ['10.0.0.5'] }), /10.0.0.5/);
});

test('zones : de l’extérieur, ni caméras ni déverrouillages dans le journal', () => {
	const lines = [
		{ text: '[ping] sonarr injoignable' },
		{ text: '[terminal] UNLOCK refusé : mot de passe incorrect' },
		{ text: '[admin] réveil envoyé à nas' },
		{ text: '[frigate] person · entree' }
	];
	assert.equal(screenLines(lines, 'lan').length, 4);
	assert.deepEqual(
		screenLines(lines, 'outside').map((line) => line.text),
		['[ping] sonarr injoignable']
	);
	const cameras = screenWidget(
		'cameras',
		{
			status: 'ok',
			data: {
				cams: [{ id: 'entree', name: 'Entrée', caption: 'person · 12:04', recent: 1 }],
				event: true
			}
		},
		'outside'
	);
	assert.deepEqual(cameras.data, {
		cams: [{ id: 'entree', name: 'Entrée', hidden: true }],
		event: null
	});
	const terminal = screenWidget(
		'terminal',
		{ status: 'ok', data: { host: 'h', lines } },
		'outside'
	);
	assert.equal(terminal.data.lines.length, 1);
	assert.equal(screenWidget('cameras', { data: { cams: [] } }, 'lan').data.cams.length, 0);
	// La box : le nombre d'appareils sort, leurs noms restent au réseau local.
	const box = {
		status: 'ok',
		data: { devices: { online: 2, known: 3, wifi: 1, names: ['NAS', 'TV'] } }
	};
	assert.deepEqual(screenWidget('router', box, 'outside').data.devices.names, []);
	assert.equal(screenWidget('router', box, 'outside').data.devices.online, 2);
	assert.deepEqual(screenWidget('router', box, 'lan').data.devices.names, ['NAS', 'TV']);
	// La carte Énergie : la mesure sort, les réglages du tarif restent au réseau local.
	const energy = { status: 'ok', data: { totalWatts: 412, tariffSettings: { pricePerKwh: 0.25 } } };
	assert.equal(screenWidget('energy', energy, 'outside').data.totalWatts, 412);
	assert.equal(screenWidget('energy', energy, 'outside').data.tariffSettings, undefined);
	assert.equal(screenWidget('energy', energy, 'lan').data.tariffSettings.pricePerKwh, 0.25);
	// La scène LAN : les noms des appareils restent au réseau local.
	const lan = {
		status: 'ok',
		data: {
			devices: [
				{ id: 'a', name: 'NAS' },
				{ id: 'b', name: 'TV' }
			],
			online: 2,
			known: 2
		}
	};
	assert.deepEqual(
		screenWidget('lan', lan, 'outside').data.devices.map((/** @type {any} */ d) => d.name),
		['', '']
	);
	assert.deepEqual(
		screenWidget('lan', lan, 'lan').data.devices.map((/** @type {any} */ d) => d.name),
		['NAS', 'TV']
	);
});

test('zones : un réseau local restreint laisse dehors les invités, même derrière Caddy', () => {
	const ranges = { lan: ['192.168.1.0/24'] };
	assert.equal(zone('10.0.0.5', { 'x-forwarded-for': '192.168.1.20' }, ranges), 'lan');
	assert.equal(zone('10.0.0.5', { 'x-forwarded-for': '192.168.50.3' }, ranges), 'outside');
	assert.equal(zone('192.168.50.3', {}, ranges), 'outside');
	// Les proxys crus se règlent à part.
	const strict = { lan: ['192.168.1.0/24'], proxies: ['10.0.0.5'] };
	assert.equal(zone('172.18.0.6', { 'x-forwarded-for': '192.168.1.20' }, strict), 'outside');
});

test('zones : ce que l’extérieur garde se nomme', () => {
	assert.ok(zoneAllows(undefined, 'cameras', 'lan'));
	assert.ok(!zoneAllows(undefined, 'cameras', 'outside'));
	assert.ok(zoneAllows({ outside: ['cameras'] }, 'cameras', 'outside'));
	assert.ok(!zoneAllows({ outside: ['cameras'] }, 'notes', 'outside'));
});

test('zones : la config se vérifie', () => {
	/** @param {string} text */
	const errorsOf = (text) =>
		parseConfigText(text, {}).errors.filter((error) => String(error.key).startsWith('zones'));
	assert.deepEqual(
		errorsOf('zones: { lan: [192.168.1.0/24, "fd00::/8"], outside: [cameras] }'),
		[]
	);
	assert.ok(errorsOf('zones: { lan: [192.168.1.0/33] }').length);
	assert.ok(errorsOf('zones: { outside: [terminal] }').length, 'le terminal ne sort jamais');
});

/**
 * Une requête passée au hook, vue d'une adresse.
 * @param {string} path
 * @param {{ method?: string, peer?: string, headers?: Record<string, string>, cookie?: string }} [options]
 */
async function visit(path, { method = 'GET', peer = '192.168.1.20', headers = {}, cookie } = {}) {
	const url = new URL(`http://desk.lan${path}`);
	/** @type {Map<string, string>} */
	const jar = new Map(cookie ? [['preemdesk_zone', cookie]] : []);
	const event = /** @type {any} */ ({
		url,
		request: new Request(url, { method, headers }),
		getClientAddress: () => peer,
		cookies: {
			get: (/** @type {string} */ name) => jar.get(name),
			set: (/** @type {string} */ name, /** @type {string} */ value) => jar.set(name, value),
			delete: (/** @type {string} */ name) => jar.delete(name)
		},
		locals: {}
	});
	let resolved = false;
	const response = await handle({
		event,
		resolve: async () => {
			resolved = true;
			return new Response('ok');
		}
	});
	return { status: response.status, resolved, zone: event.locals.zone, jar };
}

test('zones : de l’extérieur, un affichage seulement', async () => {
	const outside = { peer: '203.0.113.9' };
	assert.equal((await visit('/', outside)).resolved, true, 'la page s’affiche');
	assert.equal((await visit('/api/widgets/node', outside)).resolved, true);
	assert.equal((await visit('/api/settings/source', outside)).status, 403);
	assert.equal((await visit('/api/terminal', outside)).status, 403);
	assert.equal((await visit('/api/admin', outside)).status, 403);
	assert.equal((await visit('/api/actions/wake', outside)).status, 403);
	assert.equal((await visit('/api/config', { ...outside, method: 'POST' })).status, 403);
	assert.equal((await visit('/api/notes', { ...outside, method: 'POST' })).status, 403);
	assert.equal((await visit('/api/cameras/salon', outside)).status, 403);
	// Du réseau local, rien ne change.
	const home = await visit('/api/config', { method: 'POST' });
	assert.equal(home.resolved, true);
	assert.equal(home.zone, 'lan');
});

test('zones : l’aperçu de l’extérieur ne fait que retirer des droits', async () => {
	const preview = await visit('/?zone=outside');
	assert.equal(preview.zone, 'outside');
	assert.equal(preview.jar.get('preemdesk_zone'), 'outside');
	assert.equal((await visit('/api/terminal', { cookie: 'outside' })).status, 403);
	const back = await visit('/?zone=lan', { cookie: 'outside' });
	assert.equal(back.zone, 'lan');
	assert.ok(!back.jar.has('preemdesk_zone'));
	// Un visiteur extérieur ne devient jamais local.
	assert.equal((await visit('/?zone=lan', { peer: '203.0.113.9' })).zone, 'outside');
});

test('accès à la page : rien de défini, tout reste ouvert comme avant', async () => {
	const { pageAuth } = await import('#lib/auth/page-auth.js');
	const visit = {
		zone: /** @type {const} */ ('outside'),
		peer: '203.0.113.9',
		header: () => null,
		password: false,
		session: false
	};
	assert.deepEqual(pageAuth({}, visit), {
		required: false,
		ok: true,
		via: null,
		user: null,
		spoofed: false
	});
});

test('accès à la page : un mot de passe protège l’extérieur, la maison reste libre (sauf zones: all)', async () => {
	const { pageAuth } = await import('#lib/auth/page-auth.js');
	const base = { peer: '203.0.113.9', header: () => null, password: true, session: false };
	const outside = { ...base, zone: /** @type {const} */ ('outside') };
	const lan = { ...base, zone: /** @type {const} */ ('lan') };
	assert.equal(pageAuth({}, outside).ok, false);
	assert.equal(pageAuth({}, lan).ok, true);
	assert.equal(pageAuth({ auth: { zones: 'all' } }, lan).ok, false);
	// Session ouverte : entrée, par mot de passe.
	const opened = pageAuth({}, { ...outside, session: true });
	assert.equal(opened.ok, true);
	assert.equal(opened.via, 'password');
});

test('accès à la page : l’en-tête du proxy n’est cru que d’un proxy déclaré', async () => {
	const { pageAuth } = await import('#lib/auth/page-auth.js');
	const config = {
		auth: { header: 'Cf-Access-Authenticated-User-Email' },
		zones: { proxies: ['10.0.0.5'] }
	};
	/** @param {string} peer */
	const visit = (peer) => ({
		zone: /** @type {const} */ ('outside'),
		peer,
		header: (/** @type {string} */ name) =>
			name === 'Cf-Access-Authenticated-User-Email' ? 'marc@example.com' : null,
		password: false,
		session: false
	});
	const viaCaddy = pageAuth(config, visit('10.0.0.5'));
	assert.equal(viaCaddy.ok, true);
	assert.equal(viaCaddy.user, 'marc@example.com');
	// Le même en-tête écrit par n'importe qui : refusé, et signalé.
	const forged = pageAuth(config, visit('203.0.113.9'));
	assert.equal(forged.ok, false);
	assert.equal(forged.spoofed, true);
	// Proxys non déclarés : l'en-tête n'est cru de personne.
	assert.equal(pageAuth({ auth: config.auth }, visit('10.0.0.5')).ok, false);
});

test('accès à la page : ce qui reste ouvert, et le retour après connexion reste sur le site', async () => {
	const { openWithoutAuth, returnPath } = await import('#lib/auth/page-auth.js');
	assert.equal(openWithoutAuth('/login'), true);
	assert.equal(openWithoutAuth('/api/auth'), true);
	assert.equal(openWithoutAuth('/api/version'), true);
	assert.equal(openWithoutAuth('/api/health'), true);
	assert.equal(openWithoutAuth('/api/widgets/node'), false);
	assert.equal(openWithoutAuth('/loginx'), false);
	assert.equal(returnPath('/?desk=reseau'), '/?desk=reseau');
	assert.equal(returnPath('//evil.example'), '/');
	assert.equal(returnPath('https://evil.example'), '/');
	assert.equal(returnPath(null), '/');
});

test('sessions : celle de la page ne vaut pas pour les réglages, et dure 30 jours', async () => {
	const { signSession, verifySession, PAGE_SESSION_MS, pageSessionAging } =
		await import('#lib/auth/session.server.js');
	const now = 1_000_000_000_000;
	const page = signSession('secret', now, 'page');
	assert.equal(verifySession(page, 'secret', now + 1, 'page'), true);
	assert.equal(verifySession(page, 'secret', now + 1, 'settings'), false);
	assert.equal(verifySession(signSession('secret', now), 'secret', now + 1, 'page'), false);
	assert.equal(verifySession(page, 'secret', now + PAGE_SESSION_MS + 1, 'page'), false);
	// Prolongée au plus une fois par jour.
	assert.equal(pageSessionAging(page, now + 1000), false);
	assert.equal(pageSessionAging(page, now + 25 * 60 * 60 * 1000), true);
});

test('proxy de confiance : X-Forwarded-Proto et X-Forwarded-Host ignorés hors zones.proxies', async () => {
	const { settingsCookieOptions } = await import('#lib/auth/session.server.js');
	const { markProxyTrust, isTrustedProxy } = await import('#lib/zones.server.js');
	assert.equal(isTrustedProxy('127.0.0.1'), true);
	assert.equal(isTrustedProxy('203.0.113.9'), false);
	const url = new URL('http://preemdesk:3000/api/settings/session');
	const untrusted = new Request(url, { headers: { 'x-forwarded-proto': 'https' } });
	assert.equal(settingsCookieOptions(url, untrusted).secure, false);
	const trusted = new Request(url, { headers: { 'x-forwarded-proto': 'https' } });
	markProxyTrust(trusted, true);
	assert.equal(settingsCookieOptions(url, trusted).secure, true);
});

test('auth.edit : le schéma accepte lan ou admin, et refuse le reste', () => {
	/** @param {string} text */
	const errorsOf = (text) =>
		parseConfigText(text, {}).errors.filter((error) => String(error.key).startsWith('auth'));
	assert.deepEqual(errorsOf('auth:\n  edit: admin\n'), []);
	assert.deepEqual(errorsOf('auth:\n  edit: lan\n'), []);
	assert.ok(errorsOf('auth:\n  edit: nobody\n').length > 0);
});
