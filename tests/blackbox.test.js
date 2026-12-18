import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	configSections,
	containersOf,
	dropped,
	extendTraces,
	followLanes,
	followsUpdates,
	habitOf,
	imageChanges,
	lanesOf,
	pseudonymize,
	reportText,
	returnsOf,
	spanWords,
	subjectOf
} from '../src/lib/blackbox/blackbox.js';
import {
	MASK,
	appendLiveLines,
	demuxLogs,
	groupLines,
	isErrorLine,
	maskSecrets,
	mergeRows,
	parseLines
} from '../src/lib/blackbox/logs.js';
import { SIGNATURES, describeSignature, signatureOf } from '../src/lib/blackbox/signatures.js';
import { containerFacts, createContainerReader } from '../src/lib/providers/portainer.js';

const FALL = Date.UTC(2026, 11, 4, 3, 12, 0);
const MIN = 60_000;

/** Une trame du flux de Docker. @param {string} text */
function frame(text) {
	const body = Buffer.from(text);
	const head = Buffer.alloc(8);
	head[0] = 1;
	head.writeUInt32BE(body.length, 4);
	return Buffer.concat([head, body]);
}

test('journaux : les trames de Docker se découpent, une ligne à cheval sur deux se recolle', () => {
	const raw = Buffer.concat([frame('2026-12-04T03:11:00Z bonj'), frame('our\n')]);
	assert.equal(demuxLogs(raw), '2026-12-04T03:11:00Z bonjour\n');
	assert.equal(demuxLogs(Buffer.from('nu\n'), true), 'nu\n');
	// Une trame coupée net par le plafond ne boucle pas.
	assert.equal(demuxLogs(frame('entier').subarray(0, 10)), 'en');
});

test('journaux : heure de Docker, sans couleurs ni heure de l’application', () => {
	const lines = parseLines(
		'2026-12-04T03:11:00.123456789Z \x1b[31m2026-12-04 03:11:00,120 - Échec\x1b[0m\r\nsans heure\n\n'
	);
	assert.deepEqual(lines, [{ t: Date.UTC(2026, 11, 4, 3, 11, 0, 123), text: 'Échec' }]);
});

test('journaux : les valeurs connues et ce qui ressemble à un secret sont masqués', () => {
	const masked = maskSecrets(
		'clé=hunter22222 token: abcdef, Authorization: Bearer abcdefghijkl http://moi:secret@nas/ {"api_key":"zzz"}',
		['hunter22222']
	);
	for (const leak of ['hunter22222', 'abcdef', 'secret@', 'zzz']) assert.ok(!masked.includes(leak));
	assert.ok(masked.includes(`clé=${MASK}`));
	assert.equal(maskSecrets('rien à cacher', []), 'rien à cacher');
});

test('journaux : lignes semblables réunies, la chute les sépare, le budget garde les plus proches', () => {
	const at = (/** @type {number} */ s) => FALL + s * 1000;
	const rows = groupLines(
		[
			{ t: at(-50), text: 'essai 1' },
			{ t: at(-40), text: 'essai 2' },
			{ t: at(10), text: 'essai 3' },
			{ t: at(-1), text: 'fatal: tout casse' }
		],
		FALL
	);
	assert.deepEqual(
		rows.map(({ text, n, err }) => [text, n, err]),
		[
			['essai 1', 2, false],
			['fatal: tout casse', 1, true],
			['essai 3', 1, false]
		]
	);
	const kept = groupLines(
		[
			{ t: at(-3000), text: 'x'.repeat(50) },
			{ t: at(-5), text: 'proche' }
		],
		FALL,
		40
	);
	assert.deepEqual(
		kept.map(({ text }) => text),
		['proche']
	);
});

