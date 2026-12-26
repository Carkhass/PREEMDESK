/**
 * Les autres clients de téléchargement, traduits dans la forme des torrents de qBittorrent : la carte
 * Téléchargements, son réglage des terminés et l'alerte des téléchargements bloqués restent les mêmes
 * (`mapDownloads`, `mapTorrents`). Torrents : Transmission, Deluge ; Usenet : SABnzbd, NZBGet, qui
 * téléchargent un fichier à la fois (leur débit est celui du premier en cours) et n'ont pas de blocage,
 * mais des échecs, rangés avec les bloqués « en erreur ».
 *
 * Un élément commun : `{ hash, name, state, progress (0–1), dlspeed, eta, last_activity, added_on,
 * completion_on, size, category }`, en octets, octets par seconde et secondes.
 */

import { t } from '#lib/i18n/t.js';
import { DEFAULT_DONE_COUNT } from '#lib/config/instances.js';
import { basicAuth } from '#lib/sources/common.js';
import { splitLogin } from './json.js';
import { mapDownloads, mapTorrents } from './qbittorrent.js';
import { sharedSession } from './sessions.js';

/** Sans données reçues depuis ce délai, un téléchargement est bloqué. */
const IDLE_S = 60;
/** Combien de derniers terminés et d'échecs lire chez un client Usenet. */
const HISTORY = 40;
const MB = 1024 * 1024;

/** @param {unknown} value */
const number = (value) => Number(value) || 0;
/** Les catégories, sans doublon ni vide, dans l'ordre alphabétique. @param {unknown[]} names */
const categoriesOf = (names) =>
	[...new Set(names.map((name) => String(name ?? '')).filter(Boolean))].sort((a, b) =>
		a.localeCompare(b)
	);

/**
 * @typedef {{ hash: string, name: string, state: string, progress: number, dlspeed: number, eta: number | null,
 *   last_activity: number, added_on: number, completion_on: number, size: number, category: string }} Item
 * @typedef {{ items: Item[], down: number, up: number }} Snapshot
 */

/**
 * Transmission : `torrent-get` et `session-stats`.
 * @param {any} torrents `arguments.torrents`
 * @param {number} now Secondes.
 * @returns {Item[]}
 */
export function mapTransmission(torrents, now) {
	return (torrents ?? []).map((/** @type {any} */ torrent) => {
		const done = number(torrent.percentDone) >= 1;
		const rate = number(torrent.rateDownload);
		const idle = now - number(torrent.activityDate) >= IDLE_S;
		// 4 : télécharge ; 0 : arrêté ; 3 : en file.
		const state =
			number(torrent.error) > 0
				? 'error'
				: done
					? 'uploading'
					: torrent.status === 4
						? rate > 0 || !idle
							? 'downloading'
							: 'stalledDL'
						: torrent.status === 0
							? 'pausedDL'
							: 'queuedDL';
		return {
			hash: String(torrent.hashString),
			name: String(torrent.name ?? '—'),
			state,
			progress: number(torrent.percentDone),
			dlspeed: rate,
			eta: number(torrent.eta) >= 0 ? number(torrent.eta) : null,
			last_activity: number(torrent.activityDate),
			added_on: number(torrent.addedDate),
			completion_on: done ? number(torrent.doneDate) : 0,
			size: number(torrent.totalSize),
			category: String(torrent.labels?.[0] ?? '')
		};
	});
}

/**
 * Deluge : `web.update_ui`.
 * @param {Record<string, any>} torrents `result.torrents`, par empreinte.
 * @param {number} now Secondes.
 * @returns {Item[]}
 */
