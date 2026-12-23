import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { emptyEntry, readEntry, within } from '#lib/providers/widget-cache.js';
import { sourcesCacheKey } from '#lib/providers/index.server.js';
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

test('réponses : gzip demandé et décompressé, une réponse trop lourde refusée', async (t) => {
	const { gzipSync } = await import('node:zlib');
	const small = gzipSync(JSON.stringify({ ok: true }));
	// 40 Mo de zéros tiennent en quelques dizaines de Ko compressés.
	const bomb = gzipSync(Buffer.alloc(40 * 1024 * 1024));
	const server = createServer((req, res) => {
		if (req.headers['accept-encoding'] !== 'gzip') return res.end('brut');
		res.setHeader('Content-Encoding', 'gzip');
		res.end(req.url === '/bombe' ? bomb : small);
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
	t.after(() => server.close());
	const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());

	const { body } = await request(`http://127.0.0.1:${port}/`);
	assert.deepEqual(JSON.parse(body), { ok: true });
	await assert.rejects(request(`http://127.0.0.1:${port}/bombe`), { code: 'ETOOBIG' });
	assert.equal(
		unreachable('Caddy', { code: 'ETOOBIG', message: 'réponse trop lourde' }),
		'Caddy : réponse trop lourde'
	);
});

test('réponses : une échéance totale, même quand le service lâche un octet de temps en temps', async (t) => {
	const server = createServer((req, res) => {
		res.writeHead(200);
		const drip = setInterval(() => res.write('.'), 20);
		res.on('close', () => clearInterval(drip));
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
	t.after(() => server.close());
	const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
	const started = Date.now();
	await assert.rejects(request(`http://127.0.0.1:${port}/`, { timeoutMs: 50 }), {
		code: 'ETIMEDOUT',
		message: 'délai total dépassé'
	});
	assert.ok(Date.now() - started < 1000);
});

test('cache serveur : les options d’affichage des cartes ne vident pas le cache des sources', () => {
	const base = {
		providers: { proxmox: { url: 'https://pve.local' } },
		services: [{ name: 'Media', items: [{ name: 'Plex', url: 'http://plex.local' }] }],
		appearance: { theme: 'signature' },
		layouts: {
			desktop: {
				columns: ['1fr'],
				widgets: [
					{ type: 'services', col: 1, options: { size: 'sm', sort: 'status', groupBy: true } },
					{ type: 'storage', col: 1, options: { view: 'bars' } },
					{ type: 'node', col: 1, options: { cpu: 'ring', ram: 'ring' } },
					{ type: 'home', col: 1, options: { entities: ['sensor.temp'] } }
				]
			},
			desks: [
				{
					id: 'vue',
					name: 'VUE',
					labels: { bio: true },
					widgets: [{ type: 'services', options: { size: 'sm' } }]
				}
			]
		}
	};
	const displayChanged = structuredClone(base);
	displayChanged.layouts.desktop.widgets[0].options = { size: 'lg', sort: 'name', groupBy: false };
	displayChanged.layouts.desktop.widgets[1].options = { view: 'ring' };
	displayChanged.layouts.desktop.widgets[2].options = { cpu: 'beat', ram: 'level' };
	displayChanged.layouts.desks[0].name = 'PULSE';
	displayChanged.layouts.desks[0].widgets[0].options = { size: 'lg' };
	assert.equal(
		sourcesCacheKey(base),
		sourcesCacheKey(displayChanged),
		'taille/tri Services, vue Stockage/Hyperviseur et noms de desks conservent le cache'
	);

	const dataChanged = structuredClone(base);
	dataChanged.layouts.desktop.widgets[3].options = { entities: ['sensor.temp', 'sensor.power'] };
	assert.notEqual(
		sourcesCacheKey(base),
		sourcesCacheKey(dataChanged),
		'une nouvelle entité Home Assistant invalide le cache'
	);
});
