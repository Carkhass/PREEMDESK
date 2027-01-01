import { parse } from 'svelte/compiler';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { locale, setLocale, t } from '#lib/i18n/t.js';
import { MESSAGES } from '#lib/i18n/messages.js';
import { ownDocKeys } from '#lib/config/key-docs.js';
import { DOCS_EN } from '#lib/config/key-docs.en.js';
import { SOURCES } from '#lib/sources/index.js';
import { SOURCES_EN } from '#lib/sources/sources.en.js';
import { stuckTorrentsAlert } from '#lib/providers/alerts.js';
import { uptimeKumaAlert } from '#lib/providers/uptimekuma.js';
import { notifyRequest } from '#lib/notify/notify.js';
import { formatBytes, formatRate, formatUptime } from '#lib/format.js';
import { diffEvents, tickerItems } from '#lib/providers/events.js';

test('t : pluriel de la langue, valeurs remplacées, repli sur le français puis sur la clé', () => {
	setLocale('fr-FR');
	assert.equal(t('alert.containers', { n: 0 }), '0 conteneur en panne');
	assert.equal(t('alert.containers', { n: 2 }), '2 conteneurs en panne');
	setLocale('en-GB');
	assert.equal(t('alert.containers', { n: 0 }), '0 containers down');
	assert.equal(t('alert.containers', { n: 1 }), '1 container down');
	assert.equal(t('nope.key'), 'nope.key');
	setLocale('de-DE');
	assert.equal(t('alert.service.down', { name: 'Plex' }), 'Plex ne répond plus');
	setLocale(undefined);
	assert.equal(t('time.d', { n: 3 }), '3 j');
});

test('t : les règles de pluriel se construisent une fois par langue, et suivent son changement', (ctx) => {
	const real = Intl.PluralRules;
	let built = 0;
	class Counted extends real {
		/** @param {string} lang */
		constructor(lang) {
			super(lang);
			built += 1;
		}
	}
	Object.assign(Intl, { PluralRules: Counted });
	ctx.after(() => {
		Object.assign(Intl, { PluralRules: real });
		setLocale(undefined);
	});
	for (let i = 0; i < 20; i += 1) {
		setLocale('fr-FR');
		assert.equal(t('alert.containers', { n: 0 }), '0 conteneur en panne');
		setLocale('en-GB');
		assert.equal(t('alert.containers', { n: 0 }), '0 containers down');
	}
	assert.ok(built <= 2, `${built} constructions pour deux langues`);
});

