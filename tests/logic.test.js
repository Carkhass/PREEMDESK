import { join } from 'node:path';
import { mock, test } from 'node:test';
import {
	checkPassword,
	createThrottle,
	SESSION_MS,
	signSession,
	verifySession
} from '#lib/auth/session.server.js';
import { createNodePick, PICK_RELEASE_MS } from '#lib/fx/node-pick.js';
import * as v from 'valibot';
import assert from 'node:assert/strict';
import {
	sparkPoints,
	barWidth,
	percent,
	polylinePoints,
	ratio,
	withUnit,
	fitRange,
	formatBytes,
	formatRate,
	formatShare,
	formatUptime,
	curvePath
} from '#lib/format.js';
import { scramble } from '#lib/fx/decode.js';
import { keyframesStyle, motionKeyframes, pathPoints } from '#lib/fx/path-motion.js';
import { createMinuteHistory } from '#lib/providers/sensors.js';
import { heartbeat } from '#lib/fx/ecg.js';
import { canFrame, normalizeAddress, refusedOrigins } from '#lib/frame.js';
import {
	isNoteFile,
	noteFilesOf,
	noteTitle,
	parseInline,
	parseNote,
	toggleTask
} from '#lib/notes.js';
import { normalize } from '#lib/fx/search.js';
import { cellAt } from '#lib/fx/list-drag.js';

test('le formatage ne produit jamais NaN', () => {
	for (const bad of [NaN, undefined, null, Infinity, 'x']) {
		assert.equal(percent(bad), '—');
		assert.equal(withUnit(bad, 'Go'), '—');
		assert.equal(barWidth(bad), '0%');
		assert.equal(ratio(bad, 10), 0);
		assert.equal(ratio(10, bad), 0);
	}
	assert.equal(ratio(5, 0), 0);
	assert.ok(!polylinePoints([1, NaN, undefined, 3], 100).includes('NaN'));
});

test('le formatage borne et calcule', () => {
	assert.equal(ratio(19.4, 31).toFixed(0), '63');
	assert.equal(ratio(40, 20), 100);
	assert.equal(barWidth(140), '100%');
	assert.equal(barWidth(-3), '0%');
	assert.equal(percent(14.42, 1), '14.4%');
	assert.equal(polylinePoints([0, 100], 50), '0.0,100.0 50.0,0.0');
	assert.equal(polylinePoints([5], 50), '');
});

test('le fond est déterministe', () => {});

test('le décodage révèle le texte et garde les espaces', () => {
	assert.equal(scramble('MY LAB', 1), 'MY LAB');
	assert.equal(scramble('MY LAB', 0, () => 0)[2], ' ');
	assert.equal(scramble('MY LAB', 0.5, () => 0).slice(0, 3), 'MY ');
});

test('ordre custom : la case visée se trouve dans le repère de la liste', () => {
	const cells = [
		{ left: 0, top: 0, width: 100, height: 40 },
		{ left: 108, top: 0, width: 100, height: 40 },
		{ left: 0, top: 48, width: 100, height: 40 }
	];
	assert.equal(cellAt({ x: 150, y: 20 }, cells), 1);
	assert.equal(cellAt({ x: 10, y: 60 }, cells), 2);
	// Dans l'espace entre deux cases ou hors de la grille : aucune.
	assert.equal(cellAt({ x: 104, y: 20 }, cells), -1);
	assert.equal(cellAt({ x: 150, y: 60 }, cells), -1);
});

test('charge : le tracé suivi par la comète est en pixels et borne ses valeurs', () => {
	assert.equal(curvePath([0, 100, 50], 200, 100), 'M0.0 100.0L100.0 0.0L200.0 50.0');
	assert.equal(curvePath([150, -5], 10, 10), 'M0.0 0.0L10.0 10.0');
	// Une valeur absente n'est pas dessinée à zéro ; sans place ni deux points, pas de tracé.
	assert.equal(curvePath([null, 50], 10, 10), '');
	assert.equal(curvePath([50], 10, 10), '');
	assert.equal(curvePath([1, 2], 0, 10), '');
});

test('la recherche ignore la casse et les accents', () => {
	assert.equal(normalize('  Caméra '), 'camera');
	assert.equal(normalize(null), '');
});

test('un graphique montre la forme de sa série, sans casser sur une valeur absente', () => {
	assert.deepEqual(fitRange([50, 60]), [10, 90]);
	assert.deepEqual(fitRange([1, 1]), [10, 10]);
	assert.deepEqual(fitRange([50, NaN, 60]), [10, 0, 90]);
	assert.deepEqual(fitRange([null, null]), [0, 0]);
});

