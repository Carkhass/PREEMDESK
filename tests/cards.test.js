import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardSource, freeSources, mobileKey } from '#lib/config/instances.js';
import { DEFAULTS } from '#lib/theme/appearance.js';
import { cameraShare, resolveLayout } from '#lib/widgets/layout.js';
import { addToPlateau } from '#lib/widgets/plateau.js';
import { DEFAULT_TABS, defaultTabs } from '#lib/widgets/types.js';
import { EditRefused, applyEdits } from '#lib/config/write.js';
import { mapCameras } from '#lib/providers/frigate.js';
import { mapGuestTraffic, mapMachines } from '#lib/providers/proxmox.js';
import {
	machinesOf,
	parseMachine,
	shownMachines,
	trafficMachinesOf
} from '#lib/widgets/traffic/machines.js';
import { EditsSchema } from '#lib/config/schema.js';
import * as v from 'valibot';

const INSTANCES = [
	{ name: 'proxmox', kind: 'proxmox' },
	{ name: 'unraid', kind: 'unraid' },
	{ name: 'pve-garage', kind: 'proxmox' },
	{ name: 'qbittorrent', kind: 'qbittorrent' }
];

test('plusieurs cartes du même type : chacune sa source, jamais deux fois la même', () => {
	// Sans `sources`, une carte à source unique lit la première déclarée pour son type.
	assert.equal(cardSource({ type: 'node' }, INSTANCES), 'proxmox');
	assert.equal(cardSource({ type: 'node', sources: ['unraid'] }, INSTANCES), 'unraid');
	// Une carte qui réunit plusieurs services n'a pas une source à elle.
	assert.equal(cardSource({ type: 'counters' }, INSTANCES), null);

	const desk = [{ type: 'node' }, { type: 'storage' }];
	assert.deepEqual(freeSources('node', desk, INSTANCES), ['unraid', 'pve-garage']);
	const two = [...desk, { type: 'node', sources: ['unraid'] }];
	assert.deepEqual(freeSources('node', two, INSTANCES), ['pve-garage']);
	// Pour changer la source d'une carte, la sienne ne compte pas : elle peut la garder.
	assert.deepEqual(freeSources('node', two, INSTANCES, 2), ['unraid', 'pve-garage']);
	// Une seule source qBittorrent : pas de deuxième carte Téléchargements.
	assert.deepEqual(freeSources('downloads', [{ type: 'downloads' }], INSTANCES), []);
	// Invités réunit les hyperviseurs qu'elle coche : ils ne se proposent plus à une autre carte Invités.
	const merged = [{ type: 'guests', sources: ['proxmox', 'pve-garage'] }];
	assert.deepEqual(freeSources('guests', merged, INSTANCES), ['unraid']);
	assert.deepEqual(freeSources('guests', merged, INSTANCES, 0), [
		'proxmox',
		'unraid',
		'pve-garage'
	]);
});

test('enregistrer le plateau écrit la source d’une carte posée en plus', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: node, x: 0, y: 0, w: 16, h: 18 } # le nœud',
		''
	].join('\n');
	const saved = applyEdits(text, {
		layouts: {
			desktop: {
				plateau: { cols: 60, rows: 40 },
				widgets: [
					{ type: 'node', x: 0, y: 0, w: 16, h: 18 },
					{ type: 'node', x: 16, y: 0, w: 16, h: 18, sources: ['unraid'] }
				]
			}
		}
	});
	assert.match(saved, /- \{ type: node, x: 0, y: 0, w: 16, h: 18 \} # le nœud/);
	assert.match(saved, /- \{ type: node, sources: \[ unraid \], x: 16, y: 0, w: 16, h: 18 \}/);
});

