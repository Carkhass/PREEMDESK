import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnonymizer, inlineCssVars } from '../src/lib/export/svg-export.js';
import { cleanRoleLine, layoutBlueprint } from '../src/lib/widgets/topology/blueprint.js';

test('createAnonymizer : masque IPs, MACs, domaines privés et noms de façon cohérente', () => {
	const anon = createAnonymizer();
	assert.equal(anon.ip('192.168.1.42'), '192.0.2.1');
	assert.equal(anon.ip('192.168.1.42'), '192.0.2.1');
	assert.equal(anon.ip('10.0.0.5'), '192.0.2.2');
	assert.equal(anon.mac('AA:BB:CC:11:22:33'), '02:00:00:00:00:01');
	assert.equal(anon.name('pve-dell', 'host'), 'node-01');
	assert.equal(anon.name('pve-dell', 'host'), 'node-01');
	assert.equal(anon.name('INTERNET', 'internet'), 'INTERNET');

	const scrubbed = anon.scrub('Hôte 192.168.1.42 (aa:bb:cc:11:22:33) sur caddy.lab.arpa');
	assert.ok(!scrubbed.includes('192.168.1.42'));
	assert.ok(!scrubbed.toLowerCase().includes('aa:bb:cc:11:22:33'));
	assert.ok(!scrubbed.includes('lab.arpa'));
	assert.ok(scrubbed.includes('192.0.2.1'));
});

test('inlineCssVars : résout les variables CSS et replis', () => {
	const res = inlineCssVars('stroke: var(--acc); fill: var(--missing, #111);', {
		'--acc': '#ffd400'
	});
	assert.equal(res, 'stroke: #ffd400; fill: #111;');
});

test('layoutBlueprint : génère les 4 zones, châssis hôtes + invités, pistes sans collision et anonymisation', () => {
	const sample = {
		nodes: [
			{ id: 'home', kind: 'clients', name: 'MAISON', state: 'up' },
			{ id: 'internet', kind: 'internet', name: 'INTERNET', state: 'up' },
			{ id: 'router', kind: 'router', name: 'Freebox', state: 'up', ip: '192.168.1.254' },
			{
				id: 'dns',
				kind: 'dns',
				name: 'AdGuard',
				state: 'up',
				role: 'DNS · invité 104',
				sub: 'invité 104'
			},
			{ id: 'proxy', kind: 'proxy', name: 'Caddy', state: 'up', ip: '192.168.1.20' },
			{ id: 'vpn', kind: 'vpn', name: 'Gluetun', state: 'up' },
			{ id: 'nas', kind: 'nas', name: 'Unraid', state: 'up', ip: '192.168.1.30', full: 74 },
			{
				id: 'host',
				kind: 'host',
				name: 'pve-dell',
				state: 'up',
				ip: '192.168.1.10',
				cpu: 12,
				ram: 64
			},
			{
				id: '101',
				kind: 'guest',
				guest: '101',
				name: 'sonarr-vm',
				state: 'up',
				ip: '192.168.1.21',
				services: 'Sonarr, Radarr'
			},
			{
				id: '102',
				kind: 'guest',
				guest: '102',
				name: 'frigate-lxc',
				state: 'up',
				ip: '192.168.1.22',
				services: '0'
			},
			{
				id: '103',
				kind: 'guest',
				guest: '103',
				name: 'plex-lxc',
				state: 'up',
				ip: '192.168.1.23'
			}
		],
		links: [
			{ from: 'internet', to: 'router', kind: 'wan', text: '1G' },
			{ from: 'home', to: 'dns', kind: 'dns', text: 'résolution' },
			{ from: 'home', to: 'proxy', kind: 'https', text: '36 Ko/s' },
			{ from: 'home', to: '103', kind: 'direct', text: 'plex direct' },
			{ from: 'router', to: 'proxy', kind: 'https', text: 'TLS' },
			{ from: 'vpn', to: 'internet', kind: 'vpn', text: '19 Ko/s' },
			{ from: 'internet', to: 'vpn', kind: 'vpn', text: '30 Ko/s' },
			{ from: 'vpn', to: '102', kind: 'vpn', text: '19 Ko/s' },
			{ from: 'host', to: 'nas', kind: 'storage' }
		],
		volumes: [{ name: 'array', source: 'unraid', value: '14 To / 20 To', pct: 70 }],
		lanDevices: {
			list: [
				{
					name: 'Yanni Phone',
					link: 'wifi',
					online: true,
					ip: '192.168.1.50',
					mac: 'aa:11:22:33:44:55',
					kind: 'phone'
				},
				{
					name: 'Switch Bureau',
					link: 'wired',
					online: true,
					ip: '192.168.1.2',
					mac: 'bb:11:22:33:44:55',
					kind: 'network'
				}
			]
		}
	};

	const full = layoutBlueprint(sample, { showLan: true, anonymized: false });
	assert.ok(full.topCards.length >= 2);
	assert.ok(full.coreCards.length >= 1);
	assert.equal(full.chassis.length, 1);
	assert.equal(full.vmCards.length, 3);
	assert.ok(full.clusterFrame);
	assert.equal(full.treeBranches.length, 4); // 1 tronc + 3 branches invités
	assert.ok(full.storagePanel);
	assert.equal(full.storagePanel.volumes[0].percent, 70);
	assert.ok(full.lanPanel);
	assert.ok(full.busLines.length >= 2);
	assert.equal(full.stats.lanOnline, 2);
	assert.equal(cleanRoleLine('DNS · invité 104', 'invité 104'), 'DNS · invité 104');

	const frigate = full.vmCards.find((v) => v.id === '102');
	assert.equal(frigate?.bulletServices.length, 0);

	// Aucune paire de pilules focus ne se chevauche lorsque home, vpn ou 102 (guest) est isolé
	const cardBoxes = [...full.topCards, ...full.coreCards, ...full.chassis, ...full.vmCards].map(
		(b) => ({ x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y + b.h })
	);

	for (const id of ['home', 'vpn', '102']) {
		const pills = full.focusLinksOf(id).filter((l) => l.label);
		const rects = pills.map((l) => ({
			x1: l.lx - (l.label.length * 9.2 + 26) / 2,
			x2: l.lx + (l.label.length * 9.2 + 26) / 2,
			y1: l.ly - 13,
			y2: l.ly + 13
		}));
		for (let i = 0; i < rects.length; i += 1) {
			const a = rects[i];
			for (const c of cardBoxes) {
				const hitCard = a.x1 < c.x2 && a.x2 > c.x1 && a.y1 < c.y2 && a.y2 > c.y1;
				assert.equal(hitCard, false, `Pilule sur carte pour ${id}`);
			}
			for (let j = i + 1; j < rects.length; j += 1) {
				const b = rects[j];
				const overlap = a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
				assert.equal(overlap, false, `Pilules en collision pour ${id}`);
			}
		}
	}

	const anon = layoutBlueprint(sample, { showLan: true, anonymized: true });
	const serialized = JSON.stringify(anon);
	assert.ok(!serialized.includes('192.168.'));
	assert.ok(!serialized.includes('pve-dell'));
	assert.ok(!serialized.includes('sonarr-vm'));
	assert.ok(!serialized.includes('Yanni Phone'));
	assert.ok(!serialized.includes('Sonarr'));
});