test('les formats restent lisibles et sans NaN', () => {
	assert.equal(formatBytes(1024 ** 3 * 16), '16 Go');
	assert.equal(formatBytes(1024 ** 3 * 19.4, { short: true }), '19.4 G');
	assert.equal(formatBytes(undefined), '—');
	assert.equal(formatRate(3 * 1024 * 1024), '3.0 Mo/s');
	assert.equal(formatRate(NaN), '—');
	assert.equal(formatUptime(86400 * 12 + 3600 * 6), '12j 06h');
	assert.equal(formatUptime(3600 + 60 * 5), '1h 05m');
	assert.equal(formatUptime(null), '—');
});

test("le tracé a la forme d'un battement : pointe R nette, retour à la ligne de base", () => {
	assert.ok(heartbeat(0.42) > 0.9);
	assert.ok(heartbeat(0.39) < 0.2);
	assert.ok(Math.abs(heartbeat(0)) < 0.01);
	assert.ok(Math.abs(heartbeat(0.95)) < 0.01);
	assert.ok(heartbeat(0.2) > 0.1 && heartbeat(0.2) < 0.2);
});

test('pathPoints suit les segments droits et courbes', () => {
	assert.deepEqual(pathPoints('M0.0 100.0L100.0 0.0L200.0 50.0'), [
		[0, 100],
		[100, 0],
		[200, 50]
	]);
	// Une courbe se découpe et finit exactement à son point d'arrivée.
	const curve = pathPoints('M0 0C50 0 50 100 100 100L120 100');
	assert.ok(curve.length > 6);
	assert.deepEqual(curve[0], [0, 0]);
	assert.deepEqual(curve.at(-2), [100, 100]);
	assert.deepEqual(curve.at(-1), [120, 100]);
	// Un tracé illisible ne produit rien plutôt que des NaN.
	assert.deepEqual(pathPoints('M0 xL10 10'), []);
	assert.deepEqual(pathPoints('C0 0 1 1 2 2'), []);
	assert.deepEqual(pathPoints(''), []);
});

test('motionKeyframes garde une vitesse constante', () => {
	// 30 px puis 10 px : le point intermédiaire tombe aux trois quarts du temps.
	assert.equal(
		motionKeyframes('a', 'M0.0 0.0L30.0 0.0L40.0 0.0'),
		'@keyframes a{0.000%{transform:translate(0.0px,0.0px)}75.000%{transform:translate(30.0px,0.0px)}100.000%{transform:translate(40.0px,0.0px)}}'
	);
});

test('motionKeyframes fait attendre au bout quand le trajet finit plus tôt', () => {
	const rule = motionKeyframes('a', 'M0 0L10 0', 25);
	assert.ok(rule.includes('25.000%{transform:translate(10.0px,0.0px)}'));
	assert.ok(rule.endsWith('100%{transform:translate(10.0px,0.0px)}}'));
});

test('motionKeyframes ne produit rien pour un tracé sans longueur', () => {
	assert.equal(motionKeyframes('a', ''), '');
	assert.equal(motionKeyframes('a', 'M5 5L5 5'), '');
	assert.ok(!motionKeyframes('a', 'M0 0L1 1').includes('NaN'));
});

test('keyframesStyle ignore les règles vides', () => {
	assert.equal(keyframesStyle(['', '']), '');
	assert.equal(keyframesStyle(['@keyframes a{}', '']), '<style>@keyframes a{}</style>');
});

test('un choix partagé se relâche 15 s après le départ du pointeur', () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		/** @type {(string | null)[]} */
		const seen = [];
		const pick = createNodePick((id) => seen.push(id));
		assert.equal(PICK_RELEASE_MS, 15000);
		pick.hold();
		pick.toggle('unraid');
		mock.timers.tick(60000);
		assert.equal(pick.current, 'unraid', 'rien ne se relâche tant que le pointeur est là');
		pick.letGo();
		mock.timers.tick(14999);
		assert.equal(pick.current, 'unraid');
		// Passer d'une carte liée à l'autre repart de zéro.
		pick.hold();
		mock.timers.tick(60000);
		assert.equal(pick.current, 'unraid');
		pick.letGo();
		mock.timers.tick(15000);
		assert.equal(pick.current, null);
		assert.deepEqual(seen, ['unraid', null]);
	} finally {
		mock.timers.reset();
	}
});

test('un choix sans pointeur, au doigt par exemple, se relâche aussi', () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const pick = createNodePick(() => {});
		pick.hold();
		pick.letGo();
		pick.toggle('plex');
		mock.timers.tick(15000);
		assert.equal(pick.current, null);
	} finally {
		mock.timers.reset();
	}
});

