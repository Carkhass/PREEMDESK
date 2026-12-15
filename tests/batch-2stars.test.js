import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';
import { apcupsdVars, decodeNis } from '#lib/providers/apcupsd.js';
import { readApcupsd } from '#lib/providers/apcupsd.server.js';
import { mapUps } from '#lib/providers/nut.js';
import { mapCounters } from '#lib/providers/media.js';
import { CARD_FIELDS, hiddenOf } from '#lib/widgets/fields.js';
import { mapFreshRss, mapMiniflux } from '#lib/providers/reader.js';

/** Une réponse NIS : chaque ligne précédée de sa longueur, puis une longueur nulle. */
const nis = (/** @type {string[]} */ lines) =>
	Buffer.concat([
		...lines.map((line) => {
			const text = Buffer.from(line);
			const size = Buffer.alloc(2);
			size.writeUInt16BE(text.length);
			return Buffer.concat([size, text]);
		}),
		Buffer.from([0, 0])
	]);

const STATUS = [
	'UPSNAME  : salon',
	'MODEL    : Back-UPS XS 700U',
	'STATUS   : ONBATT LOWBATT',
	'LINEV    : 0.0 Volts',
	'LOADPCT  : 18.0 Percent',
	'BCHARGE  : 9.0 Percent',
	'TIMELEFT : 2.5 Minutes',
	'NOMPOWER : 390 Watts'
];

test('apcupsd : les lignes de status deviennent un onduleur de NUT, batterie faible comprise', () => {
	const half = nis(STATUS).subarray(0, 20);
	assert.equal(decodeNis(half).done, false);
	const { lines, done } = decodeNis(nis(STATUS));
	assert.equal(done, true);
	const { name, vars } = apcupsdVars(lines);
	assert.equal(name, 'salon');
	assert.equal(vars['ups.status'], 'OB LB');
	assert.equal(vars['battery.runtime'], '150');
	const ups = mapUps(name, vars);
	assert.equal(ups.state, 'low');
	assert.equal(ups.charge, 9);
	assert.equal(ups.runtime, 150);
});

test('apcupsd : lu par le réseau, une seule commande, status', async () => {
	/** @type {string[]} */
	const asked = [];
	const server = net.createServer((socket) => {
		socket.once('data', (data) => {
			asked.push(data.subarray(2).toString());
			socket.end(nis(STATUS));
		});
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
	const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
	try {
		const [ups] = await readApcupsd(`127.0.0.1:${port}`);
		assert.equal(ups.name, 'salon');
		assert.deepEqual(asked, ['status']);
	} finally {
		server.close();
	}
});

test('Nextcloud et Paperless dans les compteurs, sans NaN quand ils se taisent', () => {
	const { items, metrics } = mapCounters({
		cloud: {
			ocs: {
				data: {
					nextcloud: {
						storage: { num_files: 120450, num_users: 4 },
						system: { freespace: 2 * 1024 ** 4 }
					},
					activeUsers: { last24hours: 3 }
				}
			}
		},
		papers: { documents_total: 812, documents_inbox: 6 }
	});
	assert.deepEqual(
		items.map((item) => item.label),
		['fichiers', 'documents']
	);
	assert.match(items[0].sub, /^nextcloud · 3 actifs · 2 To libres$/);
	assert.equal(items[1].sub, 'paperless · 6 à trier');
	assert.equal(metrics['paperless.inbox'], '6 à trier');
	// Chaque case porte la clé que sa roue crantée masque, connue du serveur.
	assert.deepEqual(
		items.map((item) => item.key),
		['files', 'documents']
	);
	assert.ok(items.every((item) => CARD_FIELDS.counters.some(([key]) => key === item.key)));
	assert.deepEqual(
		[...hiddenOf('counters', ['documents', 'inconnu', 'details'])],
		['documents', 'details']
	);
	const silent = mapCounters({ cloud: undefined, papers: undefined });
	assert.ok(silent.items.every((item) => !/NaN|undefined/.test(item.value + item.sub)));
});

test('Lecteurs de flux : non-lus mêlés flux par flux, et leur total', () => {
	const miniflux = mapMiniflux({
		total: 57,
		entries: [
			{
				title: 'A1',
				url: 'https://a.example.org/1',
				feed: { title: 'A' },
				published_at: '2026-11-24T10:00:00Z'
			},
			{
				title: 'A2',
				url: 'https://a.example.org/2',
				feed: { title: 'A' },
				published_at: '2026-11-24T09:00:00Z'
			},
			{
				title: 'B1',
				url: 'https://b.example.org/1',
				feed: { title: 'B' },
				published_at: '2026-11-24T08:00:00Z'
			}
		]
	});
	assert.equal(miniflux.unread, 57);
	assert.deepEqual(
		miniflux.items.map((item) => `${item.source}:${item.title}`),
		['A:A1', 'B:B1', 'A:A2']
	);
	const fresh = mapFreshRss(
		{
			items: [
				{
					title: 'Une nouvelle',
					origin: { title: 'Journal' },
					canonical: [{ href: 'https://journal.example.org/n' }],
					published: 1795000000
				}
			]
		},
		{ unreadcounts: [{ id: 'user/-/state/com.google/reading-list', count: 12 }] }
	);
	assert.equal(fresh.unread, 12);
	assert.deepEqual(fresh.items[0], {
		title: 'Une nouvelle',
		href: 'https://journal.example.org/n',
		at: 1795000000000,
		source: 'Journal'
	});
});
