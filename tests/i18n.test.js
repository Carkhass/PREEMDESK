import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setLocale, t } from '#lib/i18n/t.js';
import { MESSAGES } from '#lib/i18n/messages.js';
import { stuckTorrentsAlert } from '#lib/providers/alerts.js';
import { uptimeKumaAlert } from '#lib/providers/uptimekuma.js';
import { notifyRequest } from '#lib/notify/notify.js';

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
