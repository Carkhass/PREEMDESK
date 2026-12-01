import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneLayout } from '#lib/widgets/scene.js';

// Une scène de 1920 × 950 à 14 px : environ 1350 × 800 pixels.
const BOX = { width: 1350, height: 800, rem: 14, gap: 10, bar: 28 };
/** @param {string[]} types */
const cardsOf = (types) => types.map((type, i) => ({ key: `${type}-${i}`, type }));

/** Chaque case de la grille est prise une fois, et une seule. @param {import('#lib/widgets/scene.js').SceneLayout} layout */
function covers(layout) {
	const taken = new Set();
	for (const { x, y, w } of layout.items) {
		for (let i = x; i < x + w; i++) {
			const cell = `${i},${y}`;
			assert.ok(!taken.has(cell), `case ${cell} prise deux fois`);
			taken.add(cell);
		}
	}
	assert.equal(taken.size, layout.columns * layout.rows, 'un trou dans la grille');
}

test('scène : une carte seule prend toute la place', () => {
	const layout = sceneLayout(cardsOf(['weather']), BOX);
	assert.deepEqual(layout, {
		columns: 1,
		rows: 1,
		items: [{ key: 'weather-0', x: 0, y: 0, w: 1 }],
		closed: []
	});
});

test('scène : plusieurs cartes remplissent la grille sans trou, la carte large sur deux colonnes', () => {
	for (const types of [
		['network', 'calendar', 'requests'],
		['network', 'calendar', 'requests', 'plex-now', 'weather'],
		['network', 'services', 'weather', 'plex-now', 'requests', 'calendar'],
		['node', 'storage', 'guests', 'ups', 'speed', 'router', 'downloads']
	]) {
		const layout = sceneLayout(cardsOf(types), BOX);
		assert.deepEqual(layout.closed, [], types.join());
		assert.equal(layout.items.length, types.length);
		covers(layout);
		const services = layout.items.find((item) => item.key.startsWith('services'));
		if (services && layout.columns > 1) assert.ok(services.w >= 2);
	}
});

test('scène : trop de cartes, la plus ancienne non gardée se ferme', () => {
	const many = cardsOf([
		'node',
		'services',
		'flow',
		'topology',
		'downloads',
		'containers',
		'network',
		'speed',
		'router',
		'ups',
		'storage',
		'backups'
	]);
	const layout = sceneLayout(many, BOX, ['node-0']);
	assert.ok(layout.closed.length > 0);
	assert.ok(!layout.closed.includes('node-0'), 'une carte gardée reste');
	assert.equal(layout.closed[0], 'services-1');
	assert.equal(layout.items.length + layout.closed.length, many.length);
	covers(layout);
	// Une scène vide : rien à ranger.
	assert.deepEqual(sceneLayout([], BOX).items, []);
});
