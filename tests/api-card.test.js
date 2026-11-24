import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as v from 'valibot';
import {
	apiAlert,
	apiCardsOf,
	apiFails,
	apiTree,
	formatApi,
	pickApi,
	valueAt
} from '#lib/providers/api.js';
import { applyEdits } from '#lib/config/write.js';
import { buildAlerts } from '#lib/providers/alerts.js';
import { EditsSchema } from '#lib/config/schema.js';

const ANSWER = {
	data: {
		total: 42,
		size: 3 * 1024 ** 3,
		ok: true,
		items: [
			{ name: 'preemdesk', stars: 210, owner: { login: 'neo' } },
			{ name: 'dotfiles', stars: 64, owner: { login: 'neo' } }
		]
	}
};

test('Carte API : un chemin mène à sa valeur, jamais à une propriété héritée', () => {
	assert.equal(valueAt(ANSWER, 'data.total'), 42);
	assert.equal(valueAt(ANSWER, 'data.items.1.name'), 'dotfiles');
	assert.equal(valueAt(ANSWER, 'data.missing.deep'), undefined);
	assert.equal(valueAt(ANSWER, 'data.__proto__'), undefined);
	assert.equal(valueAt(ANSWER, 'data.constructor'), undefined);
});

test('Carte API : l’arbre de la réponse, un tableau lu par son premier élément', () => {
	const tree = apiTree(ANSWER);
	const paths = tree.map((node) => `${node.path}:${node.type}`);
	assert.ok(paths.includes('data.total:number'));
	assert.ok(paths.includes('data.items:array'));
	assert.ok(paths.includes('data.items.0.owner.login:string'));
	assert.ok(!paths.some((path) => path.startsWith('data.items.1')));
	assert.equal(tree.find((node) => node.path === 'data.items')?.length, 2);
});

test('Carte API : seuls les champs choisis partent, chiffres et listes réunis', () => {
	const picked = pickApi(ANSWER, [
		{ view: 'numbers', fields: [{ path: 'data.total' }, { path: 'data.items' }] },
		{ view: 'list', list: 'data.items', fields: [{ path: 'name' }, { path: 'stars' }] }
	]);
	// Un objet ou un tableau n'est pas une valeur : rien ne part de la réponse entière.
	assert.deepEqual(picked.values, { 'data.total': 42, 'data.items': undefined });
	assert.deepEqual(picked.lists['data.items'], {
		total: 2,
		rows: [
			{ name: 'preemdesk', stars: 210 },
			{ name: 'dotfiles', stars: 64 }
		]
	});
	const widgets = [
		{ type: 'api', options: { fields: [{ path: 'a' }] } },
		{ type: 'api', sources: ['gitea'], options: { fields: [{ path: 'b' }] } },
		{ type: 'node' }
	];
	assert.deepEqual(apiCardsOf(widgets, 'gitea', false), [{ fields: [{ path: 'b' }] }]);
	assert.equal(apiCardsOf(widgets, 'first', true).length, 1);
});

test('Carte API : formats, sans NaN', () => {
	assert.equal(formatApi(3 * 1024 ** 3, 'bytes'), '3 Go');
	assert.equal(formatApi(0.42, 'percent'), '42 %');
	assert.equal(formatApi(87, 'percent'), '87 %');
	assert.equal(formatApi(90061, 'duration'), '1j 01h');
	assert.equal(formatApi(true), 'oui');
	assert.equal(formatApi(null), '—');
	assert.equal(formatApi('abc', 'number'), 'abc');
	assert.match(formatApi(1795400000, 'date'), /^\d{2}\/\d{2}\/\d{4}/);
});