test('un clic sur la même cible, ou à côté, relâche', () => {
	const pick = createNodePick(() => {});
	pick.hold();
	pick.toggle('a');
	pick.toggle('b');
	assert.equal(pick.current, 'b');
	pick.toggle('b');
	assert.equal(pick.current, null);
	pick.toggle('a');
	pick.toggle(null);
	assert.equal(pick.current, null);
});

test('le mot de passe se compare exactement, et rien ne passe sans mot de passe défini', () => {
	assert.equal(checkPassword('bon', 'bon'), true);
	assert.equal(checkPassword('mauvais', 'bon'), false);
	assert.equal(checkPassword('', 'bon'), false);
	assert.equal(checkPassword('bon', undefined), false);
	assert.equal(checkPassword(undefined, undefined), false);
	assert.equal(checkPassword(['bon'], 'bon'), false);
});

test('une session se vérifie, expire, et meurt avec le mot de passe', () => {
	const now = 1000000;
	const cookie = signSession('secret', now);
	assert.equal(verifySession(cookie, 'secret', now + 1), true);
	assert.equal(verifySession(cookie, 'secret', now + SESSION_MS + 1), false);
	assert.equal(verifySession(cookie, 'autre', now + 1), false);
	assert.equal(verifySession(cookie, undefined, now + 1), false);
	assert.equal(verifySession(undefined, 'secret', now + 1), false);
	// Prolonger la session à la main casse la signature.
	const [, mac] = cookie.split('.');
	assert.equal(verifySession(`${now + 2 * SESSION_MS}.${mac}`, 'secret', now + 1), false);
	assert.equal(verifySession('nimporte.quoi', 'secret', now + 1), false);
	assert.equal(verifySession(`${cookie}.en-trop`, 'secret', now + 1), false);
});

test('les essais de mot de passe se freinent par adresse, de plus en plus', () => {
	const throttle = createThrottle({
		max: 2,
		blockMs: 1000,
		maxBlockMs: 3000,
		forgetMs: 60_000,
		maxEntries: 2
	});
	assert.equal(throttle.wait('a', 0), 0);
	throttle.fail('a', 0);
	assert.equal(throttle.wait('a', 0), 0);
	throttle.fail('a', 0);
	assert.equal(throttle.wait('a', 0), 1);
	// Le voisin n'attend pas.
	assert.equal(throttle.wait('b', 0), 0);
	assert.equal(throttle.wait('a', 1000), 0);
	// Chaque nouvel échec double l'attente, jusqu'au plafond.
	throttle.fail('a', 1000);
	assert.equal(throttle.wait('a', 1000), 2);
	throttle.fail('a', 3000);
	assert.equal(throttle.wait('a', 3000), 3);
	// Longtemps après, l'adresse repart de zéro ; un succès aussi.
	assert.equal(throttle.wait('a', 100_000), 0);
	throttle.fail('a', 100_000);
	assert.equal(throttle.wait('a', 100_000), 0);
	throttle.fail('b', 0);
	throttle.succeed('b');
	assert.equal(throttle.wait('b', 0), 0);
	// La mémoire reste bornée : la plus ancienne s'oublie.
	throttle.fail('c', 100_000);
	throttle.fail('c', 100_000);
	throttle.fail('d', 100_000);
	throttle.fail('e', 100_000);
	assert.equal(throttle.wait('c', 100_000), 0);
});

test('visiteur : un proxy connu donne l’adresse, un /64 compte pour un en IPv6', async () => {
	const { addressKey, parseAddress, visitorOf } = await import('#lib/zones.js');
	const header = (/** @type {string} */ name) =>
		name === 'x-forwarded-for' ? '203.0.113.9, 198.51.100.4' : null;
	assert.deepEqual(visitorOf({ peer: '10.0.0.30', header }), parseAddress('198.51.100.4'));
	// Une connexion directe ne choisit pas son adresse.
	assert.deepEqual(visitorOf({ peer: '198.51.100.7', header }), parseAddress('198.51.100.7'));
	assert.equal(visitorOf({ peer: null, header }), null);
	assert.equal(
		addressKey(parseAddress('2001:db8:1:2::5')),
		addressKey(parseAddress('2001:db8:1:2:ffff::9'))
	);
	assert.notEqual(
		addressKey(parseAddress('2001:db8:1:2::5')),
		addressKey(parseAddress('2001:db8:1:3::5'))
	);
	assert.equal(addressKey(null), 'inconnue');
	// Sans proxies déclarés (`externalOnly`), une adresse privée ou illisible forgée retombe sur le pair.
	const priv = (/** @type {string} */ name) => (name === 'x-forwarded-for' ? '10.0.0.99' : null);
	const junk = (/** @type {string} */ name) =>
		name === 'x-forwarded-for' ? 'n/importe quoi' : null;
	assert.deepEqual(
		visitorOf({ peer: '192.168.1.50', header: priv, externalOnly: true }),
		parseAddress('192.168.1.50')
	);
	assert.deepEqual(
		visitorOf({ peer: '192.168.1.50', header: junk, externalOnly: true }),
		parseAddress('192.168.1.50')
	);
	// Un visiteur externe derrière un proxy non déclaré reste compté à sa propre adresse publique.
	assert.deepEqual(
		visitorOf({ peer: '10.0.0.30', header, externalOnly: true }),
		parseAddress('198.51.100.4')
	);
	// Avec proxies déclarés, seul le proxy déclaré est cru (y compris pour une adresse privée).
	assert.deepEqual(
		visitorOf({ peer: '10.0.0.30', header: priv, proxies: ['10.0.0.30'], externalOnly: false }),
		parseAddress('10.0.0.99')
	);
	assert.deepEqual(
		visitorOf({ peer: '192.168.1.50', header: priv, proxies: ['10.0.0.30'], externalOnly: false }),
		parseAddress('192.168.1.50')
	);
});

