import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	createDownloader,
	downloadsOf,
	mapDeluge,
	mapNzbget,
	mapSabnzbd,
	mapTransmission
} from '#lib/providers/downloaders.js';
import { stuckTorrentsAlert } from '#lib/providers/alerts.js';

const NOW = 1_795_400_000;
const DAY = 86400;

test('Transmission : en cours, bloqué depuis longtemps, en erreur, terminé', () => {
	const items = mapTransmission(
		[
			{
				hashString: 'a',
				name: 'Actif',
				status: 4,
				percentDone: 0.5,
				rateDownload: 1000,
				eta: 60,
				activityDate: NOW,
				addedDate: NOW - 100,
				totalSize: 10
			},
			{
				hashString: 'b',
				name: 'Bloqué',
				status: 4,
				percentDone: 0.2,
				rateDownload: 0,
				eta: -1,
				activityDate: NOW - 10 * DAY,
				addedDate: NOW - 20 * DAY
			},
			{
				hashString: 'c',
				name: 'Cassé',
				status: 0,
				error: 3,
				percentDone: 0.1,
				activityDate: NOW - DAY
			},
			{
				hashString: 'd',
				name: 'Fini',
				status: 6,
				percentDone: 1,
				doneDate: NOW - 3600,
				totalSize: 99,
				labels: ['films']
			}
		],
		NOW
	);
	assert.deepEqual(
		items.map((item) => [item.hash, item.state]),
		[
			['a', 'downloading'],
			['b', 'stalledDL'],
			['c', 'error'],
			['d', 'uploading']
		]
	);
	assert.equal(items[1].eta, null);
	const { card, summary } = downloadsOf({ items, down: 1000, up: 5 }, 7, {}, 'transmission');
	assert.deepEqual(
		card.active.map((item) => item.name),
		['Actif']
	);
	assert.deepEqual(
		card.stalled.map((item) => [item.name, item.broken]),
		[
			['Bloqué', false],
			['Cassé', true]
		]
	);
	assert.deepEqual(
		card.done.map((item) => [item.name, item.size]),
		[['Fini', 99]]
	);
	assert.deepEqual(card.categories, ['films']);
	// Bloqué depuis 10 jours, au-delà de 7 : l'alerte vise Transmission.
	assert.deepEqual(summary.stuck, ['Bloqué']);
	assert.equal(stuckTorrentsAlert(summary)?.service, 'transmission');
});

test('Deluge : depuis quand rien n’est arrivé, et le terminé avec son étiquette', () => {
	const items = mapDeluge(
		{
			h1: {
				name: 'Vif',
				state: 'Downloading',
				progress: 40,
				download_payload_rate: 0,
				time_since_download: 5,
				time_added: NOW - 50
			},
			h2: {
				name: 'Figé',
				state: 'Downloading',
				progress: 10,
				download_payload_rate: 0,
				time_since_download: 3 * DAY,
				time_added: NOW - 9 * DAY
			},
			h3: {
				name: 'Fait',
				state: 'Seeding',
				progress: 100,
				completed_time: NOW - 60,
				total_size: 7,
				label: 'séries'
			}
		},
		NOW
	);
	assert.deepEqual(
		items.map((item) => [item.name, item.state, item.progress]),
		[
			['Vif', 'downloading', 0.4],
			['Figé', 'stalledDL', 0.1],
			['Fait', 'uploading', 1]
		]
	);
	assert.equal(items[1].last_activity, NOW - 3 * DAY);
	assert.equal(items[2].category, 'séries');
});

test('SABnzbd : le premier en cours porte le débit, un échec se range avec les bloqués', () => {
	const { items, down } = mapSabnzbd(
		{
			kbpersec: '2048.00',
			slots: [
				{
					nzo_id: 'n1',
					filename: 'Premier',
					status: 'Downloading',
					percentage: '25',
					mb: '1000',
					mbleft: '750',
					timeleft: '0:05:00',
					cat: 'tv'
				},
				{
					nzo_id: 'n2',
					filename: 'Suivant',
					status: 'Queued',
					percentage: '0',
					mb: '500',
					mbleft: '500',
					cat: '*'
				}
			]
		},
		{
			slots: [
				{
					nzo_id: 'h1',
					name: 'Réussi',
					status: 'Completed',
					completed: NOW - 100,
					bytes: 123,
					category: 'movies'
				},
				{
					nzo_id: 'h2',
					name: 'Raté',
					status: 'Failed',
					completed: NOW - 200,
					bytes: 0,
					category: 'movies'
				}
			]
		},
		NOW
	);
	assert.equal(down, 2048 * 1024);
	const { card } = downloadsOf({ items, down, up: 0 }, 7, {}, 'sabnzbd');
	assert.deepEqual(
		card.active.map((item) => [item.name, item.speed, item.eta, item.progress]),
		[['Premier', 2048 * 1024, 300, 0.25]]
	);
	assert.deepEqual(
		card.stalled.map((item) => [item.name, item.broken]),
		[['Raté', true]]
	);
	assert.deepEqual(
		card.done.map((item) => item.name),
		['Réussi']
	);
	assert.deepEqual(card.categories, ['movies', 'tv']);
	// « * », la catégorie par défaut de SABnzbd, n'en est pas une.
	assert.equal(items[1].category, '');
});

