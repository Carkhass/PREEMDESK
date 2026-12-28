import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeTitle } from '#lib/widgets/topology/scene.js';

test('topologie : un titre de zone reste entier, hors de la barre d’outils', () => {
	const size = { w: 430, h: 450 };
	const tools = { x: 100, y: 420 };
	// À sa place quand il y tient ; ramené du bord droit, du bas et du haut sinon.
	assert.deepEqual(placeTitle(20, 200, 130, size), [20, 200]);
	assert.deepEqual(placeTitle(400, 200, 130, size), [294, 200]);
	assert.deepEqual(placeTitle(20, 500, 130, size), [20, 444]);
	assert.deepEqual(placeTitle(20, -5, 130, size), [20, 11]);
	// Sur la barre : à sa gauche s'il y a la place, sinon au-dessus.
	assert.deepEqual(placeTitle(280, 440, 130, size, { x: 330, y: 420 }), [194, 440]);
	assert.deepEqual(placeTitle(280, 440, 130, size, tools), [280, 414]);
	assert.deepEqual(placeTitle(280, 400, 130, size, tools), [280, 400]);
	// Plus large que la scène : il part du bord gauche.
	assert.equal(placeTitle(50, 200, 600, size)[0], 6);
});