test('Carte API : le choix des champs s’écrit dans le YAML, un champ par ligne ; vide, il s’efface', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: api, x: 0, y: 0, w: 18, h: 8, sources: [gitea], options: { title: Forge } }',
		''
	].join('\n');
	const at = { desk: 'main', layout: /** @type {const} */ ('desktop'), index: 0 };
	const written = applyEdits(text, {
		cardApi: {
			...at,
			view: 'list',
			list: 'data.items',
			fields: [
				{ path: 'name', label: 'Dépôt' },
				{ path: 'stars', format: 'number' }
			]
		}
	});
	assert.match(written, /title: Forge/);
	assert.match(written, /view: list/);
	assert.match(written, /list: data\.items/);
	assert.match(written, /- \{ path: name, label: Dépôt \}/);
	assert.match(written, /- \{ path: stars, format: number \}/);
	const back = applyEdits(written, { cardApi: { ...at, view: 'numbers', fields: [] } });
	assert.doesNotMatch(back, /fields|view|list:/);
	assert.match(back, /title: Forge/);
	// L'API refuse un chemin piégé, un format inconnu, un doublon.
	const check = (/** @type {any} */ fields) =>
		v.safeParse(EditsSchema, { revision: 1, cardApi: { ...at, view: 'numbers', fields } }).success;
	assert.equal(check([{ path: 'data.total', format: 'bytes' }]), true);
	assert.equal(check([{ path: 'a b' }]), false);
	assert.equal(check([{ path: 'a', format: 'html' }]), false);
	assert.equal(check([{ path: 'a' }, { path: 'a' }]), false);
});

test('Carte API : une condition juge un champ ; sans champ ou mal écrite, rien ne se déclenche', () => {
	assert.equal(apiFails(ANSWER, { path: 'data.total', op: '>', value: 40 }), true);
	assert.equal(apiFails(ANSWER, { path: 'data.total', op: '<=', value: 40 }), false);
	assert.equal(apiFails(ANSWER, { path: 'data.ok', op: '!=', value: 'true' }), false);
	assert.equal(apiFails(ANSWER, { path: 'data.ok', op: '=', value: true }), true);
	assert.equal(apiFails(ANSWER, { path: 'data.missing', op: '>', value: 0 }), null);
	assert.equal(apiFails(ANSWER, { path: 'data.ok', op: '>', value: 0 }), null);
	assert.equal(apiFails(ANSWER, { path: 'data.total', op: 'contains', value: 4 }), null);
	assert.equal(apiFails(ANSWER, { path: 'data.items', op: '>', value: 0 }), null);
	assert.equal(apiFails(ANSWER, undefined), null);
});

test('Carte API : une condition remplie donne une alerte sous sa source, et son champ en défaut', () => {
	const card = {
		title: 'Forge',
		fields: [{ path: 'data.size', label: 'Place', format: 'bytes' }],
		alert: { path: 'data.size', op: '>', value: 1024 ** 3 }
	};
	const alert = apiAlert(ANSWER, card, 'gitea');
	assert.equal(alert?.title, 'Forge : Place 3 Go');
	assert.equal(alert?.service, 'gitea');
	assert.equal(alert?.id, 'api:gitea:data.size');
	assert.equal(
		apiAlert(ANSWER, { ...card, alert: { ...card.alert, message: 'Disque plein' } }, 'gitea')
			?.title,
		'Disque plein'
	);
	assert.equal(apiAlert(ANSWER, { ...card, alert: { ...card.alert, op: '<' } }, 'gitea'), null);
	assert.deepEqual(pickApi(ANSWER, [card]).failing, ['data.size']);
});

