import { join } from 'node:path';
import { test } from 'node:test';
import { parseEnv } from 'node:util';
import { parse } from 'yaml';
import {
	applyServices,
	describeServices,
	describeSources,
	findUnusedEnvKeys,
	planSourceEdit,
	removeEnvKeys,
	removeSource,
	resolveForTest,
	setEnvValues
} from '#lib/config/sources-file.js';
import { guardRawEdit, plainSecrets } from '#lib/config/raw-edit.js';
import {
	cardSourceErrors,
	dataKey,
	parseDataKey,
	providerInstances,
	cardLink,
	openAddress,
	providersView,
	sourceChoices,
	sourcesProblem
} from '#lib/config/instances.js';
import { describeKey, documentedKeys, keysAt } from '#lib/config/key-docs.js';
import { locate, pathAt } from '#lib/config/yaml-path.js';
import {
	ConfigSchema,
	layoutProblem,
	EditsSchema,
	SourceEditSchema,
	SourceTestSchema
} from '#lib/config/schema.js';
import { SOURCES } from '#lib/sources/index.js';
import { formValues, sourceValues } from '#lib/ui/settings/source-values.js';
import { slotKey, toDesks } from '#lib/widgets/layout.js';
import * as v from 'valibot';
import assert from 'node:assert/strict';
import { interpolate } from '#lib/config/interpolate.js';
import { parseConfigText } from '#lib/config/parse.js';
import { closest, editDistance } from '#lib/config/explain.js';
import { applyEdits, EditRefused } from '#lib/config/write.js';
import { mapDownloads } from '#lib/providers/qbittorrent.js';
import { CONFIG, starterYaml } from '#lib/config/defaults.js';

const layout = { ...toDesks(CONFIG.layouts)[0].desktop, mobile: CONFIG.layouts.mobile.widgets };

const MINIMAL = `layouts:
  desktop:
    columns: [24rem, 1fr]
    widgets:
      - { type: node, col: 1 }
`;

const EDITABLE = `# En-tête gardé
title: T # titre
providers:
  sonarr: { url: http://s.example, key: "\${SONARR_KEY}" } # source
  proxmox:
    url: https://p.example
    node: n
    token: "\${PVE_TOKEN}"
appearance:
  theme: signature # thème
services:
  - group: infra
    items:
      - { name: Web, href: https://w.example } # service
layouts:
  # Disposition
  desktop:
    columns: [24rem, 1fr]
    widgets:
      - { type: node, col: 1 } # nœud
      - { type: alerts, col: 2, options: { diskPercent: 80 } } # règles
      - { type: traffic, col: 2, refresh: 30 }
`;

const ENV = { SONARR_KEY: 'k', PVE_TOKEN: 't' };

const SOURCES_YAML = `# ma config
providers:
  # les films
  radarr: { url: http://10.0.0.1:7878, key: "\${RADARR_KEY}" }
  sonarr: { url: http://10.0.0.1:8989, key: en-clair }
  frigate: { url: http://10.0.0.2:5000 }
layouts:
  desktop: { columns: [1fr], widgets: [] }
`;

const SERVICES_YAML = `services:
  - group: medias # mes médias
    items:
      - { name: Plex, mono: PX, href: https://plex.example, severity: critique } # le mien
      - { name: Sonarr, href: https://sonarr.example, ping: false }
  - group: infra
    items:
      - { name: Proxmox, href: https://pve.example }
serviceOrder: [Sonarr, Plex, Proxmox]
topology:
  nodes:
    - { id: a, kind: guest, name: A, status: "service:Plex" }
layouts:
  desktop: { columns: [1fr], widgets: [] }
`;