test('journaux : en direct, appendLiveLines dédoublonne la frontière et borne la taille', () => {
	const first = appendLiveLines(
		[],
		[
			{ t: 5100, text: 'a' },
			{ t: 5200, text: 'b' },
			{ t: 5200, text: 'b' }
		]
	);
	assert.equal(first.added, 3);
	assert.equal(first.lastT, 5200);
	const second = appendLiveLines(
		first.lines,
		[
			{ t: 5000, text: 'ancien' },
			{ t: 5100, text: 'a' },
			{ t: 5200, text: 'b' },
			{ t: 5200, text: 'b' },
			{ t: 5200, text: 'b' },
			{ t: 5400, text: 'c' }
		],
		{ lastT: first.lastT, seenAtLast: first.seenAtLast, max: 4 }
	);
	assert.equal(second.added, 2);
	assert.deepEqual(
		second.lines.map((line) => [line.t, line.text]),
		[
			[5200, 'b'],
			[5200, 'b'],
			[5200, 'b'],
			[5400, 'c']
		]
	);
	assert.equal(isErrorLine('fatal: disk full'), true);
	assert.equal(isErrorLine('ready on port 3000'), false);
});

test('journaux : au rétablissement, une ligne déjà vue après la chute se compte avec elle', () => {
	const row = (/** @type {number} */ t, /** @type {string} */ text, n = 1) => ({
		t,
		last: t,
		n,
		text,
		err: false
	});
	const merged = mergeRows(
		[row(FALL - MIN, 'essai 1'), row(FALL + MIN, 'essai 2', 3)],
		[row(FALL + 2 * MIN, 'essai 9', 4), row(FALL + 3 * MIN, 'revenu')],
		FALL
	);
	assert.deepEqual(
		merged.map(({ text, n }) => [text, n]),
		[
			['essai 1', 1],
			['essai 2', 7],
			['revenu', 1]
		]
	);
});

test('signatures : la racine d’abord, les plus précises d’abord, près de la chute seulement', () => {
	const row = (/** @type {string} */ text, t = FALL - 1000) => ({
		t,
		last: t,
		n: 1,
		text,
		err: true
	});
	assert.deepEqual(
		signatureOf(
			[
				{ name: 'vpn', rows: [row('connection refused'), row('AUTH_FAILED')] },
				{ name: 'torrent', rows: [row('no space left on device')] }
			],
			FALL
		),
		{ id: 'vpn-auth', container: 'vpn', line: 'AUTH_FAILED' }
	);
	assert.equal(
		signatureOf([{ name: 'a', rows: [row('ENOSPC', FALL - 40 * MIN)] }], FALL),
		null,
		'une erreur d’il y a 40 min n’explique pas la chute'
	);
	assert.equal(
		signatureOf([{ name: 'a', facts: { running: false, exit: 137, oom: true } }], FALL)?.id,
		'oom'
	);
	assert.equal(
		signatureOf([{ name: 'a', facts: { running: false, exit: 137 } }], FALL)?.id,
		'killed'
	);
	// musl (Alpine) et Go le disent autrement que glibc.
	for (const text of [
		'getaddrinfo api.example.org: [Errno -3] Try again',
		'getaddrinfo ENOTFOUND db',
		'ping: bad address: Name does not resolve',
		'dial tcp: lookup db on 127.0.0.11:53: server misbehaving'
	])
		assert.equal(signatureOf([{ name: 'a', rows: [row(text)] }], FALL)?.id, 'dns', text);
	// Un NFS « soft » dont le serveur se tait, ou un disque qui lâche ; un délai DNS reste du DNS.
	for (const [text, id] of [
		['OSError: writing /data/heartbeat: [Errno 5] I/O error', 'io-error'],
		["cp: error writing '/mnt/nas/a': Input/output error", 'io-error'],
		['Error: EIO: i/o error, write', 'io-error'],
		['dial tcp: lookup db on 127.0.0.11:53: i/o timeout', 'dns'],
		// Un dataset pas monté : le dossier est vide. « FileNotFoundError » n'est pas « ENOTFOUND ».
		["FileNotFoundError: [Errno 2] No such file or directory: '/data/state'", 'missing-file'],
		["Error: ENOENT: no such file or directory, open '/photos/.immich'", 'missing-file']
	])
		assert.equal(signatureOf([{ name: 'a', rows: [row(text)] }], FALL)?.id, id, text);
	// Un point d'entrée absent le dit aussi : l'état (code 127) passe avant la ligne.
	assert.equal(
		signatureOf(
			[
				{
					name: 'a',
					facts: { running: false, exit: 127 },
					rows: [row('exec /entrypoint.sh: no such file or directory')]
				}
			],
			FALL
		)?.id,
		'not-found'
	);
	assert.equal(signatureOf([{ name: 'a', facts: { running: true, exit: 0 } }], FALL), null);
	// En marche derrière une tuile muette : figé, sauf si son journal dit autre chose.
	const frozen = { running: true, exit: 0, answers: false };
	assert.equal(signatureOf([{ name: 'a', facts: frozen }], FALL)?.id, 'frozen');
	assert.equal(
		signatureOf([{ name: 'a', facts: frozen, rows: [row('database is locked')] }], FALL)?.id,
		'db-locked'
	);
	assert.equal(new Set(SIGNATURES.map(({ id }) => id)).size, SIGNATURES.length);
	assert.equal(
		describeSignature({ id: 'oom', container: 'vpn' })?.cmd,
		'docker stats --no-stream vpn'
	);
	assert.equal(describeSignature({ id: 'disparue', container: 'vpn' }), null);
});