test('une carte posée en plus nomme sa source, et a sa place dans l’ordre du téléphone', () => {
	const layout = { plateau: { cols: 60, rows: 40 }, widgets: [] };
	const first = addToPlateau(layout, 'node');
	assert.ok(first);
	const second = /** @type {any} */ (addToPlateau(first, 'node', [], ['unraid']));
	assert.ok(second);
	assert.deepEqual(
		second.widgets.map((/** @type {any} */ widget) => widget.sources),
		[undefined, ['unraid']]
	);
	assert.equal(mobileKey(second.widgets[1]), 'node@unraid');

	// Sur téléphone, la carte Unraid passe avant celle de Proxmox si l'ordre le dit.
	const order = resolveLayout({ ...second, mobile: ['node@unraid', 'node'] }, DEFAULTS)
		.flatMap((column) => column.main)
		.sort((a, b) => a.order - b.order)
		.map((slot) => slot.dataKey);
	assert.deepEqual(order, ['node@unraid', 'node']);
	// Un ancien ordre par type range toujours les deux cartes.
	const legacy = resolveLayout({ ...second, mobile: ['node'] }, DEFAULTS).flatMap(
		(column) => column.main
	);
	assert.deepEqual(
		legacy.map((slot) => slot.order),
		[0, 0]
	);
});

test('plusieurs cartes Caméras : chacune ses caméras, la première vide montre le reste', () => {
	const widgets = [
		{ type: 'cameras' },
		{ type: 'cameras', id: 'cameras-2', options: { cams: ['jardin'] } },
		{ type: 'cameras', id: 'cameras-3' }
	];
	assert.deepEqual(cameraShare(widgets, 0), { taken: ['jardin'], rest: true });
	assert.deepEqual(cameraShare(widgets, 1), { taken: [], rest: false });
	// Une deuxième carte vide attend son choix : elle ne double pas la première.
	assert.deepEqual(cameraShare(widgets, 2), { taken: ['jardin'], rest: false });

	// Une deuxième carte Caméras sur la même source prend une identité à elle.
	const layout = { plateau: { cols: 60, rows: 40 }, widgets: [] };
	const one = /** @type {any} */ (addToPlateau(layout, 'cameras'));
	const two = /** @type {any} */ (addToPlateau(one, 'cameras'));
	assert.deepEqual(
		two.widgets.map((/** @type {any} */ w) => w.id),
		[undefined, 'cameras-2']
	);
});

test('la cadence des images d’une carte Caméras s’écrit, et se retire', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: cameras, x: 0, y: 0, w: 18, h: 9, options: { cams: [porte] } }',
		''
	].join('\n');
	const edit = { desk: 'main', layout: /** @type {const} */ ('desktop'), index: 0 };
	const live = applyEdits(text, { cardEvery: { ...edit, every: 0 } });
	assert.match(live, /options: \{ cams: \[ porte \], every: 0 \}/);
	const back = applyEdits(live, { cardEvery: { ...edit, every: null } });
	assert.match(back, /options: \{ cams: \[ porte \] \}/);
	const check = (/** @type {unknown} */ every) =>
		v.safeParse(EditsSchema, { revision: 1, cardEvery: { ...edit, every } }).success;
	assert.equal(check(30), true);
	assert.equal(check(7), false);
});

test('la durée de la courbe d’une carte Onduleur s’écrit, et 1 h ne s’écrit pas', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: ups, x: 0, y: 0, w: 18, h: 9 }',
		''
	].join('\n');
	const edit = { desk: 'main', layout: /** @type {const} */ ('desktop'), index: 0 };
	const year = applyEdits(text, { cardRange: { ...edit, range: 8760 } });
	assert.match(year, /options: \{ range: 8760 \}/);
	const back = applyEdits(year, { cardRange: { ...edit, range: null } });
	assert.doesNotMatch(back, /options/);
	const check = (/** @type {unknown} */ range) =>
		v.safeParse(EditsSchema, { revision: 1, cardRange: { ...edit, range } }).success;
	assert.equal(check(168), true);
	assert.equal(check(48), false);
});