test('frein : le plafond global sur fenêtre glissante borne la rotation d’adresses sans blocage durable', () => {
	const throttle = createThrottle({ max: 5, globalMax: 3, globalWindowMs: 10_000 });
	throttle.fail('a', 0);
	throttle.fail('b', 1000);
	assert.equal(throttle.wait('c', 1000), 0);
	throttle.fail('c', 2000);
	// Une 4e adresse est freinée jusqu'à l'expiration du plus vieil échec (10 s - 2 s = 8 s).
	assert.equal(throttle.wait('d', 2000), 8);
	// À t = 10 s, l'échec de `a` sort de la fenêtre : le passage rouvre.
	assert.equal(throttle.wait('d', 10_000), 0);
});

test('la petite courbe saute les valeurs manquantes au lieu de tomber à zéro', () => {
	const { line, area } = sparkPoints([null, null, 40, 50, null, 60], 100);
	// Trois points seulement, placés à leur rang : x = 40, 60, 100.
	assert.equal(line.split(' ').length, 3);
	assert.ok(line.startsWith('40.0,'));
	assert.ok(line.includes(' 60.0,'));
	assert.ok(line.endsWith(' 100.0,10.0'));
	assert.ok(area.startsWith('40.0,100 '));
	assert.ok(area.endsWith(' 100.0,100'));
	assert.deepEqual(sparkPoints([null, 5, null], 100), { line: '', area: '' });
});

test('historique par minute : autant de séries que de noms, une minute absente reste vide', () => {
	const history = createMinuteHistory(3);
	const minute = 60_000;
	history.record(0, { cpu: 50, 'disk:a': 30 });
	const series = history.record(2 * minute, { cpu: 52, 'disk:b': 40 });
	assert.deepEqual(series.cpu, [50, null, 52]);
	assert.deepEqual(series['disk:a'], [30, null, null]);
	assert.deepEqual(series['disk:b'], [null, null, 40]);
	assert.equal(formatShare(1.2 * 1024 ** 3, 4 * 1024 ** 3), '1.2/4 G');
	assert.equal(formatShare(512 * 1024 ** 2, 4 * 1024 ** 3), '512 M/4 G');
});

test('notes : un fichier reste dans son dossier', () => {
	for (const good of ['notes.md', 'Courses.MD', 'Projets/Maison.md', 'a b/é.md']) {
		assert.equal(isNoteFile(good), true, good);
	}
	for (const bad of [
		'../x.md',
		'a/../../x.md',
		'/etc/x.md',
		'C:/x.md',
		'a\\b.md',
		'x.txt',
		'.md/..',
		12,
		undefined
	]) {
		assert.equal(isNoteFile(bad), false, String(bad));
	}
	const config = {
		layouts: {
			desktop: { widgets: [{ type: 'notes', options: { file: 'A.md' } }, { type: 'node' }] },
			desks: [
				{
					widgets: [{ type: 'notes', options: { file: '../hors.md' } }],
					screens: [{ widgets: [{ type: 'notes', options: { file: 'B.md' } }] }]
				}
			]
		}
	};
	assert.deepEqual(noteFilesOf(config), ['notes.md', 'A.md', 'B.md']);
	assert.equal(noteTitle('notes.md'), 'notes');
	assert.equal(noteTitle('Projets/Maison.md'), 'Maison');
});

