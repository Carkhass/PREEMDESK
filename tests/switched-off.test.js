import { test } from 'node:test';
import assert from 'node:assert/strict';
import { switchedOff } from '#lib/providers/switched-off.js';

const sources = [
	{ name: 'proxmox', kind: 'proxmox', config: { url: 'https://10.0.0.7:8006' } },
	{ name: 'pve-garage', kind: 'proxmox', config: { url: 'https://10.0.0.8:8006' } },
	{ name: 'sonarr', kind: 'sonarr', config: { url: 'http://sonarr:8989' } }
];
const items = [
	{ name: 'Proxmox 2', href: 'https://pve-garage.example.org', ping: 'https://10.0.0.8:8006' },
	{ name: 'Glances 2', href: 'http://10.0.0.8:61208' },
	{ name: 'Sonarr', href: 'https://sonarr.example.org', ping: 'http://sonarr:8989' },
	{ name: 'Wiki', href: 'https://wiki.example.org' }
];

test('éteint : une tuile et la source à la même adresse sont la même chose', () => {
	const quiet = switchedOff(['service:Proxmox 2'], sources, items);
	assert.deepEqual(quiet.sources, ['pve-garage']);
	// Seule l'API se tait : les autres tuiles de la machine restent surveillées.
	assert.deepEqual(quiet.tiles, { 'Proxmox 2': '' });
	assert.deepEqual(quiet.ids, ['service:Proxmox 2', 'source:pve-garage']);
	assert.deepEqual(switchedOff(['source:sonarr'], sources, items).tiles, { Sonarr: 'sonarr' });
});

test("éteint : un hôte emporte les tuiles de sa machine, le premier s'appelle host", () => {
	assert.deepEqual(switchedOff(['pve-garage/host'], sources, items).tiles, {
		'Proxmox 2': 'pve-garage',
		'Glances 2': 'pve-garage'
	});
	const first = switchedOff(['host'], sources, items);
	assert.deepEqual(first.sources, ['proxmox']);
	assert.deepEqual(first.ids, ['source:proxmox']);
	assert.deepEqual(switchedOff([], sources, items), { sources: [], tiles: {}, ids: [] });
});