/** @type {any[]} */
const CHAIN = [
	{ id: 'host:pve', kind: 'host', name: 'pve', parent: null },
	{ id: 'guest:docker', kind: 'guest', name: 'docker', parent: 'host:pve' },
	{ id: 'container:vpn', kind: 'container', name: 'vpn', parent: 'guest:docker', down: true },
	{ id: 'container:torrent', kind: 'container', name: 'torrent', parent: 'container:vpn' },
	{ id: 'service:vpn', kind: 'service', name: 'vpn', parent: 'container:vpn', down: true },
	{
		id: 'service:torrent',
		kind: 'service',
		name: 'torrent',
		parent: 'container:torrent',
		down: true
	}
];

test('chaîne : le sujet d’une alerte, puis la racine et ce qui en dépend', () => {
	const of = (/** @type {string} */ id, tile = /** @type {string | undefined} */ (undefined)) =>
		subjectOf({ id }, CHAIN, tile)?.id;
	assert.equal(of('service:vpn'), 'service:vpn');
	assert.equal(of('incident:vpn'), 'container:vpn');
	assert.equal(of('containers'), 'container:vpn');
	assert.equal(of('stuck', 'torrent'), 'service:torrent');
	assert.equal(of('ups'), undefined);
	const lanes = lanesOf(CHAIN, CHAIN[5], FALL);
	assert.deepEqual(
		lanes.map(({ id, depth, root = false, from }) => [id, depth, root, from]),
		[
			['host:pve', 0, false, null],
			['guest:docker', 1, false, null],
			['container:vpn', 2, true, FALL],
			['service:vpn', 3, false, FALL],
			['container:torrent', 3, false, null],
			['service:torrent', 4, false, FALL]
		],
		'les tombés d’abord, chacun suivi de ce qu’il porte'
	);
	assert.deepEqual(containersOf(lanes), ['vpn', 'torrent']);
	// Un conteneur tombe à son tour, la racine revient.
	const later = CHAIN.map((link) =>
		link.id === 'container:vpn'
			? { ...link, down: false }
			: link.id === 'container:torrent'
				? { ...link, down: true }
				: link
	);
	assert.equal(followLanes(lanes, CHAIN, FALL + MIN), false);
	assert.equal(followLanes(lanes, later, FALL + 2 * MIN), true);
	assert.equal(lanes[2].to, FALL + 2 * MIN);
	assert.equal(lanes[4].from, FALL + 2 * MIN);
	// Elle retombe : c'est la même panne, son début ne bouge pas.
	followLanes(lanes, CHAIN, FALL + 3 * MIN);
	assert.deepEqual([lanes[2].from, lanes[2].to], [FALL, null]);
	const loop = [
		{ id: 'a', kind: 'container', name: 'a', parent: 'b', down: true },
		{ id: 'b', kind: 'container', name: 'b', parent: 'a' }
	];
	assert.equal(lanesOf(/** @type {any} */ (loop), /** @type {any} */ (loop[0]), FALL).length, 2);
});

test('courbes : deux relevés bout à bout, sans doublon', () => {
	assert.deepEqual(
		extendTraces(
			[{ name: 'CPU', unit: '%', points: [[1, 10]] }],
			[{ name: 'CPU', unit: '%', points: [[1, 10], [2, 20]] }] // prettier-ignore
		)[0].points,
		[
			[1, 10],
			[2, 20]
		]
	);
});

