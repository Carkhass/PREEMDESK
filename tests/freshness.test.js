import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canServe, elapsedLabel, isFrozen, staleKeys, updatedAtOf } from '#lib/freshness.js';

test("une donnée n'est figée qu'après plusieurs relevés manqués", () => {
	const now = 1000000;
	// Rythme de 60 s : figé après 3 minutes.
	assert.equal(isFrozen(now - 170000, 60, now), false);
	assert.equal(isFrozen(now - 190000, 60, now), true);
	// Rythme de 5 s : le plancher de 20 s s'applique.
	assert.equal(isFrozen(now - 19000, 5, now), false);
	assert.equal(isFrozen(now - 21000, 5, now), true);
	// Sans date ni rythme (données factices, terminal) : jamais figé.
	assert.equal(isFrozen(undefined, 60, now), false);
	assert.equal(isFrozen(now - 999999, undefined, now), false);
});
test('la durée écoulée se lit en clair', () => {
	assert.equal(elapsedLabel(45000), '45 s');
	assert.equal(elapsedLabel(240000), '4 min');
	assert.equal(elapsedLabel(7200000), '2 h');
	assert.equal(elapsedLabel(259200000), '3 j');
	assert.equal(elapsedLabel(-5), '0 s');
});
test('une valeur encore servie ne déclenche jamais NO SIGNAL, à aucun rythme', () => {
	for (const refresh of [5, 10, 15, 30, 60, 300, 1800]) {
		const now = 1_000_000_000;
		for (let age = 0; age < refresh * 6000; age += 500) {
			if (canServe(age, refresh)) {
				assert.equal(
					isFrozen(now - age, refresh, now),
					false,
					`rythme ${refresh} s, âge ${age} ms`
				);
			}
		}
	}
	assert.equal(canServe(19000, 10), true);
	assert.equal(canServe(20000, 10), false);
});

test('l’instant d’une donnée : son dernier relevé, sinon le rendu de la page, moins son âge', () => {
	const initial = { data: {}, age: 3000 };
	assert.equal(updatedAtOf(undefined, initial, 100000), 97000);
	assert.equal(updatedAtOf({ data: {}, age: 1000, receivedAt: 200000 }, initial, 100000), 199000);
	// Sans donnée ou sans âge (données factices) : rien à juger.
	assert.equal(updatedAtOf(undefined, { age: 5 }, 100000), null);
	assert.equal(updatedAtOf(undefined, { data: {} }, 100000), null);
});

test('les cartes à redemander : jamais reçues alors que le rendu ne les a pas attendues, ou trop vieilles', () => {
	const refreshOf = (/** @type {string} */ key) => (key === 'node' ? 5 : 60);
	const initial = {
		node: { status: 'ok' },
		cameras: { status: 'loading' },
		storage: { status: 'ok' }
	};
	const now = 100000;
	// Rendu il y a 10 s : node (5 s) est en retard, cameras n'est jamais arrivée, storage (60 s) va bien.
	assert.deepEqual(
		staleKeys(['node', 'cameras', 'storage'], {}, initial, refreshOf, now - 10000, now),
		['node', 'cameras']
	);
	// Un relevé récent les remet à jour.
	const fresh = { node: { receivedAt: now - 1000 }, cameras: { receivedAt: now - 1000 } };
	assert.deepEqual(
		staleKeys(['node', 'cameras', 'storage'], fresh, initial, refreshOf, now - 10000, now),
		[]
	);
});