export function mapDeluge(torrents, now) {
	return Object.entries(torrents ?? {}).map(([hash, torrent]) => {
		const progress = number(torrent.progress) / 100;
		const rate = number(torrent.download_payload_rate);
		// Deluge 2 dit depuis quand rien n'est arrivé ; -1 : jamais.
		const since = torrent.time_since_download;
		const idle = typeof since === 'number' ? since < 0 || since >= IDLE_S : rate === 0;
		const state =
			torrent.state === 'Error'
				? 'error'
				: progress >= 1
					? 'uploading'
					: torrent.state === 'Downloading'
						? rate > 0 || !idle
							? 'downloading'
							: 'stalledDL'
						: torrent.state === 'Paused'
							? 'pausedDL'
							: 'queuedDL';
		return {
			hash,
			name: String(torrent.name ?? '—'),
			state,
			progress,
			dlspeed: rate,
			eta: number(torrent.eta) > 0 ? number(torrent.eta) : null,
			last_activity:
				typeof since === 'number' && since >= 0 ? now - since : number(torrent.time_added),
			added_on: number(torrent.time_added),
			completion_on: progress >= 1 ? number(torrent.completed_time) : 0,
			size: number(torrent.total_size),
			category: String(torrent.label ?? '')
		};
	});
}

/** `0:05:12` ou `1:02:03:04` (jours) en secondes. @param {unknown} text */
const clockSeconds = (text) =>
	String(text ?? '')
		.split(':')
		.reduce((sum, part, i, parts) => {
			const unit = [1, 60, 3600, 86400][parts.length - 1 - i] ?? 0;
			return sum + number(part) * unit;
		}, 0);

/**
 * SABnzbd : `mode=queue` et `mode=history`.
 * @param {any} queue `queue`
 * @param {any} history `history`
 * @param {number} now Secondes.
 * @returns {Snapshot}
 */
export function mapSabnzbd(queue, history, now) {
	// « * » est la catégorie par défaut de SABnzbd : pas une catégorie choisie.
	const category = (/** @type {unknown} */ cat) => (cat === '*' ? '' : String(cat ?? ''));
	const down = number(queue?.kbpersec) * 1024;
	let first = true;
	const waiting = (queue?.slots ?? []).map((/** @type {any} */ slot) => {
		const active = slot.status === 'Downloading' && first;
		if (slot.status === 'Downloading') first = false;
		const size = number(slot.mb) * MB;
		return {
			hash: String(slot.nzo_id),
			name: String(slot.filename ?? '—'),
			state: slot.status === 'Paused' ? 'pausedDL' : active ? 'downloading' : 'queuedDL',
			progress: number(slot.percentage) / 100,
			dlspeed: active ? down : 0,
			eta: active && slot.timeleft ? clockSeconds(slot.timeleft) : null,
			last_activity: now,
			added_on: now,
			completion_on: 0,
			size,
			category: category(slot.cat)
		};
	});
	const past = (history?.slots ?? []).map((/** @type {any} */ slot) => {
		const failed = slot.status === 'Failed';
		return {
			hash: String(slot.nzo_id),
			name: String(slot.name ?? '—'),
			state: failed ? 'error' : slot.status === 'Completed' ? 'uploading' : 'queuedDL',
			progress: failed ? 0 : 1,
			dlspeed: 0,
			eta: null,
			last_activity: number(slot.completed),
			added_on: number(slot.completed),
			completion_on: slot.status === 'Completed' ? number(slot.completed) : 0,
			size: number(slot.bytes),
			category: category(slot.category)
		};
	});
	return { items: [...waiting, ...past], down, up: 0 };
}

/**
 * NZBGet : `listgroups`, `history` et `status`.
 * @param {any[]} groups
 * @param {any[]} history
 * @param {any} status
 * @param {number} now Secondes.
 * @returns {Snapshot}
 */