test('ordre custom : écrit après la section services, puis réécrit sur place', () => {
	const text = `# en-tête
services:
  - group: infra # groupe
    items:
      - { name: "Proxmox: pve", href: "https://pve.example.com" }

# commentaire des schémas
topology:
  nodes: []
layouts:
  desktop:
    columns: [1fr]
    widgets: []
`;
	const first = applyEdits(text, { serviceOrder: ['Proxmox: pve', 'B'] });
	const { config, errors } = parseConfigText(first, {});
	assert.deepEqual(errors, []);
	assert.deepEqual(config.serviceOrder, ['Proxmox: pve', 'B']);
	assert.match(first, /# groupe/);
	assert.match(first, /# commentaire des schémas/);
	assert.ok(first.indexOf('services:') < first.indexOf('serviceOrder:'));
	assert.ok(first.indexOf('serviceOrder:') < first.indexOf('topology:'));

	const second = applyEdits(first, { serviceOrder: ['B'] });
	assert.equal(second.match(/serviceOrder:/g)?.length, 1);
	assert.deepEqual(parseConfigText(second, {}).config.serviceOrder, ['B']);
	// Sans section services, la liste se pose à la fin du fichier ; sans modification, rien ne change.
	assert.deepEqual(
		parseConfigText(
			applyEdits('layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n', {
				serviceOrder: ['A']
			}),
			{}
		).config.serviceOrder,
		['A']
	);
	assert.doesNotMatch(applyEdits(text, {}), /serviceOrder/);
	// L'écriture ne prend que des noms.
	assert.equal(v.safeParse(EditsSchema, { revision: 1, serviceOrder: [''] }).success, false);
	assert.equal(v.safeParse(EditsSchema, { revision: 1, serviceOrder: ['A'] }).success, true);
});

test("topologie : la liste se lit et s'écrit sans toucher au reste", () => {
	const text = `# en-tête
topology:
  nodes:
    - { id: a, kind: proxy, name: A } # gardé
layouts:
  desktop:
    columns: [1fr]
    widgets: []
`;
	const once = applyEdits(text, { unwatched: ['a', '105'], switchedOff: ['b'] });
	const { config, errors } = parseConfigText(once, {});
	assert.deepEqual(errors, []);
	assert.deepEqual(config.topology.unwatched, ['a', '105']);
	assert.deepEqual(config.topology.switchedOff, ['b']);
	assert.equal(v.safeParse(EditsSchema, { revision: 1, switchedOff: ['b'] }).success, true);
	assert.match(once, /# gardé/);
	// Vide : la clé disparaît.
	assert.doesNotMatch(applyEdits(once, { unwatched: [] }), /unwatched/);
	// Sans section topologie, elle se crée, et le fichier reste valide.
	const bare = applyEdits('layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n', {
		unwatched: ['105']
	});
	assert.deepEqual(parseConfigText(bare, {}).errors, []);
	assert.deepEqual(parseConfigText(bare, {}).config.topology.unwatched, ['105']);
	assert.equal(v.safeParse(EditsSchema, { revision: 1, unwatched: ['105'] }).success, true);
	assert.equal(v.safeParse(EditsSchema, { revision: 1, unwatched: [''] }).success, false);
});

test('interpolation : secret remplacé, variable absente signalée sans valeur', () => {
	const errors = /** @type {any[]} */ ([]);
	const out = interpolate(
		{ a: { token: '${T}' }, list: ['x${T}', 3], miss: '${NON}' },
		{ T: 'v=!1' },
		errors
	);
	assert.deepEqual(out.a, { token: 'v=!1' });
	assert.deepEqual(out.list, ['xv=!1', 3]);
	assert.equal(errors.length, 1);
	assert.deepEqual(errors[0].path, ['miss']);
	assert.match(errors[0].message, /NON/);
});

test('une config valide passe, avec ses valeurs par défaut', () => {
	const { config, errors } = parseConfigText(MINIMAL, {});
	assert.deepEqual(errors, []);
	assert.equal(config.title, 'Preemdesk');
	assert.deepEqual(config.services, []);
});

test('une erreur de config nomme sa clé et sa ligne, jamais sa valeur', () => {
	const text =
		`appearance:
  theme: vert
providers:
  proxmox:
    url: https://pve.local:8006
    node: pve
    token: "\${PVE_TOKEN}"
` + MINIMAL.replace('type: node', 'type: inconnu');
	const { config, errors } = parseConfigText(text, {});
	assert.equal(config, null);
	const keys = errors.map((e) => e.key);
	assert.ok(keys.includes('appearance.theme'));
	assert.ok(keys.includes('providers.proxmox.token'));
	assert.ok(keys.includes('layouts.desktop.widgets.0.type'));
	assert.equal(errors.find((e) => e.key === 'appearance.theme')?.line, 2);

	const secret = parseConfigText(
		`providers:\n  proxmox: { url: pas-une-url, node: pve, token: "\${T}" }\n` + MINIMAL,
		{ T: 'SECRET' }
	);
	assert.ok(!JSON.stringify(secret.errors).includes('SECRET'));
	assert.equal(parseConfigText('a: [', {}).errors[0].key, 'yaml');
});

test('écriture : les desks gardent leurs options et se réordonnent sans rien perdre', () => {
	const text = `# en-tête
layouts:
  desktop:
    columns: [1fr]
    widgets:
      - { type: node, col: 1 }
  desks:
    - id: a # commentaire du desk
      name: A
      columns: [1fr]
      widgets:
        - { type: alerts, col: 1, options: { diskPercent: 80 } } # gardé
    - { id: b, name: B, columns: [1fr], widgets: [{ type: flow, col: 1 }] }
`;
	const widgets = [{ type: 'alerts', col: 1 }];
	const next = applyEdits(text, {
		layouts: {
			desktop: {
				name: 'MAISON',
				columns: ['1fr'],
				widgets: [{ type: 'tabs', id: 't', col: 1, tabs: ['flow'] }]
			},
			desks: [
				{ id: 'b', name: 'B2', columns: ['1fr'], widgets: [{ type: 'flow', col: 1 }] },
				{ id: 'a', name: 'A', columns: ['20rem'], widgets },
				{ id: 'c', name: 'C', columns: ['1fr'], widgets: [{ type: 'terminal', col: 1 }] }
			]
		}
	});
	const { config, errors } = parseConfigText(next, {});
	assert.deepEqual(errors, []);
	assert.match(next, /commentaire du desk/);
	assert.match(next, /# gardé/);
	assert.equal(config.layouts.desktop.name, 'MAISON');
	assert.deepEqual(config.layouts.desktop.widgets[0].tabs, ['flow']);
	assert.deepEqual(
		config.layouts.desks.map((/** @type {any} */ d) => d.id),
		['b', 'a', 'c']
	);
	assert.equal(config.layouts.desks[0].name, 'B2');
	assert.deepEqual(config.layouts.desks[1].widgets[0].options, { diskPercent: 80 });
	assert.deepEqual(config.layouts.desks[1].columns, ['20rem']);

	// Plus aucun desk : la section disparaît.
	const none = applyEdits(next, { layouts: { desks: [] } });
	assert.doesNotMatch(none, /desks:/);
	// Le nom par défaut reste implicite.
	const plain = applyEdits('layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n', {
		layouts: { desktop: { name: 'DESK', columns: ['1fr'], widgets: [] } }
	});
	assert.doesNotMatch(plain, /name:/);
});

test('config : la topologie refuse un lien vers un nœud inconnu', () => {
	const base = `
layouts:
  desktop: { columns: [1fr], widgets: [] }
topology:
  nodes: [{ id: wan, kind: internet, name: NET }]
`;
	const ok = parseConfigText(
		`${base}  links: [{ from: wan, to: 100, kind: https }, { from: host, to: wan, kind: storage }]\n`,
		{}
	);
	assert.deepEqual(ok.errors, []);
	// Un autre Proxmox : son hôte et ses invités portent le nom de sa source.
	const other = parseConfigText(
		`${base}  links: [{ from: wan, to: pve-b/205, kind: https }, { from: pve-b/host, to: wan, kind: storage }]\n`,
		{}
	);
	assert.deepEqual(other.errors, []);
	assert.equal(ok.config.topology.links[0].to, '100');
	const bad = parseConfigText(`${base}  links: [{ from: wan, to: nulle-part, kind: https }]\n`, {});
	assert.equal(bad.errors.length, 1);
	assert.match(bad.errors[0].key, /topology/);
	const kind = parseConfigText(`${base}  links: [{ from: wan, to: 100, kind: inconnu }]\n`, {});
	assert.equal(kind.errors.length, 1);
});

test("écriture : l'interface ne peut ajouter à la topologie que des nœuds et des liens valides", () => {
	const node = { id: 'b', kind: 'vpn', name: 'B', token: 'à écarter' };
	const ok = v.safeParse(EditsSchema, {
		revision: 1,
		topology: { nodes: [node], links: [{ from: 'b', to: 100, kind: 'vpn' }] }
	});
	assert.equal(ok.success, true);
	assert.equal(ok.output?.topology?.links[0].to, '100');
	assert.equal(JSON.stringify(ok.output).includes('token'), false);
	const bad = v.safeParse(EditsSchema, {
		revision: 1,
		topology: { nodes: [{ id: 'b', kind: 'inconnu', name: 'B' }], links: [] }
	});
	assert.equal(bad.success, false);
});

test("écriture : la détection ajoute au YAML sans toucher à l'existant", () => {
	const text = `# entête
topology:
  nodes:
    - { id: a, kind: internet, name: A } # à garder
  links:
    - { from: a, to: 100, kind: https }
`;
	const next = applyEdits(text, {
		topology: {
			nodes: [
				{ id: 'a', kind: 'internet', name: 'AUTRE' },
				{ id: 'b', kind: 'vpn', name: 'B' }
			],
			links: [
				{ from: 'a', to: '100', kind: 'https', label: 'doublon' },
				{ from: 'b', to: 'a', kind: 'vpn' }
			]
		}
	});
	assert.match(next, /# à garder/);
	assert.match(next, /# entête/);
	assert.match(next, /name: A }/);
	assert.doesNotMatch(next, /AUTRE|doublon/);
	assert.match(next, /id: b/);
	assert.match(next, /from: b/);
	// Sans section topology : elle est créée.
	const created = applyEdits('title: x\n', {
		topology: { nodes: [{ id: 'b', kind: 'vpn', name: 'B' }], links: [] }
	});
	assert.match(created, /topology:/);
	assert.match(created, /id: b/);
});

test('écriture du YAML : commentaires, secrets et options restent en place', () => {
	const next = applyEdits(EDITABLE, {
		layouts: {
			desktop: {
				columns: ['26rem', '1fr'],
				widgets: [
					{ type: 'alerts', col: 1 },
					{ type: 'node', col: 2, grow: 2 },
					{ type: 'storage', col: 2, row: 'bottom', span: 1 },
					{ type: 'releases', col: 2 }
				]
			}
		},
		appearance: { theme: 'cyan', scale: 110 },
		severities: { services: { Web: 'critique' }, providers: { proxmox: 'info', absent: 'info' } }
	});
	for (const kept of [
		'# En-tête gardé',
		'# titre',
		'# source',
		'# thème',
		'# service',
		'# Disposition',
		'# nœud',
		'# règles'
	]) {
		assert.ok(next.includes(kept), kept);
	}
	assert.ok(next.includes('"${SONARR_KEY}"'));
	assert.ok(next.includes('"${PVE_TOKEN}"'));
	assert.ok(!next.includes('type: traffic'));

	const { config, errors } = parseConfigText(next, ENV);
	assert.deepEqual(errors, []);
	const { widgets, columns } = config.layouts.desktop;
	assert.deepEqual(columns, ['26rem', '1fr']);
	assert.deepEqual(widgets[0], { type: 'alerts', col: 1, options: { diskPercent: 80 } });
	assert.equal(widgets[1].grow, 2);
	assert.ok(!('span' in widgets[2]));
	assert.equal(widgets[3].type, 'releases');
	assert.equal(config.appearance.theme, 'cyan');
	// Le mot français d'avant, écrit tel quel, se relit en anglais.
	assert.equal(config.services[0].items[0].severity, 'critical');
	assert.equal(config.providers.proxmox.severity, 'info');
	assert.ok(!('absent' in config.providers));

	// Les sources ne changent pas, à la valeur près.
	const before = parseConfigText(EDITABLE, ENV).config;
	assert.deepEqual({ ...config.providers.sonarr }, { ...before.providers.sonarr });
	assert.equal(config.providers.proxmox.token, before.providers.proxmox.token);
});

test('écriture du YAML : disposition grand écran et ordre mobile', () => {
	const wide = { columns: ['1fr'], widgets: [{ type: 'node', col: 1 }] };
	const added = applyEdits(EDITABLE, { layouts: { wide, mobile: ['node', 'alerts'] } });
	const { config } = parseConfigText(added, ENV);
	assert.deepEqual(config.layouts.wide.columns, ['1fr']);
	assert.deepEqual(config.layouts.mobile.widgets, ['node', 'alerts']);
	const removed = parseConfigText(applyEdits(added, { layouts: { wide: null } }), ENV).config;
	assert.equal(removed.layouts.wide, undefined);
});

test('schéma des modifications : aucune source ni champ inconnu ne passe', () => {
	const parsed = v.safeParse(EditsSchema, {
		revision: 1,
		providers: { x: { url: 'http://evil' } }
	});
	assert.equal(parsed.success, true);
	assert.ok(parsed.success && !('providers' in parsed.output));
	const bad = { revision: 1, layouts: { desktop: { columns: ['url(x)'], widgets: [] } } };
	assert.equal(v.safeParse(EditsSchema, bad).success, false);
	assert.equal(
		v.safeParse(EditsSchema, { revision: 1, appearance: { theme: 'nope' } }).success,
		false
	);
});

test('describeSources dit si un secret est défini, jamais sa valeur', () => {
	const fileEnv = { RADARR_KEY: 'valeur-secrete' };
	const sources = describeSources(SOURCES_YAML, fileEnv, {});
	const text = JSON.stringify(sources);
	assert.ok(!text.includes('valeur-secrete'));
	assert.ok(!text.includes('en-clair'));
	const radarr = sources.find((s) => s.id === 'radarr');
	assert.deepEqual(radarr?.secrets.key, { set: true, env: 'RADARR_KEY', locked: false });
	assert.equal(radarr?.values.url, 'http://10.0.0.1:7878');
	assert.equal(sources.find((s) => s.id === 'sonarr')?.secrets.key.set, true);
	assert.equal(sources.find((s) => s.id === 'portainer')?.configured, false);
	// Imposée par le processus : pas modifiable depuis l'interface.
	const locked = describeSources(SOURCES_YAML, {}, { RADARR_KEY: 'x' });
	assert.equal(locked.find((s) => s.id === 'radarr')?.secrets.key.locked, true);
});

test('planSourceEdit : une clé imposée par le conteneur se référence sans être saisie', () => {
	const plan = planSourceEdit(
		'providers: {}\n',
		'homeassistant',
		{ url: 'http://10.0.0.5:8123', key: '' },
		{},
		{ HOMEASSISTANT_TOKEN: 'du-conteneur' }
	);
	assert.deepEqual(plan.errors, []);
	assert.deepEqual(plan.env, {});
	assert.match(plan.text, /key: "?\$\{HOMEASSISTANT_TOKEN\}/);
	// TESTER s'en sert aussi, avant même l'enregistrement.
	const tested = resolveForTest(
		'providers: {}\n',
		'homeassistant',
		{ url: 'http://10.0.0.5:8123', key: '' },
		{},
		'homeassistant',
		{ HOMEASSISTANT_TOKEN: 'du-conteneur' }
	);
	assert.deepEqual([tested.errors, tested.values.key], [[], 'du-conteneur']);
	assert.ok(!plan.text.includes('du-conteneur'));
});

test('planSourceEdit écrit une clé dans .env et une référence dans le YAML', () => {
	const plan = planSourceEdit(
		SOURCES_YAML,
		'radarr',
		{ url: 'http://10.0.0.1:7878', key: 'nouvelle' },
		{ RADARR_KEY: 'ancienne' },
		{}
	);
	assert.deepEqual(plan.errors, []);
	assert.deepEqual(plan.env, { RADARR_KEY: 'nouvelle' });
	assert.ok(plan.text.includes('\${RADARR_KEY}'));
	assert.ok(!plan.text.includes('nouvelle'));
	assert.ok(plan.text.includes('# les films'), 'les commentaires restent');
});

test('une clé en clair dans le YAML passe dans .env quand on la change', () => {
	const plan = planSourceEdit(
		SOURCES_YAML,
		'sonarr',
		{ url: 'http://10.0.0.1:8989', key: 'neuve' },
		{},
		{}
	);
	assert.deepEqual(plan.env, { SONARR_KEY: 'neuve' });
	assert.ok(plan.text.includes('\${SONARR_KEY}'));
	assert.ok(!plan.text.includes('en-clair'));
});

test('un secret laissé vide reste inchangé, un champ optionnel vide disparaît', () => {
	const plan = planSourceEdit(
		SOURCES_YAML,
		'radarr',
		{ url: 'http://10.0.0.1:7878' },
		{ RADARR_KEY: 'x' },
		{}
	);
	assert.deepEqual(plan.errors, []);
	assert.deepEqual(plan.env, {});
	assert.ok(plan.text.includes('\${RADARR_KEY}'));
	const frigate = planSourceEdit(
		SOURCES_YAML.replace('5000 }', '5000, href: https://cam.example }'),
		'frigate',
		{ url: 'http://10.0.0.2:5000', href: '' },
		{},
		{}
	);
	assert.ok(!frigate.text.includes('href'));
});

test('une clé enregistrée ne part pas vers une nouvelle adresse sans être ressaisie', () => {
	const env = { RADARR_KEY: 'secrete' };
	const moved = { url: 'https://ailleurs.example' };
	const plan = planSourceEdit(SOURCES_YAML, 'radarr', moved, env, {});
	assert.equal(plan.errors[0]?.field, 'key');
	assert.equal(plan.text, SOURCES_YAML, 'rien ne change');
	const test1 = resolveForTest(SOURCES_YAML, 'radarr', moved, env);
	assert.equal(test1.errors[0]?.field, 'key');
	// Ressaisie, elle passe. Un simple changement de chemin n'est pas un déménagement.
	assert.deepEqual(
		planSourceEdit(SOURCES_YAML, 'radarr', { ...moved, key: 'retapee' }, env, {}).errors,
		[]
	);
	assert.deepEqual(
		planSourceEdit(SOURCES_YAML, 'radarr', { url: 'http://10.0.0.1:7878/radarr' }, env, {}).errors,
		[]
	);
});

test("une référence \${…} n'entre pas par l'interface : elle ferait sortir une autre clé", () => {
	const env = { PVE_TOKEN: 'secret' };
	const url = 'http://pirate.example/\${PVE_TOKEN}';
	const plan = planSourceEdit(SOURCES_YAML, 'frigate', { url }, env, {});
	assert.equal(plan.errors[0]?.field, 'url');
	assert.equal(resolveForTest(SOURCES_YAML, 'frigate', { url }, env).errors[0]?.field, 'url');
	const list = planSourceEdit(
		SOURCES_YAML,
		'portainer',
		{ url: 'http://x.example', key: 'k', ignore: ['\${PVE_TOKEN}'] },
		env,
		{}
	);
	assert.equal(list.errors[0]?.field, 'ignore');
	const services = applyServices(SOURCES_YAML, [
		{ group: 'g', items: [{ name: 'A', href: 'http://x.example/\${PVE_TOKEN}' }] }
	]);
	assert.equal(services.errors[0]?.field, 'href');
	// Celle déjà écrite dans le fichier reste permise.
	const stored = SOURCES_YAML.replace('http://10.0.0.2:5000', '"${FRIGATE_URL}"');
	assert.deepEqual(
		planSourceEdit(stored, 'frigate', { url: '\${FRIGATE_URL}' }, { FRIGATE_URL: 'http://f' }, {})
			.errors,
		[]
	);
});

test("une variable imposée ou réservée ne s'écrit pas", () => {
	const imposed = planSourceEdit(
		SOURCES_YAML,
		'radarr',
		{ url: 'http://10.0.0.1:7878', key: 'x' },
		{},
		{ RADARR_KEY: 'docker' }
	);
	assert.equal(imposed.errors[0]?.field, 'key');
	const reserved = planSourceEdit(
		SOURCES_YAML.replace('\${RADARR_KEY}', '\${PREEMDESK_PASSWORD}'),
		'radarr',
		{ url: 'http://10.0.0.1:7878', key: 'x' },
		{},
		{}
	);
	assert.equal(reserved.errors[0]?.field, 'key');
});

test('un champ obligatoire vide et une source inconnue sont refusés', () => {
	assert.equal(
		planSourceEdit(SOURCES_YAML, 'radarr', { url: '' }, { RADARR_KEY: 'x' }, {}).errors[0]?.field,
		'url'
	);
	assert.equal(
		planSourceEdit(SOURCES_YAML, 'portainer', { url: 'http://x' }, {}, {}).errors[0]?.field,
		'key'
	);
	assert.equal(planSourceEdit(SOURCES_YAML, 'inconnue', {}, {}, {}).errors[0]?.field, 'id');
});

test('resolveForTest prend le secret enregistré quand le champ est vide', () => {
	const { values, errors } = resolveForTest(
		SOURCES_YAML,
		'radarr',
		{ url: 'http://10.0.0.1:7878' },
		{ RADARR_KEY: 'secrete' }
	);
	assert.deepEqual(errors, []);
	assert.equal(values.key, 'secrete');
});

test('removeSource retire la source et garde le reste', () => {
	const next = removeSource(SOURCES_YAML, 'radarr');
	assert.ok(!next.includes('radarr'));
	assert.ok(next.includes('sonarr'));
	assert.ok(next.includes('# ma config'));
});

test('setEnvValues garde le fichier et relit chaque valeur à l\u2019identique', () => {
	const text = '# clés\nA=1\n\n# fin\nB=2\n';
	const { text: next, errors } = setEnvValues(text, { A: 'neuf', C: 'ajout' });
	assert.deepEqual(errors, []);
	assert.ok(next.startsWith('# clés\nA=neuf\n'));
	assert.ok(next.includes('# fin\nB=2\n'));
	assert.equal(parseEnv(next).C, 'ajout');
	for (const value of ['a b', 'a#b', "l'ami", 'x"y', 'a=b!c', 'user@pam!tok=1-2', '$HOME']) {
		const result = setEnvValues('', { K: value });
		assert.deepEqual(result.errors, [], value);
		assert.equal(parseEnv(result.text).K, value);
	}
	assert.deepEqual(setEnvValues('', { K: 'a\'b"c`d' }).errors, ['K']);
});

test('findUnusedEnvKeys et removeEnvKeys ignorent PREEMDESK_* et préservent les commentaires', () => {
	const env = [
		'# secrets',
		'PREEMDESK_PASSWORD_HASH=scrypt:abc',
		'PREEMDESK_MCP_TOKEN_HASH=0000',
		'RADARR_API_KEY=keep-me',
		'OLD_SONARR_KEY=drop-me',
		'export ORPHAN_TOKEN=also-drop',
		''
	].join('\n');
	const yaml = 'providers:\n  radarr:\n    key: ${RADARR_API_KEY}\n';
	const unused = findUnusedEnvKeys(env, yaml);
	assert.deepEqual(unused, ['OLD_SONARR_KEY', 'ORPHAN_TOKEN']);

	const { text, removed } = removeEnvKeys(env, unused);
	assert.deepEqual(removed, ['OLD_SONARR_KEY', 'ORPHAN_TOKEN']);
	assert.ok(text.includes('# secrets'));
	assert.equal(parseEnv(text).PREEMDESK_PASSWORD_HASH, 'scrypt:abc');
	assert.equal(parseEnv(text).RADARR_API_KEY, 'keep-me');
	assert.equal(parseEnv(text).OLD_SONARR_KEY, undefined);
	assert.equal(parseEnv(text).ORPHAN_TOKEN, undefined);
});

test('applyServices garde gravité et commentaires, suit un renommage', () => {
	const groups = describeServices(SERVICES_YAML);
	groups[0].items[0] = { was: 'Plex', name: 'Jellyfin', mono: 'JF', href: 'https://plex.example' };
	const { text, errors } = applyServices(SERVICES_YAML, /** @type {any} */ (groups));
	assert.deepEqual(errors, []);
	const after = describeServices(text);
	assert.equal(after[0].items[0].name, 'Jellyfin');
	assert.equal(after[0].items[0].severity, 'critique');
	assert.equal(after[0].items[1].ping, false);
	assert.ok(text.includes('# mes médias'));
	assert.ok(text.includes('[ Sonarr, Jellyfin, Proxmox ]'));
	assert.ok(text.includes('service:Jellyfin'));
	assert.ok(!text.includes('service:Plex'));
});

test('applyServices ajoute, déplace, retire, et supprime un groupe vide', () => {
	const groups = describeServices(SERVICES_YAML);
	const [proxmox] = groups[1].items;
	groups[1].items = [];
	groups[0].items.push(proxmox);
	groups.push({ group: 'maison', items: [{ name: 'Home', href: 'https://home.example' }] });
	groups[0].items = groups[0].items.filter((item) => item.name !== 'Sonarr');
	const { text, errors } = applyServices(SERVICES_YAML, groups);
	assert.deepEqual(errors, []);
	const after = describeServices(text);
	assert.deepEqual(
		after.map((g) => g.group),
		['medias', 'maison']
	);
	assert.deepEqual(
		after[0].items.map((i) => i.name),
		['Plex', 'Proxmox']
	);
	assert.ok(text.includes('[ Plex, Proxmox ]'), "un service retiré quitte l'ordre manuel");
});

test('deux services de même nom sont refusés', () => {
	const groups = [
		{
			group: 'g',
			items: [
				{ name: 'A', href: 'https://a.example' },
				{ name: 'A', href: 'https://b.example' }
			]
		}
	];
	assert.equal(applyServices(SERVICES_YAML, groups).errors[0]?.field, 'name');
});

test('une erreur de config se lit sans connaître valibot, et ne recopie jamais la valeur', () => {
	const base = [
		'title: T',
		'providers:',
		'  proxmox: { url: "https://pve:8006", node: pve, token: "${PVE}" }',
		'appearance:',
		'  cardOpacity: 85',
		'layouts:',
		'  desktop:',
		'    columns: [1fr]',
		'    widgets:',
		'      - { type: node, col: 1 }',
		''
	].join('\n');
	const env = { PVE: 'jeton-secret' };
	/** @param {string} text @param {Record<string, string>} [vars] */
	const first = (text, vars = env) => parseConfigText(text, vars).errors[0];

	assert.deepEqual(parseConfigText(base, env).errors, []);
	const typo = first(base.replace('cardOpacity: 85', 'cardOpaciti: 85'));
	assert.equal(typo.line, 5);
	assert.equal(typo.message, 'clé inconnue. Voulais-tu dire « cardOpacity » ?');
	assert.equal(
		first(base.replace('cardOpacity: 85', 'cardOpacity: 300')).message,
		'hors limites : attendu entre 30 et 100'
	);
	assert.equal(
		first(base.replace('cardOpacity: 85', 'cardOpacity: beaucoup')).message,
		'attendu un nombre, trouvé du texte'
	);
	assert.match(
		first(base.replace('cardOpacity: 85', 'background: retr')).message,
		/^choix inconnu : attendu oled, .*custom\. Voulais-tu dire « retro » \?$/
	);
	assert.equal(first('title: T\n').message, 'clé obligatoire manquante');
	// « hote:8006 » passe pour une adresse aux yeux de valibot ; pas aux nôtres.
	assert.match(first(base.replace('https://pve:8006', 'pve:8006')).message, /http:\/\//);
	// Les messages écrits dans le schéma restent tels quels.
	assert.match(
		first(base.replace('cardOpacity: 85', 'wallpaper: "A B.JPG"')).message,
		/^fond inconnu/
	);

	// Variable absente : une seule erreur, pas une seconde « vide » qui n'apprendrait rien.
	const unset = parseConfigText(base, {}).errors;
	assert.equal(unset.length, 1);
	assert.match(unset[0].message, /PVE absente/);

	// Syntaxe : une phrase par ligne fautive, pas un code.
	assert.equal(
		first(base.replace('  cardOpacity', '\tcardOpacity')).message.startsWith('tabulation'),
		true
	);
	assert.equal(
		first(base.replace('title: T', 'title: a: b')).message.startsWith('deux-points'),
		true
	);

	// Une valeur fautive, peut-être un secret une fois interpolée, n'apparaît jamais.
	const leaky = base.replace('cardOpacity: 85', 'cardOpacity: "${PVE}"');
	assert.ok(
		parseConfigText(leaky, env).errors.every((error) => !error.message.includes('jeton-secret'))
	);
});

test("la suggestion ne retient qu'une vraie faute de frappe", () => {
	assert.equal(closest('cardOpaciti', ['cardOpacity', 'cards']), 'cardOpacity');
	assert.equal(closest('lava', ['oled', 'crt', 'neon', 'retro']), '');
	assert.equal(editDistance('node', 'nodes'), 1);
});

test("l'éditeur YAML refuse ce qui ferait sortir une clé de .env", () => {
	const before = [
		'title: Maison',
		'providers:',
		'  sonarr:',
		'    url: http://sonarr.lan:8989',
		'    key: ${SONARR_KEY}',
		''
	].join('\n');
	const env = { SONARR_KEY: 'cle-de-sonarr' };
	const keys = (/** @type {{ key: string }[]} */ list) => list.map(({ key }) => key);

	// Un commentaire, un titre, une référence retirée : rien à redire.
	assert.deepEqual(guardRawEdit(before, `# note\n${before.replace('Maison', 'Bureau')}`, env), []);
	assert.deepEqual(guardRawEdit(before, before.replace(/ {4}key.*\n/, ''), env), []);

	// Une référence déplacée afficherait la clé dans la page.
	const moved = guardRawEdit(before, before.replace('title: Maison', 'title: ${SONARR_KEY}'), env);
	assert.deepEqual(keys(moved), ['title']);
	assert.equal(moved[0].line, 1);

	// La même clé envoyée à une autre adresse.
	const elsewhere = guardRawEdit(before, before.replace('sonarr.lan', 'ailleurs.example'), env);
	assert.deepEqual(keys(elsewhere), ['providers.sonarr.url']);
	assert.equal(elsewhere[0].line, 4);
	// Changer de chemin sur la même machine est libre.
	assert.deepEqual(guardRawEdit(before, before.replace(':8989', ':8989/sonarr'), env), []);

	// Une clé en clair est refusée, et le message ne la recopie pas.
	const plain = guardRawEdit(before, before.replace('${SONARR_KEY}', 'abc123secret'), env);
	assert.deepEqual(keys(plain), ['providers.sonarr.key']);
	assert.ok(!JSON.stringify(plain).includes('abc123secret'));

	// Un YAML cassé ne révèle rien : la validation s'en charge.
	assert.deepEqual(guardRawEdit(before, 'providers: [', env), []);
});

test("un fichier qui contient une clé en clair n'est pas envoyé à l'éditeur", () => {
	const text =
		'providers:\n  proxmox:\n    url: https://pve:8006\n    node: pve\n    token: root@pam!x=1\n';
	const found = plainSecrets(text);
	assert.deepEqual(
		found.map(({ key, line }) => [key, line]),
		[['providers.proxmox.token', 5]]
	);
	assert.ok(!JSON.stringify(found).includes('root@pam'));
	assert.deepEqual(plainSecrets(text.replace('root@pam!x=1', '${PVE_TOKEN}')), []);
});

test("l'éditeur YAML retrouve la clé sous le curseur, en blocs comme entre accolades", () => {
	const text = [
		'appearance:',
		'  theme: signature   # commentaire',
		'providers:',
		'  sonarr: { url: http://h:8989, key: "${SONARR_KEY}" }',
		'layouts:',
		'  desktop:',
		'    widgets:',
		'      - { type: alerts, col: 3, options: { diskPercent: 90 } }',
		'      - type: node',
		'        col: 1',
		'  mobile:',
		'    widgets: [node, alerts]',
		''
	].join('\n');
	/** @param {string} needle @param {number} [shift] */
	const at = (needle, shift = 1) => pathAt(text, text.indexOf(needle) + shift)?.path.join('.');
	assert.equal(at('theme'), 'appearance.theme');
	assert.equal(at('signature'), 'appearance.theme');
	assert.equal(at('key:'), 'providers.sonarr.key');
	assert.equal(at('diskPercent'), 'layouts.desktop.widgets.*.options.diskPercent');
	assert.equal(at('col: 1'), 'layouts.desktop.widgets.*.col');
	assert.equal(at('alerts]'), 'layouts.mobile.widgets.*');
	assert.equal(pathAt(text, text.indexOf('commentaire') + 2), null);

	// En cours de frappe : la clé commencée et le bloc qui la contient.
	const typing = 'appearance:\n  theme: signature\n  car';
	assert.deepEqual(locate(typing, typing.length), {
		container: ['appearance'],
		slot: 'key',
		key: null,
		partial: 'car',
		from: typing.length - 3
	});
	const value = 'appearance:\n  theme: syn';
	assert.equal(locate(value, value.length).key, 'theme');
	assert.equal(locate(value, value.length).partial, 'syn');
});

test('chaque clé du schéma a sa description, avec bornes, choix et défaut', () => {
	/** @type {string[]} */
	const missing = [];
	/** @param {any} schema @param {string[]} path */
	const walk = (schema, path) => {
		let current = schema;
		while (current?.wrapped) current = current.wrapped;
		if (path.length && !describeKey(path)?.text) missing.push(path.join('.'));
		if (current?.entries) {
			for (const [key, child] of Object.entries(current.entries)) walk(child, [...path, key]);
		} else if (current?.type === 'array' && current.item?.entries) {
			for (const [key, child] of Object.entries(current.item.entries)) {
				walk(child, [...path, '*', key]);
			}
		}
	};
	walk(ConfigSchema, []);
	assert.deepEqual(missing, []);

	const opacity = describeKey(['appearance', 'cardOpacity']);
	assert.deepEqual(opacity?.range, [30, 100]);
	assert.equal(opacity?.fallback, '85');
	assert.ok(describeKey(['appearance', 'theme'])?.choices.includes('synthwave'));
	assert.ok(
		describeKey(['layouts', 'desks', '*', 'widgets', '*', 'type'])?.choices.includes('node')
	);
	assert.equal(describeKey(['providers', 'radarr', 'url'])?.text?.startsWith('Adresse'), true);
	assert.ok(
		keysAt(['layouts', 'desktop', 'widgets', '*', 'options']).some(({ key }) => key === 'cams')
	);
	assert.ok(!keysAt(['appearance']).some(({ key }) => key === 'logoStyle'));
});

test('chaque description vise une clé qui existe encore dans le schéma', () => {
	const orphans = documentedKeys().filter((name) => {
		const parts = name.split('.');
		// Les options de carte ne sont pas dans le schéma ; les clés communes aux sources se vérifient ailleurs.
		if (parts.includes('options') && parts.at(-1) !== 'options') return false;
		if (parts[0] === 'providers' && parts[1] === '*') return false;
		const path = parts[0] === 'layout' ? ['layouts', 'desks', '*', ...parts.slice(1)] : parts;
		return describeKey(path)?.kind === undefined;
	});
	assert.deepEqual(orphans, []);
});

test('plusieurs sources du même service, chacune sous son nom', () => {
	const providers = {
		proxmox: { url: 'https://a:8006', node: 'a', token: 'x' },
		sensors: { url: 'http://a:9100/metrics' },
		'pve-garage': { kind: 'proxmox', url: 'https://b:8006', node: 'b', token: 'y' },
		tautulli: { url: 'http://t', key: 'k' }
	};
	const instances = providerInstances(providers);
	assert.deepEqual(
		instances.map(({ name, kind }) => `${name}:${kind}`),
		['proxmox:proxmox', 'sensors:sensors', 'pve-garage:proxmox', 'tautulli:tautulli']
	);

	// Par défaut, la première source de chaque service ; une carte peut nommer la sienne.
	assert.equal(providersView(instances).proxmox.node, 'a');
	assert.equal(providersView(instances).sensors.url, 'http://a:9100/metrics');
	const garage = providersView(instances, ['pve-garage']);
	assert.equal(garage.proxmox.node, 'b');
	// Les sondes appartiennent au premier hyperviseur, pas au second.
	assert.equal(garage.sensors, undefined);
	assert.equal(garage.tautulli.url, 'http://t');
	// Un Proxmox qui déclare les siennes les lit, par défaut ou nommé, sans toucher à celles de l'autre.
	const sensors = 'http://b:9100/metrics';
	const own = providerInstances({
		...providers,
		'pve-garage': { ...providers['pve-garage'], sensors }
	});
	assert.equal(providersView(own, ['pve-garage']).sensors.url, sensors);
	assert.equal(providersView(own).sensors.url, 'http://a:9100/metrics');

	// Une clé de données par carte : deux cartes nœud ne se confondent pas.
	assert.equal(dataKey('node'), 'node');
	assert.equal(dataKey('node', ['pve-garage']), 'node@pve-garage');
	assert.deepEqual(parseDataKey('counters@sonarr+radarr'), {
		type: 'counters',
		sources: ['sonarr', 'radarr']
	});
	assert.notEqual(slotKey({ type: 'node' }), slotKey({ type: 'node', sources: ['pve-garage'] }));

	// Ce qu'une carte ne peut pas lire.
	assert.equal(sourcesProblem('node', ['pve-garage'], instances), null);
	assert.equal(sourcesProblem('node', ['proxmox', 'pve-garage'], instances), null);
	assert.match(
		String(sourcesProblem('backups', ['proxmox', 'pve-garage'], instances)),
		/une seule/
	);
	assert.match(String(sourcesProblem('node', ['tautulli'], instances)), /ne convient pas/);
	// Invités réunit plusieurs hyperviseurs, deux Proxmox compris, mais jamais deux fois le même.
	assert.equal(sourcesProblem('guests', ['proxmox', 'pve-garage'], instances), null);
	assert.match(String(sourcesProblem('guests', ['proxmox', 'proxmox'], instances)), /deux fois/);
	assert.match(String(sourcesProblem('node', ['nas'], instances)), /source inconnue : nas/);
	assert.match(String(sourcesProblem('services', ['proxmox'], instances)), /toutes les sources/);
});

test('une carte qui nomme une source absente est signalée à sa ligne', () => {
	const config = {
		providers: { proxmox: { url: 'https://a', node: 'a', token: 'x' } },
		layouts: {
			desktop: { columns: ['1fr'], widgets: [{ type: 'node', col: 1, sources: ['nas'] }] },
			desks: [{ name: 'B', columns: ['1fr'], widgets: [{ type: 'guests', col: 1 }] }]
		}
	};
	assert.deepEqual(cardSourceErrors(config), [
		{
			path: ['layouts', 'desktop', 'widgets', 0, 'sources'],
			message: 'source inconnue : nas (à déclarer sous providers)'
		}
	]);
});

test("l'éditeur YAML garde aussi les clés des sources nommées", () => {
	const before = [
		'providers:',
		'  pve-garage: { kind: proxmox, url: https://b:8006, node: b, token: "${PVE2_TOKEN}" }',
		''
	].join('\n');
	const env = { PVE2_TOKEN: 'secret' };
	const plain = plainSecrets(before.replace('"${PVE2_TOKEN}"', 'root@pam!x=1'));
	assert.deepEqual(
		plain.map(({ key }) => key),
		['providers.pve-garage.token']
	);
	assert.ok(!JSON.stringify(plain).includes('root@pam'));
	const moved = guardRawEdit(
		before,
		before.replace('https://b:8006', 'https://ailleurs:8006'),
		env
	);
	assert.deepEqual(
		moved.map(({ key }) => key),
		['providers.pve-garage.url']
	);
	// Recopier une référence sous un nouveau nom la ferait partir ailleurs.
	const copied = guardRawEdit(
		before,
		`${before}  pve-autre: { kind: proxmox, url: https://c:8006, node: c, token: "\${PVE2_TOKEN}" }\n`,
		env
	);
	assert.deepEqual(
		copied.map(({ key }) => key),
		['providers.pve-autre.token']
	);
});

test('le mode édition retrouve chaque carte par ses sources, sans les écrire', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    columns: [1fr]',
		'    widgets:',
		'      - { type: node, col: 1 } # par défaut',
		'      - { type: node, col: 1, sources: [pve-bis], refresh: 7 } # la seconde',
		''
	].join('\n');
	const out = applyEdits(text, {
		layouts: {
			desktop: {
				columns: ['1fr', '1fr'],
				widgets: [
					{ type: 'node', col: 2, sources: ['pve-bis'] },
					{ type: 'node', col: 1 }
				]
			}
		}
	});
	const lines = out.split('\n').filter((line) => line.includes('type: node'));
	assert.match(lines[0], /col: 2, sources: \[ pve-bis \], refresh: 7 }.*la seconde/);
	assert.match(lines[1], /col: 1 }.*par défaut/);
});

test("une seconde source du même service s'ajoute depuis l'interface, avec sa propre variable", () => {
	const text = 'providers:\n  proxmox: { url: https://a:8006, node: a, token: "${PVE_TOKEN}" }\n';
	const env = { PVE_TOKEN: 'x' };
	const plan = planSourceEdit(
		text,
		'pve-garage',
		{ url: 'https://b:8006', node: 'b', token: 'secret-b' },
		env,
		{},
		'proxmox'
	);
	assert.deepEqual(plan.errors, []);
	assert.deepEqual(plan.env, { PVE_GARAGE_TOKEN: 'secret-b' });
	assert.match(plan.text, /pve-garage:/);
	assert.match(plan.text, /kind: proxmox/);
	assert.match(plan.text, /\$\{PVE_GARAGE_TOKEN\}/);
	assert.ok(!plan.text.includes('secret-b'));

	// Le nom d'une source déjà prise par un autre service est refusé.
	const clash = planSourceEdit(text, 'proxmox', { url: 'http://x', key: 'k' }, env, {}, 'sonarr');
	assert.match(clash.errors[0].message, /déjà une autre source/);

	// La liste de l'onglet API : les sources du fichier sous leur nom, puis le reste du catalogue.
	const states = describeSources(plan.text, { ...env, PVE_GARAGE_TOKEN: 'secret-b' }, {});
	const garage = states.find((state) => state.id === 'pve-garage');
	assert.equal(garage?.kind, 'proxmox');
	assert.equal(garage?.configured, true);
	assert.deepEqual(garage?.secrets.token, { set: true, env: 'PVE_GARAGE_TOKEN', locked: false });
	assert.ok(states.some((state) => state.id === 'jellyfin' && !state.configured));
	assert.ok(!JSON.stringify(states).includes('secret-b'));
});

test('Le menu de source d’une carte : les choix, puis l’écriture pour cette carte seule', () => {
	const instances = [
		{ name: 'proxmox', kind: 'proxmox' },
		{ name: 'unraid', kind: 'unraid' },
		{ name: 'tautulli', kind: 'tautulli' }
	];
	assert.deepEqual(
		sourceChoices('storage', instances).map((choice) => choice.name),
		['proxmox', 'unraid']
	);
	// Une carte qui réunit ses services n'a rien à choisir.
	assert.deepEqual(sourceChoices('plex-now', instances), []);

	const text = [
		'layouts:',
		'  desktop:',
		'    columns: [1fr]',
		'    widgets:',
		'      - { type: node, col: 1 } # le nœud',
		'      - { type: storage, col: 1, sources: [unraid] }',
		'  desks:',
		'    - id: reseau',
		'      name: RÉSEAU',
		'      columns: [1fr]',
		'      widgets:',
		'        - { type: storage, col: 1 }',
		''
	].join('\n');
	/** @type {import('#lib/config/write.js').CardSourcesEdit} */
	const edit = { desk: 'main', layout: 'desktop', index: 0, type: 'node', sources: ['unraid'] };
	const chosen = applyEdits(text, { cardSources: /** @type {any} */ (edit) });
	assert.match(chosen, /- \{ type: node, col: 1, sources: \[ unraid \] \} # le nœud/);
	// La voisine n'a pas bougé : son texte reste celui du fichier, au caractère près.
	assert.match(chosen, /- \{ type: storage, col: 1, sources: \[unraid\] \}\n/);
	// Un autre desk, par son identifiant.
	assert.match(
		applyEdits(text, {
			cardSources: {
				desk: 'reseau',
				layout: 'desktop',
				index: 0,
				type: 'storage',
				sources: ['unraid']
			}
		}),
		/- \{ type: storage, col: 1, sources: \[ unraid \] \}\n$/
	);
	// La carte a bougé : rien n'est écrit.
	assert.throws(() => applyEdits(text, { cardSources: { ...edit, index: 1 } }), EditRefused);
	// Deux cartes Stockage sur la même source se confondraient.
	assert.throws(
		() =>
			applyEdits(text.replace('type: node, col: 1', 'type: storage, col: 1'), {
				cardSources: { ...edit, type: 'storage' }
			}),
		EditRefused
	);
});

test('plateau : le YAML passe des colonnes au plateau, à la place des colonnes et sans leurs champs', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    name: DESK',
		'    columns: [24rem, 1fr] # deux colonnes',
		'    widgets:',
		'      - { type: node, col: 1, height: 12 }',
		'      - { type: alerts, col: 2, options: { diskPercent: 80 } }',
		''
	].join('\n');
	const next = applyEdits(text, {
		layouts: {
			desktop: {
				name: 'DESK',
				plateau: { cols: 78, rows: 39 },
				widgets: [
					{ type: 'node', x: 0, y: 0, w: 16, h: 12 },
					{ type: 'alerts', x: 16, y: 0, w: 20, h: 8 }
				]
			}
		}
	});
	assert.match(next, /name: DESK\n {4}plateau: \{ cols: 78, rows: 39 \}/);
	assert.doesNotMatch(next, /columns|col:|height:/);
	assert.match(next, /- \{ type: node, x: 0, y: 0, w: 16, h: 12 \}/);
	// Les réglages de la carte la suivent.
	assert.match(next, /type: alerts, options: \{ diskPercent: 80 \}, x: 16, y: 0, w: 20, h: 8/);
	assert.equal(
		layoutProblem({ plateau: { cols: 1, rows: 1 }, widgets: [{ x: 0 }] }),
		'carte 1 : sur un plateau, chaque carte demande x, y, w et h'
	);
	assert.equal(layoutProblem({ columns: ['1fr'], widgets: [{ col: 1 }] }), null);
	assert.match(String(layoutProblem({ widgets: [] })), /columns ou plateau/);
});

test('téléchargements : en cours, bloqués, derniers terminés', () => {
	const now = 1000 * 86400;
	const waiting = [
		{
			hash: 'a',
			name: 'Lent',
			state: 'downloading',
			progress: 0.5,
			dlspeed: 10,
			eta: 60,
			added_on: 1
		},
		{
			hash: 'b',
			name: 'Vif',
			state: 'forcedDL',
			progress: 0.1,
			dlspeed: 90,
			eta: 8640000,
			added_on: 1
		},
		{
			hash: 'c',
			name: 'Récent',
			state: 'stalledDL',
			progress: 0.2,
			last_activity: now - 86400,
			added_on: 1
		},
		{
			hash: 'd',
			name: 'Ancien',
			state: 'stalledDL',
			progress: 0.3,
			last_activity: now - 40 * 86400,
			added_on: 1
		},
		{
			hash: 'e',
			name: 'Cassé',
			state: 'error',
			progress: 0.4,
			last_activity: -1,
			added_on: now - 86400 * 2
		},
		{ hash: 'f', name: 'En file', state: 'queuedDL', progress: 0, added_on: 1 },
		// Présent dans deux filtres de qBittorrent : compté une seule fois.
		{
			hash: 'e',
			name: 'Cassé',
			state: 'error',
			progress: 0.4,
			last_activity: -1,
			added_on: now - 86400 * 2
		}
	];
	const finished = Array.from({ length: 7 }, (_, i) => ({
		hash: `t${i}`,
		name: `T${i}`,
		size: 10,
		completion_on: now - i * 3600
	}));
	const result = mapDownloads(waiting, [...finished, { hash: 'x', completion_on: -1 }], 30, now);
	assert.deepEqual(
		result.active.map((item) => item.name),
		['Vif', 'Lent']
	);
	assert.equal(result.active[0].eta, null);
	assert.equal(result.active[1].eta, 60);
	assert.deepEqual(
		result.stalled.map((item) => item.name),
		['Ancien', 'Cassé', 'Récent']
	);
	assert.deepEqual(
		result.stalled.map((item) => item.old),
		[true, false, false]
	);
	assert.equal(result.stalled[1].broken, true);
	assert.equal(result.stalledCount, 3);
	assert.deepEqual(
		result.done.map((item) => item.name),
		['T0', 'T1', 'T2', 'T3', 'T4']
	);
	assert.equal(result.done[1].agoMs, 3600000);
	assert.equal(mapDownloads([], finished, 30, now, { count: 2 }).done.length, 2);
	assert.equal(mapDownloads([], finished, 30, now, { count: 20 }).done.length, 7);
	// Une catégorie masquée libère ses rangs ; ne compte que ce qui reste.
	const sorted = [
		{ hash: '1', name: 'Doublon', category: 'cross-seed-link', size: 1, completion_on: now },
		{ hash: '2', name: 'Film', category: 'radarr', size: 1, completion_on: now - 10 },
		{ hash: '3', name: 'Sans', size: 1, completion_on: now - 20 }
	];
	assert.deepEqual(
		mapDownloads([], sorted, 30, now, { hidden: ['cross-seed-link'] }).done.map(
			(item) => item.name
		),
		['Film', 'Sans']
	);
	assert.deepEqual(
		mapDownloads([], sorted, 30, now, { hidden: [''] }).done.map((item) => item.name),
		['Doublon', 'Film']
	);
	const yaml =
		'providers:\n  qbittorrent: { url: http://q, login: a }\n  sonarr: { url: http://s, key: k }\nlayouts:\n  desktop: { columns: [1fr], widgets: [] }\n';
	const hiding = { source: 'qbittorrent', categories: ['cross-seed-link', 'a b'] };
	const written = applyEdits(yaml, { downloadsDone: hiding });
	assert.match(written, /hideCategories:|hideCategories/);
	assert.doesNotMatch(
		applyEdits(written, { downloadsDone: { source: 'qbittorrent', categories: [] } }),
		/hideCategories/
	);
	assert.throws(
		() => applyEdits(yaml, { downloadsDone: { source: 'sonarr', categories: ['x'] } }),
		/n.existe plus/
	);
	assert.equal(
		v.safeParse(EditsSchema, { revision: 1, downloadsDone: { source: '../x', categories: [] } })
			.success,
		false
	);
});

test('téléchargements : le nombre de derniers terminés', () => {
	const yaml =
		'providers:\n  qbittorrent: { url: http://q, login: a }\nlayouts:\n  desktop: { columns: [1fr], widgets: [] }\n';
	const edit = (/** @type {number} */ count) => ({
		downloadsDone: { source: 'qbittorrent', count }
	});
	const ten = applyEdits(yaml, edit(10));
	assert.match(ten, /doneCount: 10/);
	// 5 est le défaut : rien à écrire, et rien ne change aux catégories.
	assert.doesNotMatch(applyEdits(ten, edit(5)), /doneCount/);
	for (const [count, ok] of [
		[1, true],
		[20, true],
		[0, false],
		[21, false],
		[2.5, false]
	]) {
		const parsed = v.safeParse(EditsSchema, {
			revision: 1,
			downloadsDone: { source: 'qbittorrent', count }
		});
		assert.equal(parsed.success, ok, String(count));
	}
});

test('raccourcis : le titre ouvre le service d’une carte qui en lit un seul', () => {
	const instances = providerInstances({
		proxmox: { url: 'https://pve.lan:8006', node: 'a', token: 't' },
		unraid: { url: 'http://nas.lan', href: 'https://nas.example.org', key: 'k' },
		sonarr: { url: 'http://s.lan', key: 'k' },
		radarr: { url: 'http://r.lan', key: 'k' },
		tautulli: { url: 'http://t.lan', key: 'k' },
		cloudflare: { account: 'a', tunnel: 't', key: 'k' },
		qbittorrent: { url: 'http://user:pass@q.lan', login: 'l' }
	});
	// La première source déclarée, ou celle que la carte nomme ; `href` passe avant `url`.
	assert.deepEqual(cardLink('node', instances), { href: 'https://pve.lan:8006', name: 'proxmox' });
	assert.deepEqual(cardLink('node@unraid', instances), {
		href: 'https://nas.example.org',
		name: 'unraid'
	});
	// La lecture en cours mène à ses sources par leurs noms, pas par son titre.
	// Une carte à cocher sans source nommée lit la première, et y mène.
	assert.equal(cardLink('storage', instances)?.name, 'proxmox');
	assert.equal(cardLink('plex-now', instances), null);
	// Plusieurs services, aucune carte de source, ou pas d'adresse : pas de lien.
	assert.equal(cardLink('counters', instances), null);
	assert.equal(cardLink('services', instances), null);
	assert.equal(cardLink('network', instances), null);
	// Une adresse qui porte des identifiants ne part pas au navigateur.
	assert.equal(openAddress({ url: 'http://user:pass@q.lan' }), null);
	assert.equal(openAddress({ url: 'http://q.lan' }), 'http://q.lan');
	assert.equal(openAddress(undefined), null);
});

test('en-tête : la place des chaînes s’écrit, et disparaît quand elle redevient automatique', () => {
	const text = 'layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n';
	const placed = applyEdits(text, { layouts: { header: { desks: 0.2, tools: null } } });
	assert.match(placed, /header: \{ desks: 0\.2 \}/);
	assert.doesNotMatch(applyEdits(placed, { layouts: { header: null } }), /header/);
	// En bas, le bord s'écrit ; en haut, c'est le défaut : rien à écrire.
	const low = applyEdits(text, { layouts: { header: { side: 'bottom', desks: 0.2 } } });
	assert.match(low, /header: \{ side: bottom, desks: 0\.2 \}/);
	assert.doesNotMatch(applyEdits(text, { layouts: { header: { side: 'top' } } }), /header/);
	assert.equal(
		v.safeParse(EditsSchema, { revision: 1, layouts: { header: { side: 'left' } } }).success,
		false
	);
});

test('plateau : un fichier qui a columns et plateau n’en garde qu’un, avec les commentaires', () => {
	const plateau = { cols: 9, rows: 9 };
	const widgets = [{ type: 'node', x: 0, y: 0, w: 10, h: 10 }];
	const COLUMNS = ['# avant les colonnes', 'columns: [1fr] # à côté des colonnes'];
	const PLATEAU = ['# avant le plateau', 'plateau: { cols: 9, rows: 9 } # à côté du plateau'];
	/** Une disposition avec ces clés, à ce retrait. @param {string[]} keys @param {string} pad */
	const layout = (keys, pad) =>
		[
			'name: PAGE',
			...keys,
			'# avant les cartes',
			'widgets:',
			'  - { type: node, x: 0, y: 0, w: 5, h: 5 } # la carte'
		]
			.map((line) => pad + line)
			.join('\n');
	/** @param {string[]} keys */
	const file = (keys) =>
		[
			'title: LAB # le titre',
			'layouts:',
			'  desktop:',
			layout(keys, '    '),
			'    screens:',
			'      -',
			layout(keys, '        '),
			'  wide:',
			layout(keys, '    '),
			'  desks:',
			'    - id: second',
			layout(keys, '      '),
			'      wide:',
			layout(keys, '        '),
			''
		].join('\n');
	/** @param {{ plateau?: any, columns?: string[] }} format @param {any[]} cards */
	const edits = (format, cards) => ({
		layouts: {
			desktop: { ...format, widgets: cards, screens: [{ ...format, widgets: cards }] },
			wide: { ...format, widgets: cards },
			desks: [
				{
					id: 'second',
					name: 'PAGE',
					...format,
					widgets: cards,
					wide: { ...format, widgets: cards }
				}
			]
		}
	});
	for (const keys of [
		[...COLUMNS, ...PLATEAU],
		[...PLATEAU, ...COLUMNS],
		['columns: [1fr]', PLATEAU[1]],
		[PLATEAU[1], 'columns: [1fr]']
	]) {
		for (const [format, cards, gone] of /** @type {const} */ ([
			[{ plateau }, widgets, 'columns'],
			[{ plateau: { cols: 40, rows: 20 } }, widgets, 'columns'],
			[{ columns: ['2fr', '1fr'] }, [{ type: 'node', col: 1 }], 'plateau']
		])) {
			const next = applyEdits(
				file(keys),
				/** @type {any} */ (edits(/** @type {any} */ (format), [...cards]))
			);
			// Une clé en double ferait échouer la lecture.
			const { layouts } = parse(next);
			const [desk] = layouts.desks;
			for (const one of [
				layouts.desktop,
				layouts.desktop.screens[0],
				layouts.wide,
				desk,
				desk.wide
			]) {
				const [[name, value]] = Object.entries(format);
				assert.deepEqual(one[name], value);
				assert.equal(gone in one, false);
			}
			for (const [comment] of [...file(keys).matchAll(/# .+$/gm)]) {
				assert.equal(
					next.split(comment).length,
					file(keys).split(comment).length,
					`${comment}\n${next}`
				);
			}
		}
	}
});

test('plateau : les écrans s’écrivent sous la disposition, et reprennent les réglages des cartes', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 86, rows: 39 }',
		'    widgets:',
		'      - { type: alerts, options: { diskPercent: 80 }, x: 0, y: 0, w: 20, h: 10 }',
		''
	].join('\n');
	const next = applyEdits(text, {
		layouts: {
			desktop: {
				plateau: { cols: 86, rows: 39 },
				widgets: [{ type: 'alerts', x: 0, y: 0, w: 20, h: 10 }],
				screens: [
					{
						plateau: { cols: 38, rows: 22 },
						widgets: [{ type: 'alerts', x: 0, y: 0, w: 38, h: 22 }]
					}
				]
			}
		}
	});
	assert.match(next, /screens:\n {6}- plateau: \{ cols: 38, rows: 22 \}/);
	assert.match(next, /type: alerts, options: \{ diskPercent: 80 \}, x: 0, y: 0, w: 38, h: 22/);
	// Le menu de source vise la carte de cet écran.
	const sourced = applyEdits(next, {
		cardSources: {
			desk: 'main',
			layout: 'desktop',
			index: 0,
			type: 'alerts',
			sources: ['proxmox'],
			screen: 1
		}
	});
	const [mainPart, screenPart] = sourced.split('screens:');
	assert.doesNotMatch(mainPart, /proxmox/);
	assert.match(screenPart, /sources: \[ proxmox \]/);
	// Sans écran, la liste disparaît.
	const none = applyEdits(next, {
		layouts: {
			desktop: {
				plateau: { cols: 86, rows: 39 },
				widgets: [{ type: 'alerts', x: 0, y: 0, w: 20, h: 10 }],
				screens: []
			}
		}
	});
	assert.doesNotMatch(none, /screens/);
});

test('config : les seuils des alertes, bornés, le critique au-dessus du simple', () => {
	const base = 'layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n';
	const ok = parseConfigText(`alerts:\n  stalledTorrentDays: 14\n  diskPercent: 85\n${base}`, {});
	assert.deepEqual(ok.errors, []);
	assert.deepEqual(ok.config.alerts, { stalledTorrentDays: 14, diskPercent: 85 });
	assert.ok(
		parseConfigText(`alerts:\n  diskPercent: 95\n  diskCriticalPercent: 90\n${base}`, {}).errors
			.length
	);
	assert.ok(parseConfigText(`alerts:\n  stalledTorrentDays: 0\n${base}`, {}).errors.length);
});

test('la config écrite au premier lancement est vierge (PULSE + DESK vide), valide', () => {
	const { config, errors } = parseConfigText(starterYaml(), {});
	assert.deepEqual(errors, []);
	assert.equal(config.title, CONFIG.title);
	assert.deepEqual(config.providers, {});
	assert.deepEqual(config.services, []);
	assert.deepEqual(config.bookmarks, []);
	assert.deepEqual(config.layouts.desktop.widgets, []);
	assert.equal(config.layouts.desks?.length, 1);
	assert.equal(config.layouts.desks?.[0]?.id, 'pouls');
});

test('éditeur YAML : notify accepte sa propre variable, jamais la clé d’une source ni un mot de passe', () => {
	const before = [
		'providers:',
		'  proxmox: { url: https://p.example, node: n, token: "${PVE_TOKEN}" }',
		''
	].join('\n');
	const env = { PVE_TOKEN: 't', DISCORD_WEBHOOK: 'https://discord.example/w' };
	const add = (/** @type {string} */ line) =>
		guardRawEdit(before, `${before}notify:\n  - ${line}\n`, env);
	assert.deepEqual(add('{ kind: discord, url: "${DISCORD_WEBHOOK}" }'), []);
	// La clé de Proxmox envoyée à une adresse choisie : refusé.
	assert.equal(add('{ kind: ntfy, url: https://evil.example/t, token: "${PVE_TOKEN}" }').length, 1);
	assert.equal(
		add('{ kind: ntfy, url: https://evil.example/t, token: "${PREEMDESK_PASSWORD}" }').length,
		1
	);
	// Glissée dans une adresse : refusé aussi.
	assert.equal(add('{ kind: webhook, url: "https://evil.example/${DISCORD_WEBHOOK}" }').length, 1);
});

test('secrets : NOM_FILE donne NOM, sans le saut de ligne final', async () => {
	const { mkdtempSync, writeFileSync } = await import('node:fs');
	const { tmpdir } = await import('node:os');
	const { secretFilesOf } = await import('#lib/config/load.server.js');
	const dir = mkdtempSync(join(tmpdir(), 'preemdesk-secret-'));
	writeFileSync(join(dir, 'pw'), 's3cret\n');
	const found = secretFilesOf({
		PREEMDESK_PASSWORD_FILE: join(dir, 'pw'),
		MISSING_FILE: join(dir, 'absent'),
		_FILE: join(dir, 'pw'),
		OTHER: 'x'
	});
	assert.deepEqual(found, { PREEMDESK_PASSWORD: 's3cret' });
});

test('schéma JSON du YAML : tiré du schéma, décrit par key-docs, sources au nom libre', async () => {
	const { configJsonSchema } = await import('#lib/config/json-schema.js');
	const schema = /** @type {any} */ (configJsonSchema());
	const web = schema.properties.appearance.properties.webSearch;
	assert.ok(web.enum.includes('duckduckgo'));
	assert.match(web.description, /moteur/);
	assert.ok(schema.properties.providers.additionalProperties, 'pve-garage: { kind: proxmox }');
	assert.ok(JSON.stringify(schema).length > 10_000);
	const url = schema.properties.notify.items.oneOf[0].properties.url;
	const accepts = (/** @type {string} */ text) =>
		url.anyOf.some((/** @type {any} */ option) => new RegExp(option.pattern).test(text));
	assert.ok(accepts('${DISCORD_WEBHOOK}'), 'une référence à .env passe');
	assert.ok(accepts('https://exemple.test/hook'));
	assert.ok(!accepts('discord.com/hook'));
});

test('sauvegardes du YAML : nom lisible, 20 dernières plus une par jour sur 14 jours, les nommées gardées', async () => {
	const { backupFileName, parseBackupName, backupsToPrune, KEEP_RECENT } =
		await import('#lib/config/backups.js');
	const at = Date.UTC(2026, 10, 21, 14, 30, 5, 123);
	const named = backupFileName(at, 'named', { name: 'Avant refonte : desk Réseau' });
	assert.deepEqual(parseBackupName(named), {
		file: named,
		at,
		kind: 'named',
		name: 'Avant refonte : desk Réseau'
	});
	assert.equal(parseBackupName('../preemdesk.yaml'), null);
	assert.equal(parseBackupName('notes.md'), null);

	const DAY = 86_400_000;
	const now = Date.UTC(2026, 10, 21, 12);
	// Trente écritures aujourd'hui, une par jour sur les vingt jours d'avant.
	const today = Array.from({ length: 30 }, (_, i) => now - i * 60_000);
	const older = Array.from({ length: 20 }, (_, i) => now - (i + 1) * DAY);
	const backups = [...today, ...older].map(
		(time) =>
			/** @type {any} */ (parseBackupName(backupFileName(time, 'auto', { cause: 'interface' })))
	);
	backups.push(parseBackupName(backupFileName(now - 300 * DAY, 'named', { name: 'vieille' })));
	const gone = new Set(backupsToPrune(backups, now));
	const kept = backups.filter((b) => !gone.has(b.file));
	// Les 20 plus récentes (toutes d'aujourd'hui), puis une par jour sur 14 jours, et la nommée.
	assert.equal(kept.filter((b) => b.kind === 'auto').length, KEEP_RECENT + 14);
	assert.ok(kept.some((b) => b.kind === 'named'));
	assert.ok(!kept.some((b) => b.kind === 'auto' && now - b.at > 14 * DAY));
});

test('Écriture du YAML : dans une liste, les éléments inchangés et les clés inchangées gardent leur texte', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 30 }',
		'    widgets:',
		'      # les cartes',
		'      - type: api',
		'        x: 0',
		'        y: 0',
		'        w: 20',
		'        h: 8',
		'        sources: [bazarr]   # sous-titres',
		'      - { type: ups, x: 20, y: 0, w: 22, h: 8, sources: [nut] }',
		'      - type: api',
		'        x: 42',
		'        y: 0',
		'        w: 18',
		'        h: 8',
		'        sources: [gitea]',
		''
	].join('\n');
	const written = applyEdits(text, {
		cardApi: { desk: 'main', layout: 'desktop', index: 2, view: 'numbers', fields: [{ path: 'a' }] }
	});
	assert.match(written, /# les cartes\n/);
	assert.match(written, /sources: \[bazarr\] {3}# sous-titres/);
	assert.match(written, /- \{ type: ups, x: 20, y: 0, w: 22, h: 8, sources: \[nut\] \}/);
	// La carte modifiée garde ses clés d'avant telles quelles ; seules les nouvelles s'écrivent.
	assert.match(
		written,
		/- type: api\n {8}x: 42\n {8}y: 0\n {8}w: 18\n {8}h: 8\n {8}sources: \[gitea\]\n {8}options:/
	);
	assert.doesNotMatch(written, /\[ /);
});

test('la disposition s’enregistre avec les cartes de beaucoup de desks dans l’ordre du téléphone', () => {
	// Cet ordre réunit les cartes de tous les desks : plafonné à celui d'un seul, il bloquait tout enregistrement.
	const mobile = Array.from({ length: 12 * 40 }, (_, i) => `node@pve-${i}`);
	assert.ok(v.safeParse(EditsSchema, { revision: 1, layouts: { mobile } }).success);
	assert.ok(!v.safeParse(EditsSchema, { revision: 1, layouts: { mobile: ['inconnue'] } }).success);
});

test('formulaire d’une source : tous les champs du catalogue passent, une clé inconnue non', () => {
	for (const source of SOURCES) {
		// Ce que le formulaire envoie vraiment, champ par champ.
		const values = sourceValues(source, formValues(source, undefined));
		assert.deepEqual(
			Object.keys(values),
			source.fields.map((field) => field.key)
		);
		const edit = v.safeParse(SourceEditSchema, { revision: 1, id: source.id, values });
		const tried = v.safeParse(SourceTestSchema, { id: source.id, values });
		assert.ok(edit.success && tried.success, source.id);
		assert.deepEqual(edit.output.values, values);
	}
	for (const key of ['inconnue', 'toString', 'hasOwnProperty', 'url.x', 'URL', '']) {
		const body = { revision: 1, id: 'deluge', values: { [key]: 'x' } };
		assert.equal(v.safeParse(SourceEditSchema, body).success, false, key);
	}
	// Celles-ci, valibot les écarte sans refuser le reste : elles ne ressortent jamais.
	for (const key of ['__proto__', 'constructor', 'prototype']) {
		const { values } = v.parse(SourceEditSchema, {
			revision: 1,
			id: 'deluge',
			values: JSON.parse(`{"${key}":"x"}`)
		});
		assert.deepEqual(Object.keys(values), [], key);
	}
});
