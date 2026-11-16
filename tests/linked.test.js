import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupsWithout, sourceOfTile, tileNameOf, tileNamed } from '#lib/ui/settings/linked.js';
import { sourceById } from '#lib/config/sources.js';

const groups = [
	{ group: 'média', items: [{ name: 'Jellyfin', href: 'https://jf.example.org' }] },
	{
		group: 'système',
		items: [
			{ name: 'Proxmox', href: 'https://pve.example.org', severity: 'critique' },
			{ name: 'Proxmox 2', href: 'https://pve2.example.org' },
			{ name: 'Pi-hole', href: 'https://dns.example.org/admin/' }
		]
	}
];
const states = [
	{ id: 'proxmox', kind: 'proxmox', configured: true },
	{ id: 'proxmox-2', kind: 'proxmox', configured: true },
	{ id: 'pihole', kind: 'pihole', configured: true },
	{ id: 'jellyfin', kind: 'jellyfin', configured: false }
];

test('réglages : une API et sa tuile se retrouvent par le nom que l’ajout donne à la tuile', () => {
	assert.equal(tileNameOf('Proxmox', 'proxmox', 'proxmox'), 'Proxmox');
	assert.equal(tileNameOf('Proxmox', 'proxmox-2', 'proxmox'), 'Proxmox 2');
	assert.equal(tileNamed(groups, 'pi-hole ')?.href, 'https://dns.example.org/admin/');
	assert.equal(tileNamed(groups, 'Plex'), null);

	assert.equal(sourceOfTile(states, sourceById, 'Proxmox 2')?.id, 'proxmox-2');
	assert.equal(sourceOfTile(states, sourceById, 'Pi-hole')?.id, 'pihole');
	assert.equal(sourceOfTile(states, sourceById, 'Jellyfin'), null, 'une API non configurée');
	assert.equal(sourceOfTile(states, sourceById, 'Minecraft'), null);

	const left = groupsWithout(groups, 'Proxmox');
	assert.deepEqual(
		left[1].items.map((item) => item.name),
		['Proxmox 2', 'Pi-hole']
	);
	assert.ok(left.flatMap((group) => group.items).every((item) => item.was === item.name));
	assert.ok(left.flatMap((group) => group.items).every((item) => !('severity' in item)));
});