test('le choix des caméras d’une carte s’écrit, sans doubler celles d’une autre', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: cameras, x: 0, y: 0, w: 18, h: 9 } # entrée',
		'      - { type: cameras, id: cameras-2, options: { cams: [jardin] }, x: 18, y: 0, w: 18, h: 9 }',
		''
	].join('\n');
	const edit = {
		desk: 'main',
		layout: /** @type {const} */ ('desktop'),
		index: 0,
		cams: ['porte']
	};
	const saved = applyEdits(text, { cardCams: edit });
	assert.match(
		saved,
		/- \{ type: cameras, x: 0, y: 0, w: 18, h: 9, options: \{ cams: \[ porte \] \} \} # entrée/
	);
	assert.throws(() => applyEdits(text, { cardCams: { ...edit, cams: ['jardin'] } }), EditRefused);
	// Tout décocher rend la carte au reste : ses options disparaissent si elles sont vides.
	const cleared = applyEdits(text, { cardCams: { ...edit, index: 1, cams: [] } });
	assert.match(cleared, /- \{ type: cameras, id: cameras-2, x: 18, y: 0, w: 18, h: 9 \}/);
	// Une carte d'un autre type à cette place : rien n'est écrit.
	assert.throws(
		() => applyEdits(text.replace('type: cameras, x: 0', 'type: node, x: 0'), { cardCams: edit }),
		EditRefused
	);
});

test('une détection récente anime la carte de sa caméra seulement', () => {
	const cams = mapCameras(
		['porte', 'jardin'],
		[{ camera: 'jardin', label: 'person', start_time: 995 }],
		{
			now: 1000
		}
	);
	assert.deepEqual(
		cams.cams.map((cam) => [cam.id, cam.recent]),
		[
			['porte', false],
			['jardin', true]
		]
	);
});

test('une nouvelle carte à onglets prend les vues que le desk n’affiche pas encore', () => {
	// Rien sur le desk : les onglets par défaut.
	assert.deepEqual(defaultTabs([]), DEFAULT_TABS);
	// Ressources est posée seule : la carte à onglets prend la vue suivante à la place.
	assert.deepEqual(defaultTabs([{ type: 'traffic' }]), ['flow', 'releases', 'calendar']);
	// Une autre carte à onglets montre déjà les siennes : pas de doublon.
	assert.deepEqual(defaultTabs([{ type: 'tabs', tabs: ['traffic', 'releases'] }]), [
		'flow',
		'calendar',
		'plex-now'
	]);
	// Une vue sans source n'est pas proposée.
	assert.deepEqual(
		defaultTabs([], (type) => type !== 'traffic'),
		['flow', 'releases', 'calendar']
	);
});

test('Ressources : chaque machine se nomme par sa source, et un invité par son numéro', () => {
	assert.deepEqual(parseMachine('proxmox'), { source: 'proxmox', vmid: '' });
	assert.deepEqual(parseMachine('pve-garage/101'), { source: 'pve-garage', vmid: '101' });
	for (const bad of ['', 'Proxmox', 'proxmox/', 'proxmox/abc', '../etc', 'proxmox/1/2', 42]) {
		assert.equal(parseMachine(bad), null, String(bad));
	}
	// Doublons et identifiants invalides écartés ; l'ordre de la carte est gardé.
	assert.deepEqual(machinesOf({ machines: ['proxmox/101', 'proxmox', 'proxmox/101', 'x y'] }), [
		'proxmox/101',
		'proxmox'
	]);

	// Le serveur relève toutes les machines que les cartes Charge nomment, sur tous les desks.
	const config = {
		layouts: {
			desktop: { widgets: [{ type: 'traffic', options: { machines: ['proxmox/101'] } }] },
			desks: [
				{
					widgets: [
						{ type: 'traffic', options: { machines: ['proxmox', 'proxmox/101'] } },
						{ type: 'node', options: { machines: ['proxmox/999'] } }
					]
				}
			]
		}
	};
	assert.deepEqual(trafficMachinesOf(config), ['proxmox/101', 'proxmox']);

	// Sans choix, la carte montre le nœud par défaut ; une machine sans relevé garde sa ligne.
	const data = {
		default: 'proxmox',
		machines: [
			{ id: 'proxmox', name: 'PVE' },
			{ id: 'proxmox/101', name: 'PLEX' }
		]
	};
	assert.deepEqual(
		shownMachines(data, []).map((m) => m.name),
		['PVE']
	);
	assert.deepEqual(
		shownMachines(data, ['proxmox/101', 'proxmox/404']).map((m) => [m.name, !!m.missing]),
		[
			['PLEX', false],
			['PROXMOX/404', true]
		]
	);
});

