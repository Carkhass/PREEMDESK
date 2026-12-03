import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOURCES } from '#lib/sources/index.js';
import { DEFAULTS } from '#lib/theme/appearance.js';
import { resolveLayout } from '#lib/widgets/layout.js';
import { KIND_LOGOS, LOGOS, logoOf } from '#lib/widgets/services/logos.js';

test('chaque source a son logo, tracé dans les formes connues', () => {
	for (const { id } of SOURCES) assert.ok(LOGOS[id], id);
	for (const [id, shapes] of Object.entries(LOGOS))
		for (const shape of shapes) assert.match(shape, /^[abstlmfg] M[^N]*$/, id);
	for (const [kind, id] of Object.entries(KIND_LOGOS)) assert.ok(LOGOS[id], kind);
});

test('le logo se reconnaît au nom, puis à l’adresse, sinon une puce', () => {
	const of = (/** @type {string} */ name, href = '') => logoOf({ name, href });
	assert.equal(of('Home Assistant'), 'homeassistant');
	assert.equal(of('Pi-hole'), 'pihole');
	assert.equal(of("What's Up Docker"), 'wud');
	assert.equal(of('Speedtest Tracker'), 'speedtest-tracker');
	assert.equal(of('Proxmox Backup Server'), 'pbs');
	assert.equal(of('pve2'), 'proxmox');
	assert.equal(of('Sonarr 4K'), 'sonarr');
	assert.equal(of('Météo'), 'weather');
	// Un bout de mot ne compte pas.
	assert.equal(of('Backup'), 'service');
	assert.equal(of('Séries', 'https://sonarr.example.org'), 'sonarr');
	assert.equal(of('Séries', 'http://192.0.2.10:8989'), 'service');
	assert.equal(logoOf({ name: 'Jeu', icon: 'minecraft' }), 'minecraft');
	assert.equal(of('haos12.1'), 'homeassistant');
	// Un service passe avant un nom de chose, quel que soit l'ordre.
	assert.equal(of('NAS Synology'), 'synology');
	assert.equal(of('NAS-01'), 'nas');
	assert.equal(of('Caméras ×2'), 'camera');
	assert.equal(of('gluetun-slskd'), 'vpn');
	// Sans service reconnu : ce que l'appelant propose, ou rien.
	assert.equal(logoOf({ name: 'AI-Debian' }, 'machine'), 'machine');
	assert.equal(logoOf({ name: 'Blog', href: 'https://example.org' }, ''), '');
});

test('le réglage vaut pour chaque carte à logos, dans un onglet aussi', () => {
	const types = ['services', 'flow', 'topology', 'guests', 'links', 'alerts', 'tabs'];
	const layout = /** @type {any} */ ({ widgets: types.map((type) => ({ type })), mobile: [] });
	const options = (/** @type {boolean} */ serviceLogos) =>
		resolveLayout(layout, { ...DEFAULTS, serviceLogos })[0].main.map((slot) => slot.options);
	assert.deepEqual(
		options(true).map(({ logos }) => logos),
		[true, true, true, true, true, undefined, undefined]
	);
	assert.equal(options(false)[1].logos, false);
	assert.equal(options(false)[6].inner.links.logos, false);
	assert.equal(options(true)[6].inner.topology.logos, true);
});