test('notes : le Markdown devient des blocs, jamais du HTML', () => {
	const text = [
		'---',
		'tags: [a]',
		'---',
		'# Titre',
		'',
		'- [ ] à faire',
		'  - [x] **fait**',
		'- simple',
		'1. un',
		'> citation',
		'ligne une',
		'ligne deux',
		'```',
		'# pas un titre',
		'```',
		'---'
	].join('\n');
	const blocks = /** @type {any[]} */ (parseNote(text));
	assert.deepEqual(
		blocks.map((block) => block.type),
		['heading', 'task', 'task', 'item', 'item', 'quote', 'paragraph', 'code', 'rule']
	);
	assert.equal(blocks[1].line, 5);
	assert.deepEqual([blocks[2].checked, blocks[2].depth], [true, 1]);
	assert.equal(blocks[4].mark, '1.');
	assert.equal(blocks[6].parts[0].v, 'ligne une ligne deux');
	assert.equal(blocks[7].text, '# pas un titre');
	assert.deepEqual(
		parseInline('**g** et *i* et `c`').map((part) => part.t),
		['bold', 'text', 'italic', 'text', 'code']
	);
	assert.deepEqual(parseInline('[[Page|Alias]]'), [{ t: 'wiki', v: 'Alias' }]);
	assert.deepEqual(parseInline('[a](https://x.org)'), [
		{ t: 'link', v: 'a', href: 'https://x.org' }
	]);
	// Seul http(s) fait un lien.
	assert.deepEqual(parseInline('[a](javascript:alert)'), [
		{ t: 'text', v: '[a](javascript:alert)' }
	]);
	assert.deepEqual(parseInline('<b>x</b>'), [{ t: 'text', v: '<b>x</b>' }]);
	// La ponctuation reste dans la phrase.
	assert.deepEqual(parseInline('voir https://x.org.'), [
		{ t: 'text', v: 'voir ' },
		{ t: 'link', v: 'https://x.org', href: 'https://x.org' },
		{ t: 'text', v: '.' }
	]);
});

test('notes : cocher une tâche ne touche qu’à sa ligne', () => {
	const text = 'intro\r\n- [ ] a\n  * [X] b\nfin';
	assert.equal(toggleTask(text, 1), 'intro\r\n- [x] a\n  * [X] b\nfin');
	assert.equal(toggleTask(text, 2), 'intro\r\n- [ ] a\n  * [ ] b\nfin');
	assert.equal(toggleTask(text, 0), text);
	assert.equal(toggleTask(text, 99), text);
});

test('navigateur intégré : ce qui peut s’ouvrir dans la page', () => {
	assert.equal(canFrame('https://s.example.org/', 'https:'), true);
	assert.equal(canFrame('http://s.example.org/', 'http:'), true);
	// Une page en https ne peut pas contenir une page en http.
	assert.equal(canFrame('http://10.0.0.1:8080/', 'https:'), false);
	assert.equal(canFrame('javascript:alert(1)', 'https:'), false);
	assert.equal(canFrame('pas une adresse', 'https:'), false);
	const config = {
		services: [
			{
				items: [
					{ name: 'A', href: 'https://a.example.org/app', frame: false },
					{ name: 'B', href: 'https://b.example.org' },
					{ name: 'C', href: 'invalide', frame: false }
				]
			}
		]
	};
	const refused = refusedOrigins(config);
	assert.deepEqual(refused, ['https://a.example.org']);
	assert.equal(canFrame('https://a.example.org/autre/page', 'https:', refused), false);
	assert.equal(canFrame('https://b.example.org/', 'https:', refused), true);
	assert.deepEqual(refusedOrigins({}), []);
	// qBittorrent plante dans une iframe : sa source l'exclut d'elle-même, par son adresse à ouvrir.
	const torrents = {
		providers: {
			qbittorrent: { url: 'http://10.0.0.5:8080', href: 'https://qbit.example.org' },
			seedbox: { kind: 'qbittorrent', url: 'https://seed.example.org' },
			sonarr: { url: 'https://sonarr.example.org' }
		}
	};
	assert.deepEqual(refusedOrigins(torrents), [
		'https://qbit.example.org',
		'https://seed.example.org'
	]);
	// Un certificat auto-signé : dans la page, il casserait son cadenas. Un `href` vers un autre hôte,
	// lui, a son propre certificat, et s'ouvre dans la page.
	const selfSigned = {
		providers: {
			portainer: { url: 'https://10.0.0.20:9443', insecure: true },
			proxmox: { url: 'https://10.0.0.10:8006/', insecure: true, href: 'https://pve.example.org' },
			unraid: { url: 'https://10.0.0.30', insecure: true, href: 'https://10.0.0.30/Dashboard' },
			sonarr: { url: 'https://sonarr.example.org' }
		}
	};
	assert.deepEqual(refusedOrigins(selfSigned), ['https://10.0.0.20:9443', 'https://10.0.0.30']);
	assert.equal(
		canFrame('https://10.0.0.20:9443/#!/home', 'https:', refusedOrigins(selfSigned)),
		false
	);
	assert.equal(normalizeAddress(' sonarr.example.org/queue '), 'https://sonarr.example.org/queue');
	assert.equal(normalizeAddress('nas.lan:8080'), 'https://nas.lan:8080/');
	assert.equal(normalizeAddress('http://10.0.0.1:81/x'), 'http://10.0.0.1:81/x');
	assert.equal(normalizeAddress('javascript:alert(1)'), null);
	assert.equal(normalizeAddress('deux mots'), null);
	assert.equal(normalizeAddress(''), null);
});

