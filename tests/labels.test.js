import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'yaml';
import * as v from 'valibot';
import { homeCards, labelledCards, resolveLayout, toDesks } from '#lib/widgets/layout.js';
import { DEFAULTS } from '#lib/theme/appearance.js';
import { applyEdits, EditRefused } from '#lib/config/write.js';
import { ConfigSchema } from '#lib/config/schema.js';

const LAYOUTS = {
	desktop: {
		plateau: { cols: 40, rows: 20 },
		widgets: [
			{ type: 'node', x: 0, y: 0, w: 16, h: 16 },
			{ type: 'tabs', tabs: ['traffic', 'storage'], x: 16, y: 0, w: 20, h: 10 }
		]
	},
	desks: [
		{
			id: 'reseau',
			name: 'RÉSEAU',
			plateau: { cols: 40, rows: 20 },
			widgets: [
				{ type: 'storage', sources: ['nas'], x: 0, y: 0, w: 16, h: 8 },
				{ type: 'node', x: 16, y: 0, w: 16, h: 16 }
			]
		},
		{ id: 'vue', name: 'VUE', widgets: [], labels: { pinned: ['node'] } }
	]
};

test('étiquettes : le desk montre les cartes des autres, une fois chacune, onglets dépliés', () => {
	const desks = toDesks(LAYOUTS);
	const vue = desks.find((desk) => desk.id === 'vue');
	assert.deepEqual(vue?.labels, { pinned: ['node'] });
	assert.deepEqual(
		vue?.desktop.widgets.map((w) => [w.type, w.sources ?? []]),
		[
			['node', []],
			['traffic', []],
			['storage', []],
			['storage', ['nas']],
			// L'accueil, sans météo : Services et Notes d'office.
			['services', []],
			['notes', []]
		]
	);
	// Sans place sur un plateau : une colonne, pour que la pile et le relevé des données la lisent.
	assert.deepEqual(vue?.desktop.columns, ['1fr']);
	assert.ok(vue?.desktop.widgets.every((w) => w.col === 1 && w.x === undefined));
	// Les autres desks ne changent pas, et ne voient pas le desk en étiquettes.
	assert.equal(desks[1].desktop.widgets.length, 2);
	assert.deepEqual(labelledCards([]), []);
});

test('étiquettes : une carte garde sa place dans le fichier ; posée, elle l’emporte sur un onglet', () => {
	const plateau = { cols: 40, rows: 20 };
	const desks = toDesks({
		desktop: { plateau, widgets: [{ type: 'tabs', tabs: ['traffic', 'releases'] }] },
		desks: [
			{
				id: 'deux',
				name: 'DEUX',
				plateau,
				widgets: [{ type: 'alerts' }, { type: 'traffic', options: { machines: ['nas'] } }]
			},
			{ id: 'vue', name: 'VUE', widgets: [{ type: 'flow' }], labels: {} }
		]
	});
	assert.deepEqual(
		desks[2].desktop.widgets.map((w) => [w.type, w.home, w.options]),
		[
			['flow', { desk: 'vue', index: 0 }, undefined],
			['traffic', { desk: 'deux', index: 1 }, { machines: ['nas'] }],
			['releases', undefined, undefined],
			['alerts', { desk: 'deux', index: 0 }, undefined],
			['services', undefined, undefined],
			['notes', undefined, undefined]
		]
	);
	assert.equal(desks[2].own, 1);
});

test('étiquettes : une carte pour chaque source qu’aucune carte ne lit', () => {
	const instances = [
		{ name: 'proxmox', kind: 'proxmox' },
		{ name: 'pve-2', kind: 'proxmox' },
		{ name: 'nas', kind: 'unraid' },
		{ name: 'radarr', kind: 'radarr' },
		{ name: 'gitea', kind: 'api' }
	];
	const vue = toDesks(LAYOUTS, instances).find((desk) => desk.id === 'vue');
	// `node` lit proxmox, `storage@nas` lit nas ; pve-2 n'a pas de carte, radarr non plus ; une carte
	// générée sans ses champs ne montre rien : pas d'office.
	assert.deepEqual(
		vue?.desktop.widgets.slice(4).map((w) => [w.type, w.sources]),
		[
			['node', ['pve-2']],
			['counters', ['radarr']],
			['services', undefined],
			['notes', undefined]
		]
	);
	// Les desks ordinaires n'en reçoivent pas.
	assert.equal(toDesks(LAYOUTS, instances)[0].desktop.widgets.length, 2);
});

test('étiquettes : le schéma accepte un desk sans cartes, les autres en demandent toujours', () => {
	const desks = v.parse(ConfigSchema.entries.layouts, LAYOUTS).desks ?? [];
	assert.deepEqual(desks[1].widgets, []);
	const broken = { ...LAYOUTS, desks: [{ id: 'x', name: 'X', widgets: [{ type: 'node' }] }] };
	assert.equal(v.safeParse(ConfigSchema.entries.layouts, broken).success, false);
	const wrong = { ...LAYOUTS, desks: [{ id: 'x', name: 'X', labels: { group: 'hasard' } }] };
	assert.equal(v.safeParse(ConfigSchema.entries.layouts, wrong).success, false);
});

