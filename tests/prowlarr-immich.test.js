import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexersAlert, mapIndexers } from '#lib/providers/prowlarr.js';
import { mapCounters } from '#lib/providers/media.js';

const NOW = Date.UTC(2026, 10, 24, 12);

test('Indexeurs : en échec d’abord, puis ceux qui servent le plus, les désactivés en dernier', () => {
	const card = mapIndexers(
		[
			{ id: 1, name: 'Nyaa', enable: true, protocol: 'torrent' },
			{ id: 2, name: 'YggTorrent', enable: true, protocol: 'torrent' },
			{ id: 3, name: 'EZTV', enable: false, protocol: 'torrent' },
			{ id: 4, name: 'TorrentLeech', enable: true, protocol: 'torrent' },
			{ id: 5, name: 'NZBgeek', enable: true, protocol: 'usenet' }
		],
		[
			{ indexerId: 4, disabledTill: new Date(NOW + 3600000).toISOString() },
			// Une mise de côté passée ne compte plus.
			{ indexerId: 5, disabledTill: new Date(NOW - 60000).toISOString() }
		],
		{
			indexers: [
				{ indexerId: 1, numberOfQueries: 10, numberOfGrabs: 2, averageResponseTime: 300 },
				{ indexerId: 2, numberOfQueries: 50, numberOfGrabs: 9, averageResponseTime: 600 }
			]
		},
		NOW
	);
	assert.deepEqual(
		card.rows.map((row) => [row.name, row.state]),
		[
			['TorrentLeech', 'failing'],
			['YggTorrent', 'ok'],
			['Nyaa', 'ok'],
			['NZBgeek', 'ok'],
			['EZTV', 'off']
		]
	);
	assert.deepEqual([card.total, card.enabled, card.failing], [5, 4, 1]);
	assert.equal(card.rows[3].grabs, null);
	// Un échec passager ne lève rien ; un indexeur désactivé entre-temps non plus.
	assert.equal(indexersAlert({ ...card, source: 'prowlarr' }), null);
	for (const row of card.rows) row.lasting = ['TorrentLeech', 'EZTV'].includes(row.name);
	const alert = indexersAlert({ ...card, source: 'prowlarr' });
	assert.equal(alert?.title, '1 indexeur en échec');
	assert.equal(alert?.service, 'prowlarr');
	assert.equal(indexersAlert(mapIndexers([], [], null, NOW)), null);
});

test('Immich dans les compteurs : photos, vidéos et place ; une source muette ne donne pas NaN', () => {
	const { items, metrics } = mapCounters({
		photos: { photos: 48213, videos: 2391, usage: 612 * 1024 ** 3 }
	});
	assert.equal(items[0].label, 'photos');
	assert.match(items[0].sub, /^immich · 2\s391 vidéos · 612 Go$/);
	assert.equal(metrics['immich.usage'], '612 Go');
	const empty = mapCounters({ photos: undefined });
	assert.equal(empty.items[0].value, '—');
	assert.doesNotMatch(empty.items[0].sub, /NaN/);
	assert.equal(empty.metrics['immich.photos'], null);
});