test('NZBGet : progression par la taille restante, durée par le débit, échecs et réussites', () => {
	const { items } = mapNzbget(
		[
			{
				NZBID: 1,
				NZBName: 'Lot',
				Status: 'DOWNLOADING',
				FileSizeMB: 100,
				RemainingSizeMB: 40,
				Category: 'tv'
			}
		],
		[
			{
				NZBID: 2,
				Name: 'Bon',
				Status: 'SUCCESS/UNPACK',
				HistoryTime: NOW - 10,
				FileSizeMB: 1,
				Kind: 'NZB'
			},
			{ NZBID: 3, Name: 'Mauvais', Status: 'FAILURE/PAR', HistoryTime: NOW - 20, Kind: 'NZB' },
			{ NZBID: 4, Name: 'Flux RSS', Status: 'SUCCESS/ALL', HistoryTime: NOW, Kind: 'URL' }
		],
		{ DownloadRate: 1024 * 1024 },
		NOW
	);
	assert.deepEqual(
		items.map((item) => [item.name, item.state]),
		[
			['Lot', 'downloading'],
			['Bon', 'uploading'],
			['Mauvais', 'error']
		]
	);
	assert.equal(items[0].progress, 0.6);
	assert.equal(items[0].eta, 40);
});

test('Transmission : l’identifiant de session demandé par un 409 est renvoyé ; Deluge se relie à son démon', async () => {
	/** @type {string[]} */
	const calls = [];
	/** @type {any} */
	const transmission = async (/** @type {string} */ url, /** @type {any} */ options) => {
		const body = JSON.parse(options.body);
		calls.push(`${body.method} ${options.headers['X-Transmission-Session-Id'] || '-'}`);
		if (options.headers['X-Transmission-Session-Id'] !== 'jeton')
			return { status: 409, headers: { 'x-transmission-session-id': 'jeton' } };
		if (body.method === 'session-stats')
			return {
				status: 200,
				body: JSON.stringify({ arguments: { downloadSpeed: 10, uploadSpeed: 2 } })
			};
		return { status: 200, body: JSON.stringify({ arguments: { torrents: [] } }) };
	};
	const read = await createDownloader(
		'transmission',
		{ url: 'http://192.0.2.10:9091' },
		transmission
	).read(7);
	assert.equal(read.card.down, 10);
	assert.deepEqual(calls, ['torrent-get -', 'torrent-get jeton', 'session-stats jeton']);

	/** @type {string[]} */
	const asked = [];
	let connected = false;
	/** @type {any} */
	const deluge = async (/** @type {string} */ url, /** @type {any} */ options) => {
		const { method, params } = JSON.parse(options.body);
		asked.push(method);
		/** @param {unknown} result @param {Record<string, any>} [headers] */
		const answer = (result, headers = {}) => ({
			status: 200,
			headers,
			body: JSON.stringify({ result, error: null })
		});
		if (method === 'auth.login')
			return answer(params[0] === 'secret', { 'set-cookie': ['_session_id=abc; Path=/'] });
		assert.equal(options.headers.Cookie, '_session_id=abc');
		if (method === 'web.connected') return answer(connected);
		if (method === 'web.get_hosts') return answer([['hote1', '127.0.0.1', 58846, 'Online']]);
		if (method === 'web.connect') return answer((connected = true));
		return answer({ torrents: {}, stats: { download_rate: 7, upload_rate: 1 } });
	};
	const delugeRead = await createDownloader(
		'deluge',
		{ url: 'http://192.0.2.10:8112', key: 'secret' },
		deluge
	).read(7);
	assert.equal(delugeRead.card.up, 1);
	assert.deepEqual(asked, [
		'auth.login',
		'web.connected',
		'web.get_hosts',
		'web.connect',
		'web.update_ui'
	]);
	await assert.rejects(
		createDownloader('deluge', { url: 'http://192.0.2.11:8112', key: 'faux' }, deluge).read(7),
		/mot de passe refusé/
	);
});
