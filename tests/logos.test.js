import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOURCES } from '#lib/sources/index.js';
import { LOGOS, logoOf } from '#lib/widgets/services/logos.js';

test('chaque source a son logo, tracé dans les formes connues', () => {
	for (const { id } of SOURCES) assert.ok(LOGOS[id], id);
	for (const [id, shapes] of Object.entries(LOGOS))
		for (const shape of shapes) assert.match(shape, /^[abstlmfg] M[^N]*$/, id);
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
});