export function mapNzbget(groups, history, status, now) {
	const down = number(status?.DownloadRate);
	let first = true;
	const waiting = (groups ?? []).map((group) => {
		const downloading = ['DOWNLOADING', 'FETCHING'].includes(group.Status);
		const active = downloading && first;
		if (downloading) first = false;
		const size = number(group.FileSizeMB) * MB;
		const left = number(group.RemainingSizeMB) * MB;
		return {
			hash: String(group.NZBID),
			name: String(group.NZBName ?? '—'),
			state: group.Status === 'PAUSED' ? 'pausedDL' : active ? 'downloading' : 'queuedDL',
			progress: size ? Math.min(1, (size - left) / size) : 0,
			dlspeed: active ? down : 0,
			eta: active && down > 0 ? Math.round(left / down) : null,
			last_activity: now,
			added_on: now,
			completion_on: 0,
			size,
			category: String(group.Category ?? '')
		};
	});
	const past = (history ?? [])
		.filter((entry) => entry.Kind === undefined || entry.Kind === 'NZB')
		.map((entry) => {
			const status = String(entry.Status ?? '');
			const failed = status.startsWith('FAILURE');
			const success = status.startsWith('SUCCESS');
			return {
				hash: String(entry.NZBID),
				name: String(entry.Name ?? entry.NZBName ?? '—'),
				state: failed ? 'error' : success ? 'uploading' : 'queuedDL',
				progress: failed ? 0 : 1,
				dlspeed: 0,
				eta: null,
				last_activity: number(entry.HistoryTime),
				added_on: number(entry.HistoryTime),
				completion_on: success ? number(entry.HistoryTime) : 0,
				size: number(entry.FileSizeMB) * MB,
				category: String(entry.Category ?? '')
			};
		});
	return { items: [...waiting, ...past], down, up: 0 };
}

/**
 * La carte Téléchargements et le bilan d'un client, à partir de tous ses éléments.
 * @param {Snapshot} snapshot
 * @param {number} stalledDays
 * @param {{ hideCategories?: string[], doneCount?: number }} options
 * @param {string} service Le service, pour l'alerte des bloqués.
 */
export function downloadsOf(
	{ items, down, up },
	stalledDays,
	{ hideCategories = [], doneCount = DEFAULT_DONE_COUNT },
	service
) {
	const waiting = items.filter((item) => item.state !== 'uploading');
	const finished = items.filter((item) => item.completion_on > 0);
	return {
		card: {
			...mapDownloads(waiting, finished, stalledDays, undefined, {
				hidden: hideCategories,
				count: doneCount
			}),
			categories: categoriesOf(items.map((item) => item.category)),
			hidden: hideCategories,
			doneCount,
			down,
			up
		},
		summary: {
			...mapTorrents(
				waiting.filter((item) => item.completion_on === 0 && item.state !== 'error'),
				stalledDays,
				undefined,
				items.length
			),
			service
		}
	};
}

/**
 * Un client de téléchargement autre que qBittorrent, selon son service.
 * @param {'transmission' | 'deluge' | 'sabnzbd' | 'nzbget'} kind
 * @param {{ url: string, key?: string, login?: string, insecure?: boolean, hideCategories?: string[], doneCount?: number }} config
 * @param {typeof import('./http.server.js').request} request
 */