test('catalogue : chaque clé française a son anglais, avec les mêmes valeurs', () => {
	const names = (/** @type {any} */ entry) =>
		typeof entry === 'function'
			? null
			: [...JSON.stringify(entry).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
	for (const [key, fr] of Object.entries(MESSAGES.fr)) {
		assert.ok(key in MESSAGES.en, `anglais manquant : ${key}`);
		const en = names(MESSAGES.en[key]);
		const own = names(fr);
		if (en && own) assert.deepEqual([...new Set(en)], [...new Set(own)], key);
	}
});

test('alertes et notifications suivent la langue de `locale`', () => {
	setLocale('en-GB');
	const stuck = stuckTorrentsAlert({ stuck: ['a', 'b'], stalledDays: 3 });
	assert.equal(stuck?.title, '2 downloads stalled for over 3 d');
	assert.equal(stuck?.short, '2 stalled');
	const down = { total: 1, up: 0, down: 1 };
	const row = {
		name: 'x',
		state: /** @type {const} */ ('down'),
		type: 'http',
		ms: null,
		certDays: null
	};
	const probes = uptimeKumaAlert({ ...down, rows: [row], label: 'Gatus' });
	assert.equal(probes?.title, '1 Gatus monitor down');
	const { init } = notifyRequest(
		{ kind: 'webhook', url: 'https://example.com/' },
		{
			test: false,
			opened: [],
			resolved: [
				{ id: 'a', title: 'Plex is not responding', severity: 'warning', durationMs: 7_200_000 }
			]
		}
	);
	assert.match(String(init.body), /Plex is not responding: resolved after 2 h/);
	setLocale('fr-FR');
	assert.equal(
		uptimeKumaAlert({ ...down, rows: [row], label: 'Uptime Kuma' })?.title,
		"1 sonde d'Uptime Kuma en panne"
	);
});

test('t : le texte français sert de clé, ses deux formes pour un pluriel, la locale entière pour les dates', () => {
	setLocale('en-GB');
	assert.equal(t('Gérer les desks'), 'Manage desks');
	assert.equal(t({ one: '{n} résultat', other: '{n} résultats' }, { n: 1 }), '1 result');
	assert.equal(t('Texte sans traduction, {n} fois', { n: 2 }), 'Texte sans traduction, 2 fois');
	assert.equal(locale(), 'en-GB');
	setLocale('fr-FR');
	assert.equal(t({ one: '{n} résultat', other: '{n} résultats' }, { n: 3 }), '3 résultats');
	assert.equal(t('Gérer les desks'), 'Gérer les desks');
	setLocale('pas une locale !');
	assert.equal(locale(), 'fr-FR');
	setLocale('de-DE');
	assert.equal(locale(), 'fr-FR');
});

test("interface : chaque t('…') de src a sa traduction anglaise", () => {
	// Le catalogue lui-même parle de t('…') dans ses commentaires.
	const files = readdirSync('src', { recursive: true }).filter(
		(file) => /\.(js|svelte)$/.test(String(file)) && !/i18n/.test(String(file))
	);
	/** @type {string[]} */
	const missing = [];
	for (const file of files) {
		const text = readFileSync(join('src', String(file)), 'utf8');
		assert.ok(!/\bt\(\s*`/.test(text), `${file} : t() prend un texte fixe, pas un gabarit`);
		const keys = [
			...[...text.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]),
			...[
				...text.matchAll(
					/\bt\(\s*\{\s*one:\s*(['"])(?:\\.|(?!\1).)*\1,\s*other:\s*(['"])((?:\\.|(?!\2).)*)\2/g
				)
			].map((m) => m[3])
		];
		for (const key of keys.map((one) => one.replace(/\\(.)/g, '$1')))
			if (!(key in MESSAGES.en)) missing.push(`${file} : ${key}`);
	}
	assert.deepEqual(missing, []);
});

test('aide YAML et fiches de sources : chaque clé et chaque source a son anglais', () => {
	const missingDocs = ownDocKeys().filter((key) => !(key in DOCS_EN));
	assert.deepEqual(missingDocs, []);
	/** @type {string[]} */
	const missingSources = [];
	for (const source of SOURCES) {
		const en = SOURCES_EN[source.id];
		if (!en?.help) missingSources.push(`${source.id} : help`);
		for (const key of Object.keys(source.docs)) {
			if (!en?.docs?.[key]) missingSources.push(`${source.id} : docs.${key || '(root)'}`);
		}
	}
	assert.deepEqual(missingSources, []);
});

test('unités (octets, débits, uptime) et bandeau NET//FEED suivent la langue', () => {
	try {
		setLocale('en-GB');
		assert.equal(formatBytes(13.6 * 1024 ** 3), '13.6 GB');
		assert.equal(formatBytes(254 * 1024 ** 2), '254 MB');
		assert.equal(formatRate(58 * 1024), '58 KB/s');
		assert.equal(formatUptime(8 * 86400), '8d 00h');
		const enItems = tickerItems({
			services: [
				{ name: 'a', state: 'up', meta: '' },
				{ name: 'b', state: 'up', meta: '' }
			],
			containers: { running: 5, total: 6, failing: [] },
			torrents: { total: 10, downloading: 2, stuck: [] },
			streams: [{ id: '1', title: 'x', user: 'u' }]
		});
		assert.ok(enItems.includes('services · 2 of 2 online'));
		assert.ok(enItems.includes('containers · 5 of 6 running'));
		assert.ok(enItems.includes('qbittorrent · 10 downloads · 2 downloading'));
		assert.ok(enItems.includes('now playing · 1 stream'));

		setLocale('fr-FR');
		assert.equal(formatBytes(13.6 * 1024 ** 3), '13.6 Go');
		assert.equal(formatRate(58 * 1024), '58 Ko/s');
		assert.equal(formatUptime(8 * 86400), '8j 00h');
		// Le bandeau nomme le client qui tient les téléchargements, pas toujours qBittorrent.
		assert.ok(
			tickerItems({
				torrents: { total: 4, downloading: 1, stuck: [], service: 'sabnzbd' }
			}).includes('sabnzbd · 4 téléchargements · 1 en cours')
		);
	} finally {
		setLocale('fr-FR');
	}
});

test('résumés du Terminal et du bandeau : le nom s’accorde pour 0, 1 et plusieurs, en français et en anglais', () => {
	/** @param {number} n */
	const said = (n) => {
		const services = Array.from({ length: 3 }, (_, i) => ({
			name: `s${i}`,
			state: i < n ? 'up' : 'off',
			meta: ''
		}));
		const snapshot = /** @type {any} */ ({
			services,
			containers: { running: n, total: 3, failing: [] },
			torrents: { total: n, downloading: n, stuck: [] }
		});
		const log = diffEvents(null, snapshot).lines.map((line) => line.text);
		const feed = tickerItems(snapshot);
		return [
			log.find((text) => text.startsWith('[ping]') && /sur 3|of 3/.test(text)),
			log.find((text) => /conteneur|container/.test(text)),
			log.find((text) => /téléchargement|download/.test(text)),
			feed.find((text) => /^cont/.test(text)),
			feed.find((text) => /téléchargement|download/.test(text))
		];
	};
	try {
		setLocale('fr-FR');
		assert.deepEqual(
			[0, 1, 2].map(said),
			[
				['0 service', '0 conteneur actif', '0 téléchargement', '0 actif'],
				['1 service', '1 conteneur actif', '1 téléchargement', '1 actif'],
				['2 services', '2 conteneurs actifs', '2 téléchargements', '2 actifs']
			].map(([up, running, torrents, active], n) => [
				`[ping] ${up} en ligne sur 3`,
				`[portainer] ${running} sur 3`,
				`[qbittorrent] ${torrents} · ${n} en cours`,
				`conteneurs · ${active} sur 3`,
				`qbittorrent · ${torrents} · ${n} en cours`
			])
		);
		setLocale('en-GB');
		assert.deepEqual(
			[0, 1, 2].map(said),
			['0 downloads', '1 download', '2 downloads'].map((torrents, n) => [
				`[ping] ${n} of 3 services online`,
				`[portainer] ${n} of 3 containers running`,
				`[qbittorrent] ${torrents} · ${n} downloading`,
				`containers · ${n} of 3 running`,
				`qbittorrent · ${torrents} · ${n} downloading`
			])
		);
	} finally {
		setLocale('fr-FR');
	}
});

/**
 * Ce qui garde du français hors de `t()`, exprès : les catalogues et les fiches (leur anglais est à côté), les
 * consignes au modèle, les données de démonstration et les pages de développement.
 */
const FRENCH_FILES =
	/i18n|key-docs|sources[\\/](?!.*\.server)|providers[\\/]mock|ticker[\\/]choom|blackbox[\\/]logs|assistant[\\/](chat|diagnose|journal|mask|mcp|reads\.server)\.js|routes[\\/](dev|demo)|panel-context/;
/** Des identifiants, des rubriques traduites par leur lecteur, des noms propres, et les deux branches françaises d'un choix de langue. */
const FRENCH_TEXTS =
	/^(Médias|Réseau|dégradé|réseau|système|Wikipédia.*|français|FRANÇAIS|fév|août|déc|le §|Bilan du §|Tu es l’assistant de supervision.*)$/;

test('interface et serveur : aucun texte accentué hors de t(), sauf une table traduite à la lecture', () => {
	/** @type {string[]} */
	const forgotten = [];
	for (const file of readdirSync('src', { recursive: true }).map(String)) {
		if (!/\.(js|svelte)$/.test(file) || FRENCH_FILES.test(file)) continue;
		const text = readFileSync(join('src', file), 'utf8');
		const source = file.endsWith('.js') ? `<script>${text}</script>` : text;
		/** @param {any} node @param {boolean} inside Dans une fonction. */
		const walk = (node, inside) => {
			if (!node || typeof node !== 'object') return;
			if (Array.isArray(node)) return node.forEach((one) => walk(one, inside));
			if (node.type === 'StyleSheet' || node.type === 'Comment') return;
			if (node.type === 'CallExpression' && node.callee.name === 't') {
				return walk(node.arguments.slice(1), inside);
			}
			const words =
				node.type === 'TemplateLiteral'
					? node.quasis.map((/** @type {any} */ part) => part.value.cooked).join('§')
					: node.type === 'Text'
						? node.data
						: node.type === 'Literal' && typeof node.value === 'string'
							? node.value
							: '';
			if (/[à-öø-ÿœÀ-ÖØ-ÞŒ]/.test(words) && !FRENCH_TEXTS.test(words)) {
				// Une constante de module se lit avant la langue : son texte se traduit à l'usage, `t(TABLE[clé])`.
				if (inside || !(words in MESSAGES.en)) forgotten.push(`${file} : ${words.trim()}`);
			}
			const within = inside || /Function/.test(node.type ?? '');
			for (const [key, child] of Object.entries(node)) {
				if (!/^(loc|metadata|leadingComments|trailingComments)$/.test(key)) walk(child, within);
			}
		};
		walk(parse(source, { modern: true }), false);
	}
	assert.deepEqual(forgotten, []);
});

test("t() n'est jamais masqué par une variable ou un paramètre local", () => {
	/** @param {any} pat */
	const hasT = (pat) => {
		if (!pat || typeof pat !== 'object') return false;
		if (pat.type === 'Identifier') return pat.name === 't';
		if (pat.type === 'ObjectPattern')
			return pat.properties.some((/** @type {any} */ p) => hasT(p.value ?? p.argument));
		if (pat.type === 'ArrayPattern') return pat.elements.some(hasT);
		if (pat.type === 'AssignmentPattern') return hasT(pat.left);
		if (pat.type === 'RestElement') return hasT(pat.argument);
		return false;
	};
	/** @type {string[]} */
	const shadowed = [];
	for (const file of readdirSync('src', { recursive: true }).map(String)) {
		if (!/\.(js|svelte)$/.test(file)) continue;
		const text = readFileSync(join('src', file), 'utf8');
		if (!/\bt\s*\(/.test(text)) continue;
		const source = file.endsWith('.js') ? `<script>${text}</script>` : text;
		let importsT = false;
		/** @param {any} node @param {boolean} isShadowed */
		const walk = (node, isShadowed) => {
			if (!node || typeof node !== 'object') return;
			if (Array.isArray(node)) return node.forEach((one) => walk(one, isShadowed));
			if (node.type === 'ImportDeclaration') {
				if (String(node.source?.value).includes('i18n/t.js')) {
					for (const s of node.specifiers ?? []) if (s.local?.name === 't') importsT = true;
				}
				return;
			}
			let nextShadow = isShadowed;
			if (/Function/.test(node.type ?? '') && (node.params ?? []).some(hasT)) nextShadow = true;
			if (node.type === 'BlockStatement') {
				for (const st of node.body ?? []) {
					if (
						st.type === 'VariableDeclaration' &&
						(st.declarations ?? []).some((/** @type {any} */ d) => hasT(d.id))
					) {
						nextShadow = true;
					}
				}
			}
			if (
				importsT &&
				nextShadow &&
				node.type === 'CallExpression' &&
				node.callee?.type === 'Identifier' &&
				node.callee.name === 't'
			) {
				shadowed.push(`${file}:${node.loc?.start?.line}`);
			}
			for (const [key, child] of Object.entries(node)) {
				if (!/^(loc|metadata|leadingComments|trailingComments|StyleSheet)$/.test(key)) {
					walk(child, nextShadow);
				}
			}
		};
		walk(parse(source, { modern: true }), false);
	}
	assert.deepEqual(shadowed, []);
});
