import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as v from 'valibot';
import { apiCardsOf, apiTree, formatApi, pickApi, valueAt } from '#lib/providers/api.js';
import { applyEdits } from '#lib/config/write.js';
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