test('changements : une image nouvelle, une section de config, jamais l’apparence', () => {
	const first = imageChanges({}, [{ name: 'vpn', imageId: 'sha256:1', label: '1.0' }], FALL);
	assert.deepEqual(first.changes, [], 'le premier relevé ne fait qu’apprendre');
	const gone = imageChanges(first.known, [], FALL);
	const back = imageChanges(gone.known, [{ name: 'vpn', imageId: 'sha256:2', label: '1.1' }], FALL);
	assert.deepEqual(back.changes, [{ t: FALL, kind: 'image', name: 'vpn', from: '1.0', to: '1.1' }]);
	assert.deepEqual(
		imageChanges(first.known, [{ name: 'vpn', imageId: 'sha256:2', label: '1.0' }], FALL)
			.changes[0],
		{ t: FALL, kind: 'image', name: 'vpn', from: '1.0 (1)', to: '1.0 (2)' },
		'une image refaite sous la même étiquette'
	);
	assert.deepEqual(
		configSections(
			{ providers: { a: 1 }, appearance: { theme: 'x' }, layouts: {} },
			{ providers: { a: 2 }, appearance: { theme: 'y' }, alerts: {} }
		),
		['providers', 'alerts']
	);
});

test('place : la première et les cinq dernières d’une même panne, puis les plus vieilles', () => {
	const entry = (/** @type {number} */ i, key = 'a', bytes = 10) => ({
		id: `${key}${i}`,
		key,
		t: FALL + i,
		end: FALL + i,
		closed: true,
		title: '',
		severity: 'critical',
		sig: null,
		fresh: false,
		bytes,
		file: true
	});
	const many = Array.from({ length: 8 }, (_, i) => entry(i));
	assert.deepEqual([...dropped(many, FALL)], ['a1', 'a2']);
	assert.deepEqual([...dropped([entry(0, 'a'), entry(1, 'b'), entry(2, 'c')], FALL, 20)], ['a0']);
	assert.deepEqual([...dropped([entry(0)], FALL + 400 * 86_400_000)], ['a0']);
});

test('retours : chaque naissance avec sa durée et sa capture, la plus récente d’abord', () => {
	const events = [
		{ t: 1, kind: 'open', id: 'a' },
		{ t: 2, kind: 'worse', id: 'a' },
		{ t: 3, kind: 'open', id: 'b' },
		{ t: 5, kind: 'resolved', id: 'a', durationMs: 4 },
		{ t: 9, kind: 'open', id: 'a' }
	];
	const entries = /** @type {any} */ ([
		{ id: 'x', key: 'a', t: 1, sig: 'oom', fresh: true, file: true }
	]);
	assert.deepEqual(returnsOf(events, entries, 'a'), [
		{ t: 9, durationMs: null, sig: null, id: null, fresh: false },
		{ t: 1, durationMs: 4, sig: 'oom', id: 'x', fresh: true }
	]);
	const one = (fresh = true) => ({ fresh, id: 'x' });
	assert.equal(followsUpdates([one(), one(), one()]), 3);
	assert.equal(followsUpdates([one(), one(), one(false)]), 0);
	assert.equal(followsUpdates([one(), one()]), 0);
});

test('habitude : cinq fois à la même heure, minuit compris', () => {
	const night = (/** @type {number} */ d, /** @type {number} */ h, /** @type {number} */ m) =>
		new Date(2026, 10, d, h, m).getTime();
	const habit = habitOf([
		night(1, 23, 55),
		night(2, 0, 5),
		night(3, 23, 58),
		night(4, 0, 2),
		night(5, 0, 0),
		night(6, 14, 0)
	]);
	assert.deepEqual([habit?.hits, habit?.total, habit?.minute], [5, 6, 0]);
	assert.equal(habitOf([1, 2, 3, 4].map((d) => night(d, 3, 0))), null);
	assert.equal(habitOf([1, 2, 3, 4, 5, 6, 7, 8].map((d) => night(d, d * 2, 0))), null);
});