export function createDownloader(kind, config, request) {
	const base = config.url.replace(/\/+$/, '');
	const now = () => Math.floor(Date.now() / 1000);
	/**
	 * @param {string} url
	 * @param {Record<string, string>} headers
	 * @param {string} [body]
	 */
	const send = (url, headers, body) =>
		request(url, {
			method: body === undefined ? 'GET' : 'POST',
			headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
			body,
			insecure: config.insecure
		});
	/** @param {{ status: number, body?: string }} response @param {string} label */
	const parsed = (response, label) => {
		if (response.status === 401 || response.status === 403)
			throw new Error(t('{label} : identifiants refusés', { label }));
		if (response.status !== 200)
			throw new Error(t('{label} a répondu HTTP {status}', { label, status: response.status }));
		return JSON.parse(response.body ?? 'null');
	};
	/** @type {Record<string, string>} */
	const basic = config.login
		? (() => {
				const { user, password } = splitLogin(config.login);
				return { Authorization: basicAuth(user, password) };
			})()
		: {};

	// Transmission demande de répéter son identifiant de session (409 la première fois), contre le CSRF.
	let id = '';

	/** @returns {Promise<Snapshot>} */
	async function snapshot() {
		if (kind === 'transmission') {
			const url = `${base}/transmission/rpc`;
			/** @param {object} call */
			const rpc = async (call, retry = true) => {
				const response = await send(
					url,
					{ ...basic, 'X-Transmission-Session-Id': id },
					JSON.stringify(call)
				);
				if (response.status === 409 && retry) {
					id = String(response.headers?.['x-transmission-session-id'] ?? '');
					return rpc(call, false);
				}
				return parsed(response, 'Transmission');
			};
			const torrents = await rpc({
				method: 'torrent-get',
				arguments: {
					fields: [
						'hashString',
						'name',
						'status',
						'error',
						'percentDone',
						'rateDownload',
						'eta',
						'activityDate',
						'addedDate',
						'doneDate',
						'totalSize',
						'labels'
					]
				}
			});
			const stats = await rpc({ method: 'session-stats' });
			return {
				items: mapTransmission(torrents?.arguments?.torrents, now()),
				down: number(stats?.arguments?.downloadSpeed),
				up: number(stats?.arguments?.uploadSpeed)
			};
		}
		if (kind === 'deluge') {
			const ui = await deluge('web.update_ui', [
				[
					'name',
					'state',
					'progress',
					'download_payload_rate',
					'eta',
					'time_added',
					'completed_time',
					'total_size',
					'label',
					'time_since_download'
				],
				{}
			]);
			return {
				items: mapDeluge(ui?.torrents, now()),
				down: number(ui?.stats?.download_rate),
				up: number(ui?.stats?.upload_rate)
			};
		}
		if (kind === 'sabnzbd') {
			const api = (/** @type {string} */ mode, extra = '') =>
				send(
					`${base}/api?mode=${mode}&output=json${extra}&apikey=${encodeURIComponent(config.key ?? '')}`,
					{}
				).then((response) => parsed(response, 'SABnzbd'));
			const [queue, history] = await Promise.all([
				api('queue'),
				api('history', `&limit=${HISTORY}`)
			]);
			if (queue?.error)
				throw new Error(t('{name} : {message}', { name: 'SABnzbd', message: queue.error }));
			return mapSabnzbd(queue?.queue, history?.history, now());
		}
		const rpc = (/** @type {string} */ method, /** @type {unknown[]} */ params = []) =>
			send(`${base}/jsonrpc`, basic, JSON.stringify({ method, params })).then(
				(response) => parsed(response, 'NZBGet')?.result
			);
		const [groups, history, status] = await Promise.all([
			rpc('listgroups'),
			rpc('history', [false]),
			rpc('status')
		]);
		return mapNzbget(groups, (history ?? []).slice(0, HISTORY), status, now());
	}

	// Deluge : session par cookie, ouverte par le mot de passe de son interface web, puis reliée à son démon.
	const session = sharedSession(`deluge|${base}|${config.key ?? ''}`, async () => {
		const response = await send(
			`${base}/json`,
			{},
			JSON.stringify({ method: 'auth.login', params: [String(config.key ?? '')], id: 1 })
		);
		const answer = parsed(response, 'Deluge');
		const cookie = String(response.headers?.['set-cookie']?.[0] ?? '').split(';')[0];
		if (!answer?.result || !cookie) throw new Error(t('Deluge : mot de passe refusé'));
		return cookie;
	});
	/** @param {string} method @param {unknown[]} params */
	async function deluge(method, params, retry = true) {
		const cookie = await session.get();
		/** @param {string} name @param {unknown[]} args */
		const call = async (name, args) => {
			const answer = parsed(
				await send(
					`${base}/json`,
					{ Cookie: cookie },
					JSON.stringify({ method: name, params: args, id: 1 })
				),
				'Deluge'
			);
			if (answer?.error)
				throw Object.assign(
					new Error(t('{name} : {message}', { name: 'Deluge', message: answer.error.message })),
					{
						code: answer.error.code
					}
				);
			return answer?.result;
		};
		try {
			if (!(await call('web.connected', []))) {
				const [host] = (await call('web.get_hosts', [])) ?? [];
				if (!host) throw new Error(t('Deluge : aucun démon à joindre'));
				await call('web.connect', [host[0]]);
			}
			return await call(method, params);
		} catch (error) {
			// Session expirée : une seule nouvelle connexion.
			if (retry && /** @type {any} */ (error)?.code === 1) {
				await session.expire(cookie);
				return deluge(method, params, false);
			}
			throw error;
		}
	}

	return {
		/** @param {number} stalledDays */
		async read(stalledDays) {
			return downloadsOf(await snapshot(), stalledDays, config, kind);
		}
	};
}