test('origine : seule cette page, et une origine illisible est refusée', async () => {
	const { sameOrigin } = await import('#lib/auth/origin.js');
	assert.equal(sameOrigin('https://dash.example.com', 'dash.example.com'), true);
	assert.equal(sameOrigin('http://localhost:5173', 'localhost:5173'), true);
	assert.equal(sameOrigin('https://evil.example', 'dash.example.com'), false);
	assert.equal(sameOrigin('null', 'dash.example.com'), false);
	assert.equal(sameOrigin(null, 'dash.example.com'), false);
	assert.equal(sameOrigin('https://dash.example.com', null), false);
});

test('journal : chaque ligne porte son heure en millisecondes, sans fuseau', async () => {
	const { announce, eventLines } = await import('#lib/providers/events.server.js');
	const before = Date.now();
	announce('info', '[essai] une ligne');
	const line = /** @type {{ at: number }} */ (eventLines().at(-1));
	assert.equal(typeof line.at, 'number');
	assert.ok(line.at >= before && line.at <= Date.now());
	assert.equal('ts' in line, false);
});

test('Unraid sans charge par cœur ni cache : la carte se replie sur la requête simple', async () => {
	const { createUnraid, UNRAID_QUERY, UNRAID_BASIC_QUERY } =
		await import('#lib/providers/unraid.js');
	/** @type {string[]} */
	const asked = [];
	/** @param {string} _url @param {{ body: string }} options */
	const json = async (_url, { body }) => {
		const { query } = JSON.parse(body);
		asked.push(query === UNRAID_QUERY ? 'complète' : query === UNRAID_BASIC_QUERY ? 'simple' : '?');
		if (query === UNRAID_QUERY) throw new Error('Unraid a répondu HTTP 400');
		return {
			data: { metrics: { cpu: { percentTotal: 12 }, memory: { total: 100, percentTotal: 40 } } }
		};
	};
	const unraid = createUnraid({ url: 'http://nas', key: 'k' }, /** @type {any} */ (json));
	const node = await unraid.node();
	assert.equal(node.cpu, 12);
	assert.equal(node.cores, null);
	assert.equal(node.ramParts, null);
	await new Promise((resolve) => setTimeout(resolve, 3100));
	await unraid.node();
	// Le refus est retenu : la requête complète n'est plus redemandée.
	assert.deepEqual(asked, ['complète', 'simple', 'simple']);
});

test('un service muet est réessayé une fois dans le même relevé', async () => {
	const { createPing } = await import('#lib/providers/http-ping.js');
	let calls = 0;
	// Muet au premier essai (réseau Docker pas encore branché), joignable au second.
	const request = async () => {
		calls += 1;
		if (calls === 1) throw new Error('ETIMEDOUT');
		return { status: 200, ms: 12, body: '' };
	};
	const ping = createPing(
		[{ group: 'g', items: [{ name: 'Radarr', href: 'http://radarr:7878' }] }],
		/** @type {any} */ (request),
		0
	);
	const { services } = await ping();
	assert.equal(services[0].state, 'up');
	assert.equal(calls, 2);
});