test('diagnostic : le texte copié ne nomme pas le réseau, et tait les journaux verrouillés', () => {
	const text = pseudonymize(
		'nas.example.org 192.0.2.10 puis 192.0.2.10, 192.0.2.11, aa:bb:cc:dd:ee:ff, moi@example.net, badexample.org',
		['nas.example.org', '192.0.2.10']
	);
	assert.equal(text, 'DOMAINE-1 HÔTE-1 puis HÔTE-1, HÔTE-2, MAC-1, EMAIL-1, badexample.org');
	const box = {
		title: 'vpn tombé',
		meta: '2 services touchés',
		severity: 'critical',
		t: FALL,
		end: FALL + 14 * MIN,
		lanes: lanesOf(CHAIN, CHAIN[2], FALL),
		traces: [{ name: 'RAM', unit: '%', points: [[FALL - 20 * MIN, 50], [FALL, 90]] }], // prettier-ignore
		containers: [
			{ name: 'vpn', facts: { label: '1.0', status: 'exited', exit: 1, oom: false, restarts: 4 } }
		],
		changes: [{ t: FALL - MIN, kind: 'image', name: 'vpn', from: '0.9', to: '1.0' }],
		signature: { id: 'vpn-auth', container: 'vpn', line: 'AUTH_FAILED' },
		logs: { vpn: [{ t: FALL - 4000, last: FALL, n: 42, text: 'AUTH_FAILED', err: true }] }
	};
	const report = reportText(box, []);
	for (const part of [
		'INCIDENT : vpn tombé',
		'durée : 14 min',
		'<- racine',
		'RAM : 50 -> 90 %',
		'image 0.9 -> 1.0',
		'SIGNATURE RECONNUE : Identifiants VPN refusés (AUTH_FAILED)',
		'−4 s AUTH_FAILED (x 42)'
	])
		assert.ok(report.includes(part), part);
	const locked = reportText(
		{ ...box, logs: { vpn: [] }, signature: { id: 'vpn-auth', container: 'vpn' } },
		[]
	);
	assert.ok(!locked.includes('AUTH_FAILED'));
	assert.equal(spanWords(7440_000), '2 h 04');
});

test('conteneur : jamais ses variables d’environnement', () => {
	const facts = containerFacts({
		State: {
			Status: 'exited',
			Running: false,
			ExitCode: 137,
			OOMKilled: true,
			StartedAt: '0001-01-01T00:00:00Z'
		},
		RestartCount: 2,
		Config: {
			Tty: false,
			Image: 'ghcr.io/example/app:1.4.2',
			Env: ['TOKEN=hunter2'],
			Labels: {
				secret: 'hunter2',
				'org.opencontainers.image.source': 'https://github.com/example/app'
			}
		},
		Path: '/bin/app',
		Args: ['--password=hunter2']
	});
	assert.ok(!JSON.stringify(facts).includes('hunter2'));
	assert.deepEqual([facts.exit, facts.oom, facts.restarts, facts.running], [137, true, 2, false]);
	assert.deepEqual(
		[facts.image, facts.version, facts.project, facts.startedAt],
		['ghcr.io/example/app:1.4.2', '1.4.2', 'https://github.com/example/app', null]
	);
});

test('conteneur : lu par Portainer, en GET, dans la fenêtre demandée', async () => {
	/** @type {[string, any][]} */
	const calls = [];
	const reader = createContainerReader(
		'portainer',
		{ url: 'https://portainer.example.org', key: 'k' },
		/** @type {any} */ (
			async (/** @type {string} */ url, /** @type {any} */ options) => {
				calls.push([url, options]);
				if (url.includes('/logs'))
					return { status: 200, buffer: frame('2026-12-04T03:11:00Z bonjour\n') };
				return url.includes('absent')
					? { status: 404, body: '' }
					: { status: 200, body: '{"State":{"Running":true}}' };
			}
		)
	);
	assert.equal((await reader.inspect({ id: 'abc', environment: 3 })).running, true);
	const lines = await reader.logs({ id: 'abc', environment: 3 }, { since: 1000 });
	assert.deepEqual(
		lines.map(({ text }) => text),
		['bonjour']
	);
	assert.equal(
		calls[0][0],
		'https://portainer.example.org/api/endpoints/3/docker/containers/abc/json'
	);
	assert.match(calls[1][0], /logs\?.*timestamps=1.*since=1000/);
	assert.ok(calls.every(([, options]) => !options.method && options.headers['X-API-Key'] === 'k'));
	await assert.rejects(reader.inspect({ id: 'absent', environment: 3 }), /404/);
});