test('Ressources : la courbe d’un invité se compte sur ses propres cœurs et sa mémoire', () => {
	const guest = { vmid: 101, name: 'plex', type: 'lxc', maxcpu: 4, maxmem: 2 * 1024 ** 3 };
	const points = [
		{ time: 1000, cpu: 0.5, mem: 1024 ** 3, maxmem: 2 * 1024 ** 3, pressureiosome: 3 },
		{ time: 1060, cpu: 0.25, mem: 512 * 1024 ** 2, maxmem: 2 * 1024 ** 3, pressureiosome: 1 }
	];
	const traffic = mapGuestTraffic(points, guest);
	assert.equal(traffic.name, 'PLEX');
	assert.deepEqual(traffic.cpu, [50, 25]);
	assert.deepEqual(traffic.ram, [50, 25]);
	assert.deepEqual(traffic.io, [3, 1]);
	assert.equal(traffic.note, 'LXC 101 · 4 cœurs · 2 Go');
	// Sans pression relevée (Proxmox 8), pas de courbe i/o plutôt qu'une ligne plate.
	const old = mapGuestTraffic(
		points.map(({ pressureiosome, ...point }) => point),
		{ ...guest, type: 'qemu' }
	);
	assert.equal(old.io, null);
	assert.equal(old.kind, 'VM');

	// Au choix : le nœud d'abord, puis les invités dans l'ordre, sans les modèles.
	assert.deepEqual(
		mapMachines('pve-dell', [
			{ vmid: 105, name: 'docker', type: 'lxc', status: 'stopped' },
			{ vmid: 100, name: 'ha', type: 'qemu', status: 'running' },
			{ vmid: 900, name: 'modele', type: 'qemu', template: 1 }
		]).map((m) => `${m.id}:${m.name}:${m.kind}:${m.running}`),
		[':PVE-DELL:nœud:true', '100:HA:VM:true', '105:DOCKER:LXC:false']
	);
});

test('Ressources : le choix des machines s’écrit sur la carte, et vide la rend au nœud par défaut', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: traffic, x: 0, y: 0, w: 30, h: 10 } # charge',
		''
	].join('\n');
	const edit = {
		desk: 'main',
		layout: /** @type {const} */ ('desktop'),
		index: 0,
		machines: ['proxmox', 'proxmox/101']
	};
	const saved = applyEdits(text, { cardMachines: edit });
	assert.match(
		saved,
		/- \{ type: traffic, x: 0, y: 0, w: 30, h: 10, options: \{ machines: \[ proxmox, proxmox\/101 \] \} \} # charge/
	);
	const cleared = applyEdits(saved, { cardMachines: { ...edit, machines: [] } });
	assert.match(cleared, /- \{ type: traffic, x: 0, y: 0, w: 30, h: 10 \} # charge/);
	// Une autre carte à cette place : rien n'est écrit.
	assert.throws(
		() => applyEdits(text.replace('type: traffic', 'type: node'), { cardMachines: edit }),
		EditRefused
	);
	// L'API refuse un identifiant qui n'en est pas un, ou un doublon.
	const check = (/** @type {string[]} */ machines) =>
		v.safeParse(EditsSchema, { revision: 1, cardMachines: { ...edit, machines } }).success;
	assert.equal(check(['proxmox/101']), true);
	assert.equal(check(['../etc']), false);
	assert.equal(check(['proxmox', 'proxmox']), false);
});

test('Hyperviseur : la roue crantée écrit la vue choisie sur la carte, et garde les autres', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: node, x: 0, y: 0, w: 20, h: 12, options: { disks: hottest } } # hyperviseur',
		''
	].join('\n');
	const at = { desk: 'main', layout: /** @type {const} */ ('desktop'), index: 0 };
	const once = applyEdits(text, { cardViews: { ...at, views: { cpu: 'scope' } } });
	const twice = applyEdits(once, { cardViews: { ...at, views: { stacked: true } } });
	assert.match(
		twice,
		/- \{ type: node, x: 0, y: 0, w: 20, h: 12, options: \{ disks: hottest, cpu: scope, stacked: true \} \} # hyperviseur/
	);
	assert.throws(
		() =>
			applyEdits(text.replace('type: node', 'type: traffic'), {
				cardViews: { ...at, views: { cpu: 'scope' } }
			}),
		EditRefused
	);
	// L'API refuse une vue inconnue, ou une clé qui n'est pas une vue.
	const check = (/** @type {any} */ views) =>
		v.safeParse(EditsSchema, { revision: 1, cardViews: { ...at, views } }).success;
	assert.equal(check({ ram: 'matrix', metrics: 'chart' }), true);
	assert.equal(check({ cpu: 'donut' }), false);
	assert.equal(check({ file: '../etc' }), false);
});

