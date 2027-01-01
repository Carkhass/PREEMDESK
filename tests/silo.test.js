import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { composeImport } from '#lib/config/compose.js';
import { fingerprintHttp } from '#lib/network/scan.js';
import { createMedia } from '#lib/providers/media.js';
import { probeSource } from '#lib/providers/probe.server.js';
import { createSilo, mapSiloHistory, mapSiloSessions } from '#lib/providers/silo.js';

const KEY = 'sa_factice';
const EMAIL = 'spectateur-a@example.test';
const POSTER = '/api/v2/artwork/local/movies/alpha/poster/w300.webp?exp=1798948800&sig=MASQUE';
const NOW = Date.parse('2027-01-01T12:45:56.272Z');

/** Un film en lecture directe, extrait d'un relevé de Silo 0.24.3. */
const MOVIE = {
	session_id: 's-alpha',
	username: 'spectateur-a',
	email: EMAIL,
	media_title: 'Mire Alpha',
	media_type: 'movie',
	poster_url: POSTER,
	file_duration: 720,
	position_seconds: 100,
	position_updated_at: '2027-01-01T12:45:46.272Z',
	is_paused: false,
	client_ip: '192.0.2.10',
	stream_location: 'local',
	client_name: 'Silo Web',
	device_platform: 'Windows Web',
	stream_bitrate_kbps: 800,
	source_video_resolution: '720p',
	source_video_height: 720,
	effective_play_method: 'direct'
};
/** Une source haute de 360 px, que Silo étiquette « 480p ». */
const TRANSCODE = {
	...MOVIE,
	session_id: 's-beta',
	username: 'spectateur-b',
	media_title: 'Mire Beta',
	stream_location: 'remote',
	stream_bitrate_kbps: 400,
	source_video_resolution: '480p',
	source_video_height: 360,
	target_resolution: '360p',
	effective_play_method: 'transcode'
};
const EPISODE = {
	...MOVIE,
	session_id: 's-gamma',
	media_title: 'Premier signal',
	media_type: 'episode',
	series_title: 'Station Mire',
	season_number: 1,
	episode_number: 2,
	is_paused: true
};
const SEEN = {
	session_id: 's-alpha',
	username: 'spectateur-a',
	email: EMAIL,
	media_title: 'Mire Alpha',
	ended_at: '2027-01-01T12:49:39.771Z',
	series_title: '',
	season_number: null,
	episode_number: null,
	completed: true,
	played_seconds: 19.8,
	client_ip: '192.0.2.10'
};

/** @param {any} change */
const progress = (change) =>
	mapSiloSessions({ items: [{ ...MOVIE, ...change }] }, 'silo', NOW).streams[0].progress;

test('Silo : direct, transcodage, épisode et pause dans la forme commune', () => {
	const { streams, bandwidth } = mapSiloSessions(
		{ items: [MOVIE, TRANSCODE, EPISODE] },
		'salon',
		NOW
	);
	// Exactement ces champs : ni adresse, ni e-mail, ni étiquette de résolution trompeuse.
	assert.deepEqual(streams[0], {
		id: 'silo:salon:s-alpha',
		title: 'Mire Alpha',
		user: 'spectateur-a',
		state: 'playing',
		progress: 15,
		decision: 'direct',
		player: 'Silo Web',
		poster: true,
		source: 'silo'
	});
	assert.equal(streams[1].decision, 'transcode');
	assert.equal(streams[2].title, 'Station Mire : Premier signal S01E02');
	assert.equal(streams[2].state, 'paused');
	// 800 kbit/s à la maison, 400 au loin ; la pause ne débite rien.
	assert.deepEqual(bandwidth, { lan: 100_000, wan: 50_000 });
});

test('Silo : la position est prolongée, sans jamais sortir de 0 à 100', () => {
	assert.equal(progress({ position_seconds: 0, file_duration: 100 }), 10, '10 s plus tard');
	assert.equal(
		progress({ is_paused: true, file_duration: 200 }),
		50,
		'en pause, elle ne bouge pas'
	);
	assert.equal(progress({ position_updated_at: undefined, file_duration: 200 }), 50, 'sans heure');
	assert.equal(progress({ position_updated_at: 'illisible', file_duration: 200 }), 50);
	assert.equal(progress({ file_duration: 105 }), 100, 'bornée à la durée');
	for (const file_duration of [null, 0, undefined, -5, 'x'])
		assert.equal(progress({ file_duration }), 0, `durée ${file_duration}`);
	// Horloges décalées : en avance, rien ne recule ; en retard, une minute de trop au pire.
	assert.equal(progress({ position_updated_at: '2027-01-01T14:00:00Z', file_duration: 200 }), 50);
	assert.equal(progress({ position_updated_at: '2027-01-01T09:00:00Z', file_duration: 1600 }), 10);
	assert.equal(progress({ position_seconds: -30, is_paused: true }), 0);
	assert.equal(progress({ position_seconds: undefined, is_paused: true }), 0);
});