const YAML = `layouts:
  desktop:
    plateau: { cols: 40, rows: 20 }
    widgets:
      - { type: node, x: 0, y: 0, w: 16, h: 16 }
  desks:
    - id: reseau
      name: RÉSEAU
      plateau: { cols: 40, rows: 20 }
      widgets:
        - { type: storage, x: 0, y: 0, w: 16, h: 8 }
    - id: vue
      name: VUE
      labels: { pinned: [node] } # gardé
`;

test('étiquettes : le mode édition n’écrit jamais de cartes dans un desk en étiquettes', () => {
	// La page prête au desk les cartes des autres : elles reviennent avec l'enregistrement.
	const text = applyEdits(YAML, {
		layouts: {
			desks: [
				{
					id: 'reseau',
					name: 'RÉSEAU',
					plateau: { cols: 40, rows: 20 },
					widgets: [{ type: 'storage', x: 0, y: 0, w: 20, h: 8 }]
				},
				{
					id: 'vue',
					name: 'VUE',
					plateau: { cols: 40, rows: 20 },
					widgets: [{ type: 'node', x: 0, y: 0, w: 16, h: 16 }]
				}
			]
		}
	});
	const desks = parse(text).layouts.desks;
	assert.equal(desks[0].widgets[0].w, 20);
	assert.deepEqual(desks[1], { id: 'vue', name: 'VUE', labels: { pinned: ['node'] } });
	assert.match(text, /# gardé/);
});

test('étiquettes : socles et cartes gardées s’écrivent, sur un desk en étiquettes seulement', () => {
	const text = applyEdits(YAML, {
		deskLabels: {
			desk: 'vue',
			group: 'category',
			pinned: ['node', 'storage@nas'],
			hide: ['releases'],
			tabs: ['alerts', 'terminal', 'flow'],
			home: ['notes', 'links', 'network'],
			bio: false,
			dock: false
		}
	});
	assert.deepEqual(parse(text).layouts.desks[1].labels, {
		group: 'category',
		pinned: ['node', 'storage@nas'],
		hide: ['releases'],
		tabs: ['alerts', 'terminal', 'flow'],
		home: ['notes', 'links', 'network'],
		bio: false,
		dock: false
	});
	// Liste vide explicite conservée (ex. aucun onglet supplémentaire ni rail d'accueil).
	assert.deepEqual(
		parse(applyEdits(text, { deskLabels: { desk: 'vue', tabs: [], home: [] } })).layouts.desks[1]
			.labels,
		{ tabs: [], home: [] }
	);
	// Le biomoniteur et le dock sont là par défaut : remis, ils ne laissent pas de clé.
	assert.deepEqual(
		parse(applyEdits(text, { deskLabels: { desk: 'vue', bio: true, dock: true } })).layouts.desks[1]
			.labels,
		{}
	);
	// Plus rien de gardé : la clé reste, vide, et le desk reste en étiquettes.
	assert.deepEqual(
		parse(applyEdits(text, { deskLabels: { desk: 'vue' } })).layouts.desks[1].labels,
		{}
	);
	assert.throws(
		() => applyEdits(YAML, { deskLabels: { desk: 'reseau', pinned: [] } }),
		EditRefused
	);
});

test('étiquettes : une carte qu’aucun desk ne porte en reçoit une, où s’écrit le réglage', () => {
	const at = { desk: 'vue', layout: /** @type {const} */ ('desktop'), index: 0 };
	const text = applyEdits(YAML, {
		labelCard: { desk: 'vue', type: 'traffic', sources: [] },
		cardMachines: { ...at, machines: ['proxmox/101'] }
	});
	const desk = parse(text).layouts.desks[1];
	assert.deepEqual(desk.widgets, [{ type: 'traffic', options: { machines: ['proxmox/101'] } }]);
	assert.deepEqual(desk.labels, { pinned: ['node'] });
	assert.ok(v.safeParse(ConfigSchema.entries.layouts, parse(text).layouts).success);
	// Une seconde, à la suite ; et la première se règle désormais à sa place.
	const more = applyEdits(text, {
		labelCard: { desk: 'vue', type: 'node', sources: ['pve-2'] },
		cardHide: { ...at, index: 1, type: 'node', hide: ['swap'] }
	});
	assert.deepEqual(parse(more).layouts.desks[1].widgets[1], {
		type: 'node',
		sources: ['pve-2'],
		options: { hide: ['swap'] }
	});
	assert.deepEqual(
		parse(applyEdits(more, { cardMachines: { ...at, machines: [] } })).layouts.desks[1].widgets[0],
		{ type: 'traffic' }
	);
	assert.throws(
		() => applyEdits(YAML, { labelCard: { desk: 'reseau', type: 'traffic' } }),
		EditRefused
	);
});

test('onglet 0 : la vue en étiquettes en tête, numérotée 0, ouverte à l’arrivée', async () => {
	const { deskOrder, deskNumbers, landingDesk } = await import('#lib/widgets/desk-order.js');
	const desks = [{ id: 'desk' }, { id: 'reseau' }, { id: 'pouls', labels: {} }, { id: 'media' }];
	assert.deepEqual(deskOrder(desks), [2, 0, 1, 3]);
	assert.deepEqual(deskNumbers(desks), [1, 2, 0, 3]);
	assert.equal(landingDesk(desks), 2);
	// Sans vue en étiquettes : rien ne change.
	const plain = [{ id: 'desk' }, { id: 'reseau' }];
	assert.deepEqual(deskOrder(plain), [0, 1]);
	assert.deepEqual(deskNumbers(plain), [1, 2]);
	assert.equal(landingDesk(plain), 0);
	// Une seconde vue en étiquettes suit la première, sans numéro.
	assert.deepEqual(deskNumbers([{ labels: {} }, { id: 'desk' }, { labels: {} }]), [0, 1, null]);
});

test('étiquettes : l’accueil a Services d’office, Liens s’il y a des favoris, Notes s’il n’a pas de météo', () => {
	const types = (/** @type {any[]} */ cards) => cards.map((card) => card.type);
	assert.deepEqual(types(homeCards([], [{ group: 'Homelab' }])), ['services', 'links', 'notes']);
	assert.deepEqual(types(homeCards([{ type: 'weather', col: 1 }], [])), ['services']);
	assert.deepEqual(
		types(
			homeCards(
				[
					{ type: 'services', col: 1 },
					{ type: 'links', col: 1 },
					{ type: 'notes', col: 1 }
				],
				[{}]
			)
		),
		[]
	);
	// Une carte posée ailleurs compte : pas de doublon.
	const vue = toDesks(LAYOUTS, [], [{ group: 'Homelab' }]).find((desk) => desk.id === 'vue');
	assert.deepEqual(types(vue?.desktop.widgets ?? []).slice(-3), ['services', 'links', 'notes']);
});

test('étiquettes : cloner une carte depuis un autre desk conserve ses options et isole Services par desk', () => {
	const yaml = `
layouts:
  desktop:
    columns: [1fr]
    widgets:
      - { type: services, col: 1, refresh: 30, options: { groupBy: false } }
  desks:
    - id: vue
      name: VUE
      labels: {}
`;
	const edited = applyEdits(yaml, {
		labelCard: { desk: 'vue', type: 'services', from: { desk: 'main', index: 0 } },
		cardServices: { desk: 'vue', layout: 'desktop', index: 0, options: { size: 'md' } }
	});
	const doc = parse(edited);
	// Le desk d'origine reste intact.
	assert.deepEqual(doc.layouts.desktop.widgets[0], {
		type: 'services',
		col: 1,
		refresh: 30,
		options: { groupBy: false }
	});
	// La vue en étiquettes reçoit sa propre copie, options et rythme repris.
	assert.deepEqual(doc.layouts.desks[0].widgets[0], {
		type: 'services',
		refresh: 30,
		options: { groupBy: false, size: 'md' }
	});
	// resolveLayout applique les options de chaque carte en priorité, et ne tasse Compteurs que si Services est en L sur ce desk.
	const deskA = resolveLayout(
		{
			columns: ['1fr'],
			mobile: [],
			widgets: [
				{ type: 'services', col: 1, options: { size: 'lg', sort: 'name' } },
				{ type: 'counters', col: 1 }
			]
		},
		{ ...DEFAULTS, serviceSize: 'sm', serviceSort: 'status' }
	);
	assert.equal(deskA[0].main[0].options.size, 'lg');
	assert.equal(deskA[0].main[0].options.xl, true);
	assert.equal(deskA[0].main[0].options.sort, 'name');
	assert.equal(deskA[0].main[1].options.compact, true);
	const deskB = resolveLayout(
		{
			columns: ['1fr'],
			mobile: [],
			widgets: [
				{ type: 'services', col: 1, options: { size: 'sm' } },
				{ type: 'counters', col: 1 }
			]
		},
		{ ...DEFAULTS, serviceSize: 'lg' }
	);
	assert.equal(deskB[0].main[0].options.size, 'sm');
	assert.equal(deskB[0].main[1].options.compact, false);
});

test('Changer la source d’une carte depuis la vue garde sa place à l’accueil', () => {
	const yaml = `layouts:
  desktop:
    plateau: { cols: 78, rows: 39 }
    widgets:
      - { type: gallery, x: 0, y: 0, w: 28, h: 15 }
  desks:
    - id: vue
      name: VUE
      labels: { home: [notes, gallery, facts] }
`;
	const next = applyEdits(yaml, {
		labelCard: { desk: 'vue', type: 'gallery', from: { desk: 'main', index: 0 } },
		cardSources: { desk: 'vue', layout: 'desktop', index: 0, type: 'gallery', sources: ['nasa'] }
	});
	assert.match(next, /home: \[ ?notes, gallery@nasa, facts ?\]/);
	const back = applyEdits(next, {
		cardSources: { desk: 'vue', layout: 'desktop', index: 0, type: 'gallery', sources: ['gallery'] }
	});
	assert.match(back, /home: \[ ?notes, gallery@gallery, facts ?\]/);
});