test('roue crantée : ce qu’une carte masque s’écrit dans options.hide, vide l’efface', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: ups, x: 0, y: 0, w: 18, h: 8, options: { range: 24 } }',
		'      - { type: router, x: 18, y: 0, w: 18, h: 9 }',
		''
	].join('\n');
	const at = { desk: 'main', layout: /** @type {const} */ ('desktop') };
	const hidden = applyEdits(text, {
		cardHide: { ...at, index: 0, type: 'ups', hide: ['trend', 'battery'] }
	});
	assert.match(hidden, /options: \{ range: 24, hide: \[ trend, battery \] \}/);
	const router = applyEdits(text, {
		cardHide: { ...at, index: 1, type: 'router', hide: ['wifi'] }
	});
	assert.match(router, /h: 9, options: \{ hide: \[ wifi \] \} \}/);
	const back = applyEdits(router, { cardHide: { ...at, index: 1, type: 'router', hide: [] } });
	assert.match(back, /- \{ type: router, x: 18, y: 0, w: 18, h: 9 \}/);
	assert.throws(
		() => applyEdits(text, { cardHide: { ...at, index: 1, type: 'ups', hide: ['trend'] } }),
		EditRefused
	);
	// L'API refuse un bloc que la carte ne connaît pas, ou un doublon.
	const check = (/** @type {string} */ type, /** @type {string[]} */ hide) =>
		v.safeParse(EditsSchema, { revision: 1, cardHide: { ...at, index: 0, type, hide } }).success;
	assert.equal(check('ups', ['model', 'readout']), true);
	assert.equal(check('ups', ['wifi']), false);
	assert.equal(check('ups', ['trend', 'trend']), false);
	assert.equal(check('weather', ['days']), true);
	assert.equal(check('services', []), false);
});

test('seuils en repli : la carte Alertes compte sur n’importe quel desk, écrans compris', async () => {
	const { firstOptions } = await import('#lib/widgets/layout.js');
	const card = (/** @type {string} */ type, /** @type {any} */ options = undefined) => ({
		type,
		x: 0,
		y: 0,
		w: 4,
		h: 4,
		...(options ? { options } : {})
	});
	const plateau = { cols: 10, rows: 10 };
	const layouts = {
		desktop: { plateau, widgets: [card('alerts'), card('node')] },
		desks: [
			{
				name: 'deux',
				plateau,
				widgets: [card('node')],
				screens: [{ plateau, widgets: [card('alerts', { stalledTorrentDays: 12 })] }]
			}
		]
	};
	assert.deepEqual(firstOptions(layouts, 'alerts'), { stalledTorrentDays: 12 });
	assert.deepEqual(firstOptions({ desktop: { plateau, widgets: [] } }, 'alerts'), {});
});

test('Hyperviseur : les vues du CPU et de la RAM viennent des réglages, la carte peut nommer les siennes', async () => {
	const { viewsOf, beatsPerMinute, beatHeight, strain } =
		await import('#lib/widgets/node/views.js');
	assert.deepEqual(viewsOf(undefined), { cpu: 'ring', ram: 'ring' });
	assert.deepEqual(viewsOf({ cpu: 'beat', ram: 'level' }), { cpu: 'beat', ram: 'level' });
	assert.deepEqual(
		viewsOf({ cpu: 'jauge', ram: 7 }),
		{ cpu: 'ring', ram: 'ring' },
		'inconnue : anneau'
	);
	// Un vrai cœur : 40 battements par minute au repos, 180 à fond ; vert puis orange à 90 %.
	assert.equal(beatsPerMinute(0), 40);
	assert.equal(beatsPerMinute(1), 180);
	assert.equal(beatsPerMinute(2), 180);
	// Plus haut à mesure que la charge monte, sans jamais sortir du cadre.
	assert.ok(beatHeight(1) > beatHeight(0.5) && beatHeight(0.5) > beatHeight(0));
	assert.ok(beatHeight(0) >= 0.4 && beatHeight(5) <= 1);
	assert.equal(strain(0), 0);
	assert.equal(strain(0.9), 1);

	const layout = {
		plateau: { cols: 60, rows: 40 },
		widgets: [
			{ type: 'node', x: 0, y: 0, w: 16, h: 16 },
			{ type: 'node', sources: ['unraid'], x: 16, y: 0, w: 16, h: 16, options: { ram: 'ring' } }
		],
		mobile: []
	};
	const options = resolveLayout(layout, { ...DEFAULTS, cpuView: 'beat', ramView: 'level' })
		.flatMap((column) => column.main)
		.map((slot) => [slot.options.cpu, slot.options.ram]);
	assert.deepEqual(options, [
		['beat', 'level'],
		['beat', 'ring']
	]);
});

