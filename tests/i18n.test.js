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
import { tickerItems } from '#lib/providers/events.js';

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