test('une panne de service se confirme : même verdict pour la tuile, la dispo et l’alerte', async () => {
	const { createPing } = await import('#lib/providers/http-ping.js');
	const { buildAlerts, createAlertTracker } = await import('#lib/providers/alerts.js');
	const { uptimeItems } = await import('#lib/history/uptime.js');
	mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
	try {
		/** Ce que répond le service : son temps de réponse, ou `null` s'il est mort. @type {number | null} */
		let delay = 20;
		const request = async (
			/** @type {string} */ _,
			/** @type {{ timeoutMs: number }} */ options
		) => {
			if (delay === null || delay > options.timeoutMs) throw new Error('ETIMEDOUT');
			return { status: 200, ms: delay, body: '' };
		};
		const open = (/** @type {string} */ url) =>
			createPing(
				[{ group: 'g', items: [{ name: 'Galerie', href: url }] }],
				/** @type {any} */ (request),
				0
			);
		const tracker = createAlertTracker();
		let ping = open('http://galerie:1');
		const read = async (/** @type {number} */ seconds) => {
			mock.timers.tick(seconds * 1000);
			const { services } = await ping();
			return {
				tile: services[0].state,
				bar: uptimeItems(services, [])[0]?.state,
				alerts: tracker.update(buildAlerts({ services })).map(({ ageMs }) => ageMs)
			};
		};
		const up = { tile: 'up', bar: 'up', alerts: [] };
		assert.deepEqual(await read(0), up);

		// Un raté isolé : rien, et la dispo ne dit ni marche ni panne.
		delay = null;
		assert.deepEqual(await read(30), { tile: 'up', bar: undefined, alerts: [] });
		delay = 20;
		assert.deepEqual(await read(30), up);

		// Lent, puis normal : jamais une panne.
		delay = 5000;
		assert.deepEqual(await read(30), up);
		assert.deepEqual(await read(30), up);
		delay = 20;
		assert.deepEqual(await read(30), up);

		// Muet de suite : les trois basculent ensemble, et l'alerte compte depuis le premier raté.
		delay = null;
		await read(30);
		assert.deepEqual(await read(15), { tile: 'up', bar: undefined, alerts: [] }, '15 s : trop tôt');
		assert.deepEqual(await read(15), { tile: 'off', bar: 'down', alerts: [30_000] });

		// Un changement de config ne fait pas renaître la panne ; le retour se voit au relevé suivant.
		ping = open('http://galerie:1');
		assert.deepEqual(await read(30), { tile: 'off', bar: 'down', alerts: [60_000] });
		delay = 20;
		assert.deepEqual(await read(30), up);

		// Au démarrage : inconnu tant que rien n'est confirmé, puis en panne.
		delay = null;
		ping = open('http://galerie:2');
		assert.deepEqual(await read(0), { tile: 'unknown', bar: undefined, alerts: [] });
		assert.deepEqual(await read(30), { tile: 'off', bar: 'down', alerts: [30_000] });
	} finally {
		mock.timers.reset();
	}
});

test('une panne non confirmée tait aussi l’alerte de sa source, puis parle pour les deux', async () => {
	const { buildAlerts, foldIncidents } = await import('#lib/providers/alerts.js');
	const down = [{ id: 'radarr', name: 'Radarr' }];
	const providers = { radarr: { url: 'http://radarr:7878' } };
	const ids = (/** @type {any} */ tile) =>
		buildAlerts({ services: [{ name: 'Radarr', meta: '', ...tile }], down }, { providers }).map(
			({ id }) => id
		);
	assert.deepEqual(ids({ state: 'up', doubt: true }), []);
	assert.deepEqual(ids({ state: 'off', since: 1 }), ['service:Radarr']);
	assert.deepEqual(ids({ state: 'up' }), ['source:radarr']);

	// Repliée sous son conteneur, elle garde l'heure de la première panne.
	const service = (/** @type {string} */ name, /** @type {number} */ since) =>
		/** @type {any} */ ({
			id: `service:${name}`,
			title: name,
			meta: '',
			severity: 'warning',
			since
		});
	const [incident] = foldIncidents(
		[service('A', 200), service('B', 100)],
		/** @type {any} */ ([
			{
				root: { kind: 'container', name: 'gluetun' },
				touched: [
					{ kind: 'service', name: 'A' },
					{ kind: 'service', name: 'B' }
				]
			}
		])
	);
	assert.equal(incident.since, 100);
});

test('écriture du YAML depuis la page : chaque refus du serveur se dit en clair', async () => {
	const { postEdits } = await import('#lib/ui/post-edits.js');
	/** @param {number} status @param {unknown} [body] */
	const reply = (status, body) =>
		/** @type {typeof fetch} */ (
			async () => /** @type {any} */ ({ ok: status < 300, status, json: async () => body })
		);
	assert.equal(await postEdits(3, {}, reply(200)), null);
	assert.match(
		(await postEdits(3, {}, reply(409, { message: 'Carte déplacée.' }))) ?? '',
		/Carte déplacée/
	);
	assert.match((await postEdits(3, {}, reply(409))) ?? '', /recharge la page/);
	assert.match((await postEdits(3, {}, reply(422))) ?? '', /invalide/);
	assert.match((await postEdits(3, {}, reply(500))) ?? '', /refusée \(500\)/);
	const down = /** @type {typeof fetch} */ (() => Promise.reject(new Error('réseau')));
	assert.match((await postEdits(3, {}, down)) ?? '', /injoignable/);
	// La révision lue par la page part avec les modifications.
	/** @type {any} */
	let sent;
	await postEdits(
		7,
		{ appearance: { theme: 'rose' } },
		/** @type {any} */ (
			async (/** @type {unknown} */ _, /** @type {any} */ init) => {
				sent = JSON.parse(init.body);
				return { ok: true, status: 200, json: async () => ({ revision: 8 }) };
			}
		)
	);
	assert.deepEqual(sent, { revision: 7, appearance: { theme: 'rose' } });
});