test('écriture du YAML : ce qui n’a pas changé garde son texte, { … } sur plusieurs lignes compris', () => {
	const text = [
		'# Ma config',
		'title: X',
		'providers:',
		'  proxmox: {',
		'    url: https://pve.example,',
		'    node: pve',
		'  }',
		'  sonarr:   { url: http://sonarr:8989, key: "${SONARR_KEY}" }   # aligné',
		'appearance:',
		'  theme: cyan        # couleur',
		'  scanlines: 0',
		''
	].join('\n');
	const saved = applyEdits(text, { appearance: { theme: 'rose' } });
	// Seule la ligne du thème change ; le reste est mot pour mot celui du fichier.
	assert.equal(saved, text.replace('theme: cyan        # couleur', 'theme: rose # couleur'));
	// Une indentation inhabituelle (4 espaces) : l'écriture de la bibliothèque, mais juste.
	const wide = text
		.replace('  theme: cyan', '    theme: cyan')
		.replace('  scanlines', '    scanlines');
	assert.match(applyEdits(wide, { appearance: { theme: 'rose' } }), /theme: rose/);
});

test('Maison : le menu ENTITÉS écrit le choix, et garde les noms et seuils déjà écrits', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - type: home',
		'        x: 0',
		'        y: 0',
		'        w: 20',
		'        h: 12',
		'        options:',
		'          entities:',
		'            - sensor.a',
		'            - { entity: sensor.b, name: Bureau, alert: { above: 28 } }',
		''
	].join('\n');
	const edit = { desk: 'main', layout: /** @type {const} */ ('desktop'), index: 0 };
	const saved = applyEdits(text, { cardEntities: { ...edit, entities: ['sensor.b', 'light.c'] } });
	assert.match(
		saved,
		/- \{ entity: sensor\.b, name: Bureau, alert: \{ above: 28 \} \}\n\s+- light\.c/
	);
	assert.doesNotMatch(saved, /sensor\.a/);
	const flat = applyEdits(text, { cardEntities: { ...edit, entities: ['sensor.a', 'light.c'] } });
	assert.match(flat, /entities: \[ sensor\.a, light\.c \]/);
	const cleared = applyEdits(saved, { cardEntities: { ...edit, entities: [] } });
	assert.doesNotMatch(cleared, /options/);
	const check = (/** @type {string[]} */ entities) =>
		v.safeParse(EditsSchema, { revision: 1, cardEntities: { ...edit, entities } }).success;
	assert.equal(check(['sensor.salon_temperature']), true);
	assert.equal(check(['../etc']), false);
	assert.equal(check(['light.a', 'light.a']), false);
});

