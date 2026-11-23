import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSeerr, mapRequests, requestState } from '#lib/providers/seerr.js';

test('Seerr : l’état d’une demande, puis l’avancée de son média', () => {
	assert.equal(requestState({ status: 1 }), 'pending');
	assert.equal(requestState({ status: 3 }), 'declined');
	assert.equal(requestState({ status: 4 }), 'failed');
	assert.equal(requestState({ status: 2, media: { status: 3 } }), 'processing');
	assert.equal(requestState({ status: 5, media: { status: 4 } }), 'partial');
	assert.equal(requestState({ status: 5, media: { status: 5 } }), 'available');
	// Une demande en 4K suit le média 4K.
	assert.equal(
		requestState({ status: 2, is4k: true, media: { status: 5, status4k: 3 } }),
		'processing'
	);
	assert.equal(requestState({ status: 2, media: { status: 2 } }), 'approved');
});

test('Seerr : en attente d’abord, puis les plus récentes ; chacune mène à sa fiche', () => {
	const list = {
		results: [
			{
				id: 1,
				type: 'movie',
				status: 5,
				media: { status: 5, tmdbId: 10 },
				createdAt: '2026-11-20T10:00:00Z',
				requestedBy: { displayName: 'ana' }
			},
			{
				id: 2,
				type: 'tv',
				status: 1,
				media: { status: 2, tmdbId: 20 },
				createdAt: '2026-11-01T10:00:00Z',
				requestedBy: { username: 'bob' }
			}
		]
	};
	const items = mapRequests(
		list,
		(request) => (request.id === 1 ? { title: 'Un film', year: '2014' } : undefined),
		'http://seerr.example.com'
	);
	assert.deepEqual(
		items.map((/** @type {any} */ item) => [item.id, item.state, item.title, item.user, item.href]),
		[
			['2', 'pending', 'Série', 'bob', 'http://seerr.example.com/tv/20'],
			['1', 'available', 'Un film', 'ana', 'http://seerr.example.com/movie/10']
		]
	);
	assert.equal(mapRequests(list, () => undefined, null)[0].href, null);
});

test('Seerr : un titre est demandé une fois, une demande en attente ancienne n’est pas perdue', async () => {
	/** @type {string[]} */
	const asked = [];
	const old = {
		id: 7,
		type: 'movie',
		status: 1,
		media: { tmdbId: 70 },
		createdAt: '2025-01-01T00:00:00Z'
	};
	const fresh = {
		id: 8,
		type: 'movie',
		status: 5,
		media: { status: 5, tmdbId: 80 },
		createdAt: '2026-11-20T00:00:00Z'
	};
	const json = async (/** @type {string} */ url) => {
		asked.push(url.replace('http://192.0.2.10:5055', ''));
		if (url.includes('filter=pending')) return { results: [old] };
		if (url.includes('filter=all')) return { results: [fresh, old] };
		if (url.includes('/count')) return { pending: 1, processing: 0, available: 1, total: 2 };
		return { title: `Titre ${url.split('/').at(-1)}`, releaseDate: '2020-05-01' };
	};
	const seerr = createSeerr({ url: 'http://192.0.2.10:5055/', key: 'k' }, json, null);
	const first = await seerr.requests();
	assert.deepEqual(
		first.items.map((/** @type {any} */ item) => [item.id, item.title, item.year]),
		[
			['7', 'Titre 70', '2020'],
			['8', 'Titre 80', '2020']
		]
	);
	assert.equal(first.counts.pending, 1);
	await seerr.requests();
	assert.equal(asked.filter((path) => path.startsWith('/api/v1/movie/')).length, 2);
});
