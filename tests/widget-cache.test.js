import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { emptyEntry, readEntry, within } from '#lib/providers/widget-cache.js';
import { request } from '#lib/providers/http.server.js';
import { jsonClient, unreachable } from '#lib/providers/json.js';

const options = { ttl: 5000, refreshSeconds: 10, label: 'plex-now' };

test('cache : un relevé raté sur une vieille valeur ne laisse pas le suivant sans rien à attendre', async (t) => {
	t.mock.method(console, 'error', () => {});
	const entry = emptyEntry();
	// Relevée il y a une minute, quand personne ne regardait : trop vieille pour être servie seule.
	entry.settled = { data: 'vieux', status: 'ok', source: 'live', fetchedAt: Date.now() - 60_000 };
	entry.at = Date.now() - 60_000;
	let calls = 0;
	const failing = {
		...options,
		load: async () => {
			calls += 1;
			throw new Error('délai dépassé (réponse)');
		}
	};
	// Le premier échec garde la valeur, sans relevé en cours ; avant, le suivant plantait (fetchedAt de null).
	await readEntry(entry, failing);
	const second = await readEntry(entry, failing);
	assert.equal(calls, 2, 'le second relève aussitôt, sans attendre l’échéance');
	assert.equal(second.data, 'vieux');
	const third = await readEntry(entry, failing);
	assert.equal(third.status, 'down', 'trois échecs de suite : hors ligne');

	// « Hors ligne » vient d'être relevé : il est servi jusqu'à l'échéance, où le service revient.
	assert.equal((await readEntry(entry, failing)).status, 'down');
	assert.equal(calls, 3);
	entry.at -= options.ttl;
	const healthy = { ...options, load: async () => 'neuf' };
	// La valeur encore valable part tout de suite ; le relevé se fait en fond.
	assert.equal((await readEntry(entry, healthy)).status, 'down');
	await entry.loading;
	const back = await readEntry(entry, healthy);
	assert.deepEqual([back.data, back.status], ['neuf', 'ok']);
	// Une valeur récente part tout de suite, sans relevé avant l'échéance.
	const fresh = await readEntry(entry, failing);
	assert.equal(fresh.data, 'neuf');
	assert.equal(calls, 3);
});

test('premier rendu : une carte lente part en loading, une rapide part telle quelle', async () => {
	const loading = { status: 'loading' };
	assert.equal(await within(Promise.resolve('prêt'), 50, loading), 'prêt');
	const slow = new Promise((resolve) => setTimeout(() => resolve('tard'), 200));
	assert.equal(await within(slow, 20, loading), loading);
	assert.equal(await slow, 'tard', 'le relevé continue');
});

test('délai : il porte un code et dit où il est tombé', async (t) => {
	const server = createServer(() => {}); // accepte, ne répond jamais
	await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
	t.after(() => server.close());
	const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
	const url = `http://127.0.0.1:${port}/api`;

	await assert.rejects(request(url, { timeoutMs: 100 }), {
		code: 'ETIMEDOUT',
		message: 'délai dépassé (réponse)'
	});
	await assert.rejects(jsonClient(request)(url, { label: 'Frigate', timeoutMs: 100 }), {
		message: 'Frigate : délai dépassé (réponse)'
	});
	assert.equal(unreachable('Frigate', { code: 'ENOTFOUND' }), 'Frigate injoignable (ENOTFOUND)');
	assert.equal(unreachable('Frigate', {}), 'Frigate injoignable (réseau)');
});