test('Maison : la colonne ALARME écrit les seuils, et les retire', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - type: home',
		'        x: 0',
		'        y: 0',
		'        w: 20',
		'        h: 12',
		'        options:',
		'          entities: [ sensor.a, binary_sensor.fumee, light.c ]',
		''
	].join('\n');
	const edit = { desk: 'main', layout: /** @type {const} */ ('desktop'), index: 0 };
	const saved = applyEdits(text, {
		cardAlerts: {
			...edit,
			alerts: {
				'sensor.a': { above: 28.5, severity: 'critical' },
				'binary_sensor.fumee': false,
				'light.c': null,
				'sensor.absent': { below: 1 }
			}
		}
	});
	assert.match(saved, /- \{ entity: sensor\.a, alert: \{ above: 28\.5, severity: critical \} \}/);
	assert.match(saved, /- \{ entity: binary_sensor\.fumee, alert: false \}/);
	assert.match(saved, /- light\.c\n/);
	assert.doesNotMatch(saved, /absent/);
	// Sans règle, l'entité redevient une chaîne, et la liste tient sur une ligne.
	const back = applyEdits(saved, {
		cardAlerts: { ...edit, alerts: { 'sensor.a': null, 'binary_sensor.fumee': null } }
	});
	assert.match(back, /entities: \[ sensor\.a, binary_sensor\.fumee, light\.c \]/);
	const check = (/** @type {any} */ alerts) =>
		v.safeParse(EditsSchema, { revision: 1, cardAlerts: { ...edit, alerts } }).success;
	assert.equal(check({ 'sensor.a': { open: 30, severity: 'warning' } }), true);
	assert.equal(check({ 'sensor.a': { open: 0 } }), false);
	assert.equal(check({ 'sensor.a': { above: 1, extra: 2 } }), false);
	assert.equal(check({ '../etc': null }), false);
});

test('deux cartes identiques écrites à la main gardent chacune leur clé', () => {
	const layout = {
		plateau: { cols: 40, rows: 20 },
		mobile: [],
		widgets: [
			{ type: 'ups', x: 0, y: 0, w: 10, h: 10 },
			{ type: 'ups', x: 10, y: 0, w: 10, h: 10 }
		]
	};
	const keys = resolveLayout(layout, DEFAULTS)
		.flatMap((column) => column.main)
		.map((slot) => slot.key);
	assert.equal(new Set(keys).size, 2);
	assert.equal(keys[0], 'ups');
});

test('deux cartes identiques enregistrées gardent chacune leur place et leurs options', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 40, rows: 30 }',
		'    widgets:',
		'      - { type: notes, x: 0, y: 0, w: 10, h: 10, options: { file: a.md } }',
		'      - { type: notes, x: 0, y: 10, w: 10, h: 10, options: { file: b.md } }',
		''
	].join('\n');
	const saved = applyEdits(text, {
		layouts: {
			desktop: {
				plateau: { cols: 40, rows: 30 },
				widgets: [
					{ type: 'notes', x: 0, y: 0, w: 12, h: 10 },
					{ type: 'notes', x: 0, y: 10, w: 8, h: 10 }
				]
			}
		}
	});
	assert.match(saved, /w: 12, h: 10, options: \{ file: a\.md \}/);
	assert.match(saved, /y: 10, w: 8, h: 10, options: \{ file: b\.md \}/);
});

test('desks depuis l’en-tête : renommer, réordonner, supprimer, sans toucher aux cartes', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    name: HOME',
		'    widgets: [ { type: alerts } ]',
		'  desks:',
		'    - id: media # films et séries',
		'      name: MÉDIA',
		'      widgets: [ { type: plex-now } ]',
		'    - id: reseau',
		'      name: RÉSEAU',
		'      widgets: [ { type: network } ]',
		''
	].join('\n');
	const moved = applyEdits(text, {
		deskList: [
			{ id: 'main', name: 'ACCUEIL' },
			{ id: 'reseau', name: 'NET' },
			{ id: 'media', name: 'MÉDIA' }
		]
	});
	assert.match(moved, /name: ACCUEIL/);
	assert.match(
		moved,
		/- id: reseau\n\s+name: NET\n\s+widgets: \[ \{ type: network \} \]\n\s+- id: media # films et séries/
	);
	const removed = applyEdits(text, {
		deskList: [
			{ id: 'main', name: 'HOME' },
			{ id: 'reseau', name: 'RÉSEAU' }
		]
	});
	assert.doesNotMatch(removed, /media/);
	assert.doesNotMatch(applyEdits(text, { deskList: [{ id: 'main', name: 'HOME' }] }), /desks:/);
	assert.throws(
		() =>
			applyEdits(text, {
				deskList: [
					{ id: 'main', name: 'HOME' },
					{ id: 'neuf', name: 'NEUF' }
				]
			}),
		EditRefused
	);
	const check = (/** @type {any} */ deskList) =>
		v.safeParse(EditsSchema, { revision: 1, deskList }).success;
	assert.equal(
		check([
			{ id: 'main', name: 'A' },
			{ id: 'media', name: 'B' }
		]),
		true
	);
	assert.equal(
		check([
			{ id: 'media', name: 'B' },
			{ id: 'main', name: 'A' }
		]),
		false,
		'le premier reste le premier'
	);
	assert.equal(
		check([
			{ id: 'main', name: 'A' },
			{ id: 'main', name: 'B' }
		]),
		false
	);
	assert.equal(check([{ id: 'main', name: ' ' }]), false);
});