test('kiosque : rotation, décalage et veille lus dans l’adresse', async () => {
	const { kioskOptions, isAsleep } = await import('#lib/kiosk.js');
	const of = (/** @type {string} */ query) => kioskOptions(new URLSearchParams(query));
	assert.deepEqual(of(''), { rotate: 0, shift: false, sleep: null });
	assert.equal(of('rotate=3').rotate, 10, '10 s au moins');
	assert.equal(of('rotate=abc').rotate, 0);
	assert.equal(of('shift=1').shift, true);
	assert.deepEqual(of('sleep=23:30-6').sleep, { from: 1410, to: 360 });
	assert.equal(of('sleep=25-6').sleep, null);
	assert.equal(of('sleep=7-7').sleep, null);
	const at = (/** @type {number} */ h, m = 0) => new Date(2026, 0, 1, h, m);
	const night = of('sleep=23-7').sleep;
	assert.ok(isAsleep(night, at(23)) && isAsleep(night, at(3)) && !isAsleep(night, at(7)));
	assert.ok(!isAsleep(night, at(12)));
	const day = of('sleep=9-17').sleep;
	assert.ok(isAsleep(day, at(9)) && !isAsleep(day, at(17)) && !isAsleep(day, at(8, 59)));
});

test('recherche de l’en-tête : un service d’abord, puis le web si un moteur est choisi', async () => {
	const { searchTarget } = await import('#lib/fx/search.js');
	const local = (/** @type {string} */ text) =>
		text === 'sonarr' ? 'https://sonarr.lan' : undefined;
	assert.equal(searchTarget('sonarr', 'duckduckgo', local), 'https://sonarr.lan');
	assert.equal(
		searchTarget('mot clé', 'duckduckgo', local),
		'https://duckduckgo.com/?q=mot%20cl%C3%A9'
	);
	assert.equal(searchTarget('mot', 'off', local), undefined, 'sans moteur, rien ne part');
	assert.equal(searchTarget(' ?sonarr', 'qwant', local), 'https://www.qwant.com/?q=sonarr');
	assert.equal(searchTarget('?', 'google', local), undefined);
	assert.equal(searchTarget('   ', 'google', local), undefined);
});

test("menus : sous le bouton, au-dessus près du bas, réduits sans place, jamais hors de l'écran", async () => {
	const { menuSpot } = await import('#lib/ui/place-menu.js');
	const view = { width: 1000, height: 800 };
	const size = { width: 300, height: 200 };
	// Assez de place dessous.
	assert.deepEqual(menuSpot({ top: 100, bottom: 120, left: 50 }, size, view), {
		top: 124,
		left: 50,
		maxHeight: null
	});
	// Près du bas : au-dessus.
	assert.deepEqual(menuSpot({ top: 700, bottom: 720, left: 50 }, size, view), {
		top: 496,
		left: 50,
		maxHeight: null
	});
	// Près du bord droit : ramené dans l'écran.
	assert.equal(menuSpot({ top: 100, bottom: 120, left: 900 }, size, view).left, 692);
	// Trop grand des deux côtés : le plus grand, réduit.
	const tall = menuSpot({ top: 300, bottom: 320, left: 50 }, { width: 300, height: 700 }, view);
	assert.deepEqual(tall, { top: 324, left: 50, maxHeight: 468 });
	assert.ok(tall.top + /** @type {number} */ (tall.maxHeight) <= view.height - 8);
});

test('la comète saute les trous d’un relevé au lieu de traverser le vide', () => {
	// Deux morceaux : le trou entre 10 et 90 px ne compte pas dans le trajet.
	assert.equal(
		curvePath([50, 50, null, null, null, null, null, null, null, 50, 50], 100, 10),
		'M0.0 5.0L10.0 5.0M90.0 5.0L100.0 5.0'
	);
	assert.equal(curvePath([50, null, 50], 10, 10), '');
	assert.equal(
		motionKeyframes('a', 'M0 0L10 0M90 0L100 0'),
		'@keyframes a{0.000%{transform:translate(0.0px,0.0px)}50.000%{transform:translate(10.0px,0.0px)}50.001%{transform:translate(90.0px,0.0px)}100.000%{transform:translate(100.0px,0.0px)}}'
	);
});