test('Silo : un champ absent ne fait pas tomber la carte', () => {
	const { streams, bandwidth } = mapSiloSessions({ items: [{}, {}, null] }, 'silo', NOW);
	assert.equal(streams.length, 2);
	assert.equal(new Set(streams.map((stream) => stream.id)).size, 2, 'une clé par ligne');
	assert.deepEqual(
		[streams[0].title, streams[0].user, streams[0].progress, streams[0].poster],
		['—', '—', 0, false]
	);
	assert.deepEqual(bandwidth, { lan: 0, wan: 0 });
	for (const answer of [null, {}, { items: null }]) {
		assert.deepEqual(mapSiloSessions(answer, 'silo').streams, []);
		assert.deepEqual(mapSiloHistory(answer), []);
	}
	assert.deepEqual(mapSiloHistory({ items: [{}] }), [
		{ title: '—', user: '—', at: null, source: 'silo' }
	]);
	// Sans `stream_location`, l'adresse du lecteur départage.
	const away = { ...MOVIE, stream_location: undefined, client_ip: '8.8.8.8' };
	assert.deepEqual(mapSiloSessions({ items: [away] }, 'silo').bandwidth, { lan: 0, wan: 100_000 });
});

test('Silo : le compte et son profil, en lecture comme dans l’historique', () => {
	for (const [username, profile_name, user] of [
		['alex', 'Kids', 'alex · Kids'],
		['alex', ' ALEX ', 'alex'],
		[' alex ', ' Kids ', 'alex · Kids'],
		['alex', undefined, 'alex'],
		['alex', null, 'alex'],
		['alex', '  ', 'alex'],
		[undefined, 'Kids', 'Kids'],
		['', 'Kids', 'Kids'],
		[undefined, undefined, '—'],
		['', ' ', '—']
	]) {
		const answer = { items: [{ ...SEEN, username, profile_name }] };
		const label = `${username} / ${profile_name}`;
		assert.equal(mapSiloSessions(answer, 'silo', NOW).streams[0].user, user, label);
		assert.equal(mapSiloHistory(answer)[0].user, user, label);
	}
});

test('Silo : l’historique ne se fie pas à `completed`', () => {
	const row = { title: 'Mire Alpha', user: 'spectateur-a', at: 1798807780, source: 'silo' };
	assert.deepEqual(mapSiloHistory({ items: [SEEN, { ...SEEN, completed: false }] }), [row, row]);
});

test('Silo : l’affiche vient de Silo seul, sans la clé, et un refus n’en rend pas', async () => {
	/** @type {{ url: string, options: any }[]} */
	const asked = [];
	let status = 200;
	/** @param {any} poster_url */
	const posterFor = (poster_url) =>
		createSilo(
			'silo',
			{ url: 'http://192.0.2.9:8090/', key: KEY },
			async () => ({ items: [{ ...MOVIE, poster_url }] }),
			/** @type {any} */ (
				async (/** @type {string} */ url, /** @type {any} */ options) => {
					asked.push({ url, options });
					return { status, buffer: Buffer.from('img'), headers: { 'content-type': 'image/webp' } };
				}
			)
		);
	assert.equal((await posterFor(POSTER).poster('s-alpha'))?.type, 'image/webp');
	assert.equal(asked[0].url, `http://192.0.2.9:8090${POSTER}`);
	assert.ok(!JSON.stringify(asked).includes(KEY), 'la clé ne part pas avec l’affiche');
	assert.equal(await posterFor(POSTER).poster('inconnue'), null);
	status = 404;
	assert.equal(await posterFor(POSTER).poster('s-alpha'), null, 'signature expirée');
	const before = asked.length;
	for (const bad of [
		'http://ailleurs.example/a.webp',
		'//ailleurs.example/a.webp',
		'/\\ailleurs.example/a.webp',
		'@ailleurs.example/a.webp',
		'',
		null,
		42
	]) {
		assert.equal(await posterFor(bad).poster('s-alpha'), null, String(bad));
		assert.equal((await posterFor(bad).streams()).streams[0].poster, false);
	}
	assert.equal(asked.length, before, 'aucune requête ailleurs');
});