test('Débit : le menu INTERFACES écrit ses interfaces sur la carte, et les retire', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: speed, x: 0, y: 0, w: 20, h: 12 } # débit',
		''
	].join('\n');
	const edit = {
		desk: 'main',
		layout: /** @type {const} */ ('desktop'),
		index: 0,
		interfaces: ['atelier:eno1', 'freebox']
	};
	const saved = applyEdits(text, { cardInterfaces: edit });
	assert.match(saved, /options: \{ interfaces: \[ atelier:eno1, freebox \] \} \} # débit/);
	const cleared = applyEdits(saved, { cardInterfaces: { ...edit, interfaces: [] } });
	assert.match(cleared, /- \{ type: speed, x: 0, y: 0, w: 20, h: 12 \} # débit/);
	const check = (/** @type {string[]} */ interfaces) =>
		v.safeParse(EditsSchema, { revision: 1, cardInterfaces: { ...edit, interfaces } }).success;
	assert.equal(check(['pve-garage', 'atelier:enp3s0.10']), true);
	assert.equal(check(['../etc']), false);
	assert.equal(check(['freebox', 'freebox']), false);
});

test('ordre mobile par desk : écrit sur son desk, effacé pour l’ordre commun, et prioritaire à la lecture', async () => {
	const { toDesks } = await import('#lib/widgets/layout.js');
	const text = [
		'layouts:',
		'  desktop:',
		'    widgets: [ { type: node }, { type: alerts } ]',
		'  desks:',
		'    - id: reseau',
		'      name: RÉSEAU',
		'      widgets: [ { type: network }, { type: alerts } ]',
		'  mobile: { widgets: [node, alerts, network] }',
		''
	].join('\n');
	const own = applyEdits(text, { deskMobile: { desk: 'reseau', order: ['alerts', 'network'] } });
	assert.match(
		own,
		/widgets: \[ \{ type: network \}, \{ type: alerts \} \]\n\s+mobile: \[ ?alerts, network ?\]/
	);
	assert.match(own, /mobile: \{ widgets: \[node, alerts, network\] \}/);
	assert.match(
		applyEdits(text, { deskMobile: { desk: 'main', order: ['alerts', 'node'] } }),
		/desktop:\n\s+widgets: .*\n\s+mobile: \[ ?alerts, node ?\]/
	);
	assert.doesNotMatch(
		applyEdits(own, { deskMobile: { desk: 'reseau', order: null } }),
		/mobile: \[ ?alerts, network ?\]/
	);
	assert.throws(() => applyEdits(text, { deskMobile: { desk: 'neuf', order: [] } }), EditRefused);
	assert.equal(
		v.safeParse(EditsSchema, {
			revision: 1,
			deskMobile: { desk: 'reseau', order: ['pas-une-carte'] }
		}).success,
		false
	);

	const desks = toDesks({
		desktop: { widgets: [{ type: 'node' }, { type: 'alerts' }] },
		desks: [{ id: 'reseau', name: 'RÉSEAU', widgets: [{ type: 'network' }], mobile: ['network'] }]
	});
	assert.equal(desks[0].mobile, null);
	assert.deepEqual(desks[1].mobile, ['network']);
	const stack = resolveLayout(
		{ ...desks[0].desktop, mobile: ['alerts', 'node'] },
		DEFAULTS
	).flatMap((column) => column.main);
	assert.deepEqual(
		stack.sort((a, b) => a.order - b.order).map((slot) => slot.type),
		['alerts', 'node']
	);
});