test('Carte API : la condition s’écrit avec les champs, et part avec eux', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: api, x: 0, y: 0, w: 18, h: 8 }',
		''
	].join('\n');
	const at = { desk: 'main', layout: /** @type {const} */ ('desktop'), index: 0 };
	const written = applyEdits(text, {
		cardApi: {
			...at,
			view: 'numbers',
			fields: [{ path: 'failed' }],
			alert: { path: 'failed', op: '>', value: 0, message: 'Des tâches en échec' }
		}
	});
	assert.match(
		written,
		/alert: \{ path: failed, op: ">", value: 0, message: Des tâches en échec \}/
	);
	// Le titre d'un modèle se pose sur une carte sans titre, jamais par-dessus le sien.
	const titled = applyEdits(text, {
		cardApi: { ...at, view: 'numbers', title: 'Forge', fields: [{ path: 'a' }] }
	});
	assert.match(titled, /title: Forge/);
	const kept = applyEdits(titled, {
		cardApi: { ...at, view: 'numbers', title: 'Autre', fields: [{ path: 'a' }] }
	});
	assert.match(kept, /title: Forge/);
	assert.doesNotMatch(kept, /Autre/);
	const back = applyEdits(written, {
		cardApi: { ...at, view: 'numbers', fields: [{ path: 'failed' }] }
	});
	assert.doesNotMatch(back, /alert/);
	const check = (/** @type {any} */ alert) =>
		v.safeParse(EditsSchema, {
			revision: 1,
			cardApi: { ...at, view: 'numbers', fields: [], alert }
		}).success;
	assert.equal(check({ path: 'a.b', op: '>=', value: 3 }), true);
	assert.equal(check({ path: 'a', op: '=', value: 'ok' }), true);
	assert.equal(check({ path: 'a', op: '~', value: 1 }), false);
	assert.equal(check({ path: 'a b', op: '>', value: 1 }), false);
	assert.equal(check({ path: 'a', op: '>', value: '' }), false);
});

test('Carte API : son alerte rejoint les autres, avec le lien de sa tuile', () => {
	const alert = {
		id: 'api:gitea:failed',
		title: 'Forge : failed 2',
		service: 'gitea',
		severity: 'critical'
	};
	const alerts = buildAlerts({
		services: [{ name: 'Gitea', state: 'up', href: 'https://git.example.org' }],
		api: [alert]
	});
	const found = alerts.find((one) => one.id === 'api:gitea:failed');
	assert.equal(found?.severity, 'critical');
	assert.equal(found?.href, 'https://git.example.org');
});

test('Carte API : chaque modèle s’écrit tel quel, et place son chemin au bout de l’adresse', async () => {
	const { API_TEMPLATES, templateUrl } = await import('#lib/providers/api-templates.js');
	const at = { desk: 'main', layout: /** @type {const} */ ('desktop'), index: 0 };
	for (const template of API_TEMPLATES) {
		const parsed = v.safeParse(EditsSchema, { revision: 1, cardApi: { ...at, ...template.card } });
		assert.ok(parsed.success, `${template.id} : ${parsed.issues?.[0]?.message}`);
		assert.ok(template.path.startsWith('/'));
	}
	const gitea = API_TEMPLATES[0];
	assert.equal(
		templateUrl('https://git.example.org/', gitea),
		`https://git.example.org${gitea.path}`
	);
	// Un service sous un chemin le garde ; le chemin d'un modèle déjà là n'est pas doublé.
	assert.equal(
		templateUrl('https://example.org/forge', gitea),
		`https://example.org/forge${gitea.path}`
	);
	assert.equal(
		templateUrl(`https://git.example.org${gitea.path}`, gitea),
		`https://git.example.org${gitea.path}`
	);
	assert.equal(templateUrl('pas une adresse', gitea), null);
});

test('Carte Page : son adresse et son titre s’écrivent, et s’effacent', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 60, rows: 40 }',
		'    widgets:',
		'      - { type: frame, x: 0, y: 0, w: 24, h: 14 }',
		''
	].join('\n');
	const at = { desk: 'main', layout: /** @type {const} */ ('desktop'), index: 0 };
	const url = 'https://grafana.example.org/d-solo/abc?panelId=2';
	const written = applyEdits(text, { cardFrame: { ...at, url, title: 'Grafana' } });
	assert.match(
		written,
		/options: \{ url: "?https:\/\/grafana\.example\.org\/d-solo\/abc\?panelId=2"?, title: Grafana \}/
	);
	const back = applyEdits(written, { cardFrame: { ...at, url: null, title: null } });
	assert.doesNotMatch(back, /options/);
	const check = (/** @type {any} */ url) =>
		v.safeParse(EditsSchema, { revision: 1, cardFrame: { ...at, url, title: null } }).success;
	assert.equal(check(url), true);
	assert.equal(check('javascript:alert(1)'), false);
	assert.equal(check('ftp://example.org'), false);
});
