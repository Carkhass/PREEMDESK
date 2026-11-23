import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlex, mapPlexHistory, mapPlexSessions } from '#lib/providers/plex.js';

/** Deux flux tels que `/status/sessions` les décrit en JSON : un épisode transcodé à distance, un film en pause. */
const SESSIONS = {
	MediaContainer: {
		size: 2,
		Metadata: [
			{
				type: 'episode',
				sessionKey: '12',
				grandparentTitle: 'Série',
				parentIndex: 1,
				index: 3,
				title: 'Épisode',
				grandparentThumb: '/library/metadata/1/thumb/1',
				viewOffset: 600000,
				duration: 2400000,
				User: { title: 'ana' },
				Player: { title: 'Salon', state: 'playing' },
				Session: { id: 'abc', bandwidth: 8000, location: 'wan' },
				TranscodeSession: { videoDecision: 'transcode' }
			},
			{
				type: 'movie',
				sessionKey: '13',
				title: 'Film',
				viewOffset: 0,
				duration: 0,
				User: { title: 'bob' },
				Player: { product: 'Plex Web', state: 'paused' },
				Session: { id: 'def', bandwidth: 4000, location: 'lan' }
			}
		]
	}
};

test('Plex direct : les flux en cours dans la forme de la carte de lecture', () => {
	const { streams, bandwidth } = mapPlexSessions(SESSIONS, 'plex');
	assert.deepEqual(
		streams.map((stream) => [
			stream.id,
			stream.user,
			stream.state,
			stream.progress,
			stream.decision,
			stream.player,
			stream.poster
		]),
		[
			['plex:plex:12', 'ana', 'playing', 25, 'transcode', 'Salon', true],
			['plex:plex:13', 'bob', 'paused', 0, 'direct', 'Plex Web', false]
		]
	);
	assert.equal(streams[0].title.includes('Série'), true);
	// 8 000 kbit/s à distance ; le film en pause ne débite rien.
	assert.deepEqual(bandwidth, { lan: 0, wan: 1_000_000 });
	assert.deepEqual(mapPlexSessions({ MediaContainer: { size: 0 } }, 'plex'), {
		streams: [],
		bandwidth: { lan: 0, wan: 0 }
	});
});

test('Plex direct : derniers vus, nom du compte, jeton en en-tête et jamais dans l’adresse', async () => {
	assert.deepEqual(
		mapPlexHistory(
			{
				MediaContainer: {
					Metadata: [{ type: 'movie', title: 'Film', accountID: 1, viewedAt: 1795400000 }]
				}
			},
			{ 1: 'ana' }
		),
		[{ title: 'Film', user: 'ana', at: 1795400000, source: 'plex' }]
	);
	/** @type {string[]} */
	const asked = [];
	const json = async (/** @type {string} */ url, /** @type {any} */ options) => {
		asked.push(url);
		assert.equal(options.headers['X-Plex-Token'], 'secret');
		if (url.includes('/accounts')) return { MediaContainer: { Account: [{ id: 1, name: 'ana' }] } };
		return {
			MediaContainer: { Metadata: [{ type: 'movie', title: 'Film', accountID: 1, viewedAt: 5 }] }
		};
	};
	const plex = createPlex(
		'plex',
		{ url: 'http://192.0.2.7:32400/', key: 'secret' },
		json,
		/** @type {any} */ (null)
	);
	const [seen] = await plex.history(5);
	assert.equal(seen.user, 'ana');
	assert.ok(
		asked.every((url) => !url.includes('secret') && url.startsWith('http://192.0.2.7:32400/'))
	);
});