test('Silo dans la carte : avec Plex, sans e-mail, ni adresse, ni clé dans la sortie', async () => {
	/** @type {{ url: string, headers: any }[]} */
	const asked = [];
	let siloUp = true;
	const json = async (/** @type {string} */ url, /** @type {any} */ options) => {
		if (url.startsWith('http://192.0.2.8'))
			return {
				MediaContainer: url.includes('history')
					? {}
					: { Metadata: [{ sessionKey: '1', title: 'Film' }] }
			};
		asked.push({ url, headers: options.headers });
		if (!siloUp) throw new Error('Silo injoignable');
		return url.includes('playback-history') ? { items: [SEEN] } : { items: [MOVIE, TRANSCODE] };
	};
	const media = createMedia(
		{
			plex: { url: 'http://192.0.2.8:32400', key: 'p' },
			silo: { url: 'http://192.0.2.9:8090', key: KEY, sourceName: 'salon' }
		},
		json,
		/** @type {any} */ (async () => ({ status: 200, buffer: Buffer.from('i'), headers: {} }))
	);
	assert.equal(media.hasPlex, true);
	const card = await media.plexNow();
	assert.equal(card.source, 'plex · silo');
	assert.deepEqual(
		card.streams.map((stream) => stream.source),
		['plex', 'silo', 'silo']
	);
	assert.equal(card.recent[0].source, 'silo');
	assert.deepEqual(card.bandwidthBy.silo, { lan: 100_000, wan: 50_000 });
	const sent = JSON.stringify(card);
	for (const secret of [KEY, EMAIL, '192.0.2.10', 'sig=', 'Windows'])
		assert.ok(!sent.includes(secret), secret);
	// La clé dans l'en-tête seulement ; ni les comptes, ni le catalogue ne sont lus.
	assert.ok(asked.every(({ headers }) => headers.Authorization === `Bearer ${KEY}`));
	assert.deepEqual(asked.map(({ url }) => url.replace('http://192.0.2.9:8090', '')).sort(), [
		'/api/v2/admin/playback-history?limit=20',
		'/api/v2/admin/sessions?limit=200'
	]);
	assert.ok(await media.poster('silo:salon:s-alpha'));
	assert.equal(await media.poster('silo:autre:s-alpha'), null);

	siloUp = false;
	assert.equal((await media.plexNow()).source, 'plex', 'Silo éteint laisse Plex s’afficher');
});

test('Silo : TESTER distingue l’adresse, la version, la clé et le droit', async (t) => {
	/** @type {any} */
	let info;
	/** @type {{ path?: string, key?: string }[]} */
	const asked = [];
	const server = createServer((req, res) => {
		asked.push({ path: req.url, key: req.headers.authorization });
		const say = (/** @type {number} */ status, /** @type {any} */ body) => {
			res.statusCode = status;
			res.end(typeof body === 'string' ? body : JSON.stringify(body));
		};
		if (req.url === '/api/v2/system/info') return say(200, info);
		if (req.url?.startsWith('/api/v2/admin/sessions')) {
			if (req.headers.authorization === `Bearer ${KEY}`) return say(200, { items: [] });
			return say(req.headers.authorization === 'Bearer sa_sans-droit' ? 403 : 401, {});
		}
		// Comme Silo : `/health` et le reste rendent la page web.
		say(200, '<!doctype html><title>Silo</title>');
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
	t.after(() => server.close());
	const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
	const url = `http://127.0.0.1:${port}/`;
	const probe = (/** @type {string} */ key) => probeSource('silo', { url, key });

	info = '<!doctype html><title>Autre</title>';
	assert.match((await probe(KEY)).message, /pas un serveur Silo/);
	info = { version: '1' };
	assert.match((await probe(KEY)).message, /pas un serveur Silo/);
	info = { server_version: '1.0.0', api_major: 3 };
	assert.match((await probe(KEY)).message, /non gérée \(3, attendu 2\)/);
	assert.ok(
		asked.every(({ path, key }) => path === '/api/v2/system/info' && !key),
		'la clé attend que ce soit bien Silo'
	);
	info = { server_version: '0.24.3', api_major: 2 };
	assert.equal((await probe(KEY)).ok, true);
	const wrong = await probe('sa_fausse');
	assert.deepEqual([wrong.ok, wrong.message], [false, "clé d'API absente, fausse ou révoquée"]);
	const missing = await probe('sa_sans-droit');
	assert.equal(missing.ok, false);
	assert.match(missing.message, /droit manquant.*admin:monitor:read/);
	assert.ok(asked.every(({ path }) => !path?.includes('sa_')));
});

test('Silo : reconnu par le scan à son titre, et dans un compose à son image', () => {
	const sample = { host: '192.0.2.9', port: 8090, tls: false, status: 200 };
	assert.equal(fingerprintHttp({ ...sample, body: '<title>Silo</title>' }).kind, 'silo');
	assert.equal(fingerprintHttp({ ...sample, body: '<title>Silo à grains</title>' }).kind, 'beszel');
	const plan = composeImport(
		'services:\n  tv:\n    image: ghcr.io/silo-server/silo-server:latest\n    ports: ["8090:8080", "8096:8096"]\n',
		{ services: [], providers: {} },
		{ hostBase: '192.0.2.9' }
	);
	assert.match(JSON.stringify(plan), /"kind":"silo"/);
	assert.match(JSON.stringify(plan), /http:\/\/192\.0\.2\.9:8090/);
});
