import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	cellAt,
	dropMessage,
	edgeMoves,
	followPointer,
	limitReason,
	resizeMessage
} from '#lib/widgets/plateau-gestures.js';

const grid = { cols: 40, rows: 20 };
const card = { x: 0, y: 2, w: 10, h: 6, minW: 8, minH: 4 };

test('gestes : le pointeur en cases, et les bords tirés dans le sens où la carte grandit', () => {
	const frame = { rect: { left: 100, top: 50, width: 800, height: 400 }, grid };
	assert.deepEqual(cellAt({ clientX: 500, clientY: 250 }, frame), { x: 20, y: 10 });
	// Vers la gauche et le haut : les bords gauche et haut grandissent, le droit rétrécit.
	const start = { x: 10, y: 8 };
	const now = { x: 8.4, y: 6.6 };
	assert.deepEqual(edgeMoves(card, ['left', 'top'], start, now), [
		{ edge: 'left', delta: 2 },
		{ edge: 'top', delta: 1 }
	]);
	assert.deepEqual(edgeMoves(card, ['right'], start, now), [{ edge: 'right', delta: -2 }]);
});

test('gestes : ce que dit la barre, taille, limite et placement', () => {
	assert.equal(limitReason(card, 'left', grid, false), 'bord du plateau atteint.');
	assert.match(limitReason(card, 'right', grid, false), /voisines/);
	assert.equal(limitReason(card, 'right', grid, true), 'déjà à sa taille minimale (8 × 4).');
	assert.equal(resizeMessage('Météo', { cards: [card] }, 0, grid), 'Météo : 10 × 6 cases');
	assert.equal(
		resizeMessage('Météo', { cards: [card], limited: { edge: 'top', delta: -1 } }, 0, grid),
		'Météo : déjà à sa taille minimale (8 × 4).'
	);
	const names = ['Météo', 'Onduleur', 'BOX'];
	const nameOf = (/** @type {number} */ i) => names[i];
	assert.equal(
		dropMessage('Météo', { kind: 'swap', with: 1 }, 0, 0, nameOf),
		'Météo et Onduleur échangent leur place.'
	);
	assert.equal(
		dropMessage('Météo', { kind: 'make-room', moved: [1, 2] }, 0, 0, nameOf),
		'Météo prend la place ; Onduleur, BOX se décalent.'
	);
	assert.equal(dropMessage('Météo', { kind: 'free' }, 3, 4, nameOf), 'Météo : colonne 4, rangée 5');
});

test('gestes : chaque fin possible termine le geste, une seule fois', (ctx) => {
	const page = new EventTarget();
	Object.assign(globalThis, {
		addEventListener: page.addEventListener.bind(page),
		removeEventListener: page.removeEventListener.bind(page)
	});
	ctx.after(() => {
		Reflect.deleteProperty(globalThis, 'addEventListener');
		Reflect.deleteProperty(globalThis, 'removeEventListener');
	});
	/** @param {string} type @param {Record<string, unknown>} [more] */
	const send = (type, more = {}) => page.dispatchEvent(Object.assign(new Event(type), more));
	for (const [type, more, kept] of /** @type {[string, any, boolean][]} */ ([
		['pointerup', {}, true],
		// Le bouton relâché hors de la fenêtre : le premier mouvement au retour n'a plus de bouton.
		['pointermove', { buttons: 0 }, true],
		['pointercancel', {}, false],
		['lostpointercapture', {}, false],
		['blur', {}, false],
		['keydown', { key: 'Escape' }, false]
	])) {
		let moves = 0;
		/** @type {boolean[]} */
		const ends = [];
		const stop = followPointer({
			move: () => (moves += 1),
			end: (value) => ends.push(value),
			escape: true
		});
		send('pointermove', { buttons: 1 });
		send(type, more);
		send('pointermove', { buttons: 1 });
		send('pointerup');
		stop(false);
		assert.deepEqual(ends, [kept], type);
		assert.equal(moves, 1, type);
	}
});
