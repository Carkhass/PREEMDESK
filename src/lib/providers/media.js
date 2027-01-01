import { createAudiobookshelfSessions, createNavidrome } from './listening.server.js';
import { openAddress } from '#lib/config/instances.js';
import { nextcloudHeaders } from '#lib/sources/nextcloud.js';
import { dayKey, episodeTitle, formatBytes } from '#lib/format.js';
import { language, locale, t } from '#lib/i18n/t.js';
import { createJellyfin } from './jellyfin.js';
import { createPlex } from './plex.js';
import { createSilo } from './silo.js';

const PLEX_LIST_LENGTH = 20;
const PLEX_EXTRAS_TTL_MS = 120000;
/** L'activité de Tautulli sert la carte et ses affiches, demandées juste après. */
const ACTIVITY_TTL_MS = 5000;
const MONTHS_FR = [
	'jan',
	'fév',
	'mar',
	'avr',
	'mai',
	'juin',
	'juil',
	'août',
	'sep',
	'oct',
	'nov',
	'déc'
];
const MONTHS_EN = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'May',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Oct',
	'Nov',
	'Dec'
];
const CALENDAR_DAYS = 60;
const CALENDAR_ITEMS = 8;
const RELEASE_DAYS = 14;
const WEEKDAYS_FR = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthLabel = (/** @type {number} */ m) => (language() === 'en' ? MONTHS_EN : MONTHS_FR)[m];
const weekdayLabel = (/** @type {number} */ d) =>
	(language() === 'en' ? WEEKDAYS_EN : WEEKDAYS_FR)[d];

/** @param {unknown} value */
const count = (value) => (typeof value === 'number' ? value.toLocaleString(locale()) : '—');

/**
 * @param {{ movies?: any[], moviesWanted?: number, series?: any[], seriesWanted?: number, artists?: any[], albumsWanted?: number, books?: number, requests?: any, photos?: any, cloud?: any, papers?: any }} data
 *   Une source absente ou en panne reste `undefined` : sa case disparaît ou affiche « — ».
 */
export function mapCounters(data) {
	/** `key` : ce que sa roue crantée masque (`CARD_FIELDS.counters`). */
	/** @type {{ key: string, label: string, value: string, sub: string, color: string }[]} */
	const items = [];
	if ('movies' in data) {
		items.push({
			key: 'movies',
			label: t('films'),
			value: count(data.movies?.filter((movie) => movie.hasFile).length),
			sub: `radarr · ${count(data.moviesWanted)} wanted`,
			color: 'var(--acc)'
		});
	}
	if ('series' in data) {
		items.push({
			key: 'series',
			label: t('séries'),
			value: count(data.series?.length),
			sub: `sonarr · ${count(data.seriesWanted)} wanted`,
			color: 'var(--acc)'
		});
	}
	if ('artists' in data) {
		items.push({
			key: 'albums',
			label: t('albums'),
			value: count(albumsOf(data.artists)),
			sub: `lidarr · ${count(data.albumsWanted)} wanted`,
			color: 'var(--sec)'
		});
	}
	if ('books' in data) {
		items.push({
			key: 'books',
			label: t('livres audio'),
			value: count(data.books),
			sub: 'audiobookshelf',
			color: 'var(--sec)'
		});
	}
	if ('photos' in data) {
		items.push({
			key: 'photos',
			label: t('photos'),
			value: count(data.photos?.photos),
			sub: `immich · ${count(data.photos?.videos)} ${t('vidéos')} · ${formatBytes(data.photos?.usage)}`,
			color: 'var(--sec)'
		});
	}
	if ('cloud' in data) {
		const info = data.cloud?.ocs?.data;
		items.push({
			key: 'files',
			label: t('fichiers'),
			value: count(info?.nextcloud?.storage?.num_files),
			sub: `nextcloud · ${count(info?.activeUsers?.last24hours)} ${t('actifs')} · ${formatBytes(info?.nextcloud?.system?.freespace)} ${t('libres')}`,
			color: 'var(--sec)'
		});
	}
	if ('papers' in data) {
		items.push({
			key: 'documents',
			label: t('documents'),
			value: count(data.papers?.documents_total),
			sub: `paperless · ${count(data.papers?.documents_inbox)} ${t('à trier')}`,
			color: 'var(--sec)'
		});
	}
	if ('requests' in data) {
		items.push({
			key: 'requests',
			label: t('requêtes'),
			value: count(data.requests?.total),
			sub: `overseerr · ${count(data.requests?.pending)} ${t('en attente')}`,
			color: 'var(--color-bright)'
		});
	}
	/** @param {unknown} value @param {string} unit */
	const measure = (value, unit) => (typeof value === 'number' ? `${count(value)} ${unit}` : null);
	return {
		items,
		metrics: {
			'radarr.wanted': measure(data.moviesWanted, 'wanted'),
			'radarr.movies': measure(data.movies?.filter((movie) => movie.hasFile).length, t('films')),
			'sonarr.wanted': measure(data.seriesWanted, 'wanted'),
			'sonarr.series': measure(data.series?.length, t('séries')),
			'lidarr.wanted': measure(data.albumsWanted, 'wanted'),
			'lidarr.albums': measure(albumsOf(data.artists), t('albums')),
			'overseerr.pending': measure(data.requests?.pending, t('en attente')),
			'overseerr.total': measure(data.requests?.total, t('requêtes')),
			'audiobookshelf.books': measure(data.books, t('livres')),
			'immich.photos': measure(data.photos?.photos, t('photos')),
			'immich.videos': measure(data.photos?.videos, t('vidéos')),
			'nextcloud.files': measure(
				data.cloud?.ocs?.data?.nextcloud?.storage?.num_files,
				t('fichiers')
			),
			'nextcloud.active': measure(data.cloud?.ocs?.data?.activeUsers?.last24hours, t('actifs')),
			'nextcloud.users': measure(
				data.cloud?.ocs?.data?.nextcloud?.storage?.num_users,
				t('comptes')
			),
			'paperless.documents': measure(data.papers?.documents_total, t('documents')),
			'paperless.inbox': measure(data.papers?.documents_inbox, t('à trier')),
			'immich.usage': typeof data.photos?.usage === 'number' ? formatBytes(data.photos.usage) : null
		}
	};
}

/**
 * Les albums que suit Lidarr, additionnés par artiste (`statistics.albumCount` : ceux d'une sortie
 * surveillée, avec ou sans fichier, comme Sonarr compte ses séries).
 * @param {any[] | undefined} artists
 */
const albumsOf = (artists) =>
	artists?.reduce((sum, artist) => sum + (Number(artist.statistics?.albumCount) || 0), 0);

/**
 * Un album à paraître : « artiste — album ».
 * @param {any} album
 */
const albumTitle = (album) => `${album.artist?.artistName ?? '—'} — ${album.title}`;

/**
 * Affiche d'une session : celle de la série pour un épisode, sinon celle du film.
 * @param {any} session
 * @returns {string | undefined}
 */
function posterOf(session) {
	return session.grandparent_thumb || session.thumb || undefined;
}

/**
 * Un titre de Tautulli : un épisode porte le nom de sa série, le sien et son code (S03E12).
 * @param {any} item Une session de `get_activity` ou une ligne de `get_history`.
 */
function titleOf(item) {
	if (item?.media_type === 'episode' && item.grandparent_title)
		return episodeTitle(
			item.grandparent_title,
			item.parent_media_index,
			item.media_index,
			item.title
		);
	return item?.full_title ?? item?.title ?? '—';
}

/**
 * @param {any} activity `data` de Tautulli `get_activity`
 * @param {{ title: string, when: string, source: string }[]} [upcoming]
 * @param {any[]} [history] `data.data` de Tautulli `get_history`, le plus récent d'abord.
 */
export function mapPlex(activity, upcoming = [], history = []) {
	const streams = (activity?.sessions ?? []).map((/** @type {any} */ session) => ({
		id: String(session.session_key ?? session.session_id ?? session.full_title),
		title: titleOf(session),
		user: session.friendly_name ?? session.user ?? '—',
		state: session.state ?? 'playing',
		progress: Number(session.progress_percent) || 0,
		decision: session.transcode_decision === 'transcode' ? 'transcode' : 'direct',
		player: session.player ?? '',
		poster: Boolean(posterOf(session)),
		source: 'plex'
	}));
	const transcodes = Number(activity?.stream_count_transcode) || 0;
	// Tautulli compte en kbit/s.
	/** @param {unknown} kbits */
	const bytesPerSecond = (kbits) => ((Number(kbits) || 0) * 1000) / 8;
	return {
		source: 'tautulli',
		streams,
		bandwidth: {
			lan: bytesPerSecond(activity?.lan_bandwidth),
			wan: bytesPerSecond(activity?.wan_bandwidth)
		},
		idle: `idle · ${transcodes} transcodage${transcodes > 1 ? 's' : ''}`,
		upcoming,
		recent: history.map((item) => ({
			title: titleOf(item),
			user: item.friendly_name ?? item.user ?? '—',
			// En secondes, ce que donne Tautulli : l'écart se calcule à l'affichage.
			at: Number(item.stopped || item.date) || null,
			source: 'plex'
		}))
	};
}

/**
 * Réunit ce que disent les lecteurs : flux côte à côte, derniers vus mêlés du plus récent au plus
 * ancien, débits additionnés.
 * @param {{ source: string, href?: string | null, streams: any[], recent?: any[], bandwidth?: { lan: number, wan: number } }[]} parts
 * @param {{ title: string, when: string, source: string }[]} upcoming
 * @param {number} length Nombre de derniers vus gardés.
 */
export function mergeNowPlaying(parts, upcoming, length) {
	const streams = parts.flatMap((part) => part.streams);
	const transcodes = streams.filter((stream) => stream.decision === 'transcode').length;
	const recent = parts
		.flatMap((part) => part.recent ?? [])
		.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
		.slice(0, length);
	const sources = parts.map((part) => part.source);
	return {
		source: sources.join(' · '),
		// Chaque source et l'adresse de son interface : leurs noms sont des raccourcis.
		origins: parts.map((part) => ({ name: part.source, href: part.href ?? null })),
		mixed: sources.length > 1,
		streams,
		bandwidth: {
			lan: parts.reduce((sum, part) => sum + (part.bandwidth?.lan ?? 0), 0),
			wan: parts.reduce((sum, part) => sum + (part.bandwidth?.wan ?? 0), 0)
		},
		// Le débit de chaque lecteur : `plex.wan` ne compte que Plex, `media.wan` les additionne tous.
		bandwidthBy: parts.reduce(
			(/** @type {Record<string, { lan: number, wan: number }>} */ by, part) => {
				const sum = by[part.source] ?? { lan: 0, wan: 0 };
				by[part.source] = {
					lan: sum.lan + (part.bandwidth?.lan ?? 0),
					wan: sum.wan + (part.bandwidth?.wan ?? 0)
				};
				return by;
			},
			{}
		),
		idle: `idle · ${transcodes} transcodage${transcodes > 1 ? 's' : ''}`,
		upcoming,
		recent
	};
}

/**
 * Sorties à venir de Sonarr, Radarr et Lidarr, et événements des agendas, par date.
 * @param {any[]} episodes
 * @param {any[]} movies
 * @param {Date} [now]
 * @param {any[]} [albums]
 * @param {{ date: Date, title: string, source: string }[]} [events]
 */
export function mapCalendar(episodes, movies, now = new Date(), albums = [], events = []) {
	const entries = [
		...episodes.map((episode) => ({
			date: new Date(episode.airDateUtc ?? episode.airDate),
			title: `${episode.series?.title ?? episode.title} S${String(episode.seasonNumber).padStart(2, '0')}E${String(episode.episodeNumber).padStart(2, '0')}`,
			source: 'sonarr'
		})),
		...movies.flatMap((movie) => {
			const release = movie.digitalRelease ?? movie.physicalRelease ?? movie.inCinemas;
			const label =
				movie.digitalRelease || movie.physicalRelease ? 'radarr' : t('radarr · en salle');
			return release ? [{ date: new Date(release), title: movie.title, source: label }] : [];
		}),
		...albums.map((album) => ({
			date: new Date(album.releaseDate),
			title: albumTitle(album),
			source: 'lidarr'
		})),
		// Les événements des agendas iCal, déjà datés (`ical.js`).
		...events
	]
		.filter(({ date }) => !Number.isNaN(date.getTime()) && date >= startOfDay(now))
		.sort((a, b) => a.date.getTime() - b.date.getTime())
		.slice(0, CALENDAR_ITEMS);

	return {
		month: monthLabel((entries[0]?.date ?? now).getMonth()),
		items: entries.map(({ date, title, source }) => ({
			day: String(date.getDate()).padStart(2, '0'),
			month: monthLabel(date.getMonth()),
			title,
			source
		}))
	};
}

/**
 * Sorties des `days` prochains jours, rangées par jour. Un animé est une série que Sonarr
 * marque comme telle.
 * @param {any[]} episodes
 * @param {any[]} movies
 * @param {{ now?: Date, days?: number, albums?: any[] }} [options]
 */
export function mapReleases(
	episodes,
	movies,
	{ now = new Date(), days = RELEASE_DAYS, albums = [] } = {}
) {
	const first = startOfDay(now);
	const entries = [
		...episodes.map((episode) => ({
			date: new Date(episode.airDateUtc ?? episode.airDate),
			title: `${episode.series?.title ?? episode.title} S${String(episode.seasonNumber).padStart(2, '0')}E${String(episode.episodeNumber).padStart(2, '0')}`,
			kind: episode.series?.seriesType === 'anime' ? 'anime' : 'series',
			ready: Boolean(episode.hasFile)
		})),
		...movies.flatMap((movie) => {
			const release = movie.digitalRelease ?? movie.physicalRelease ?? movie.inCinemas;
			return release
				? [
						{
							date: new Date(release),
							title: movie.title,
							kind: 'movie',
							ready: Boolean(movie.hasFile)
						}
					]
				: [];
		}),
		...albums.map((album) => ({
			date: new Date(album.releaseDate),
			title: albumTitle(album),
			kind: 'album',
			ready: (Number(album.statistics?.trackFileCount) || 0) > 0
		}))
	].filter(({ date }) => !Number.isNaN(date.getTime()));

	return {
		days: Array.from({ length: days }, (_, i) => {
			const day = new Date(first);
			day.setDate(first.getDate() + i);
			return {
				key: `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`,
				weekday: weekdayLabel(day.getDay()),
				day: day.getDate(),
				month: monthLabel(day.getMonth()),
				today: i === 0,
				items: entries
					.filter(({ date }) => sameDay(date, day))
					.map(({ title, kind, ready }) => ({ title, kind, ready }))
			};
		}),
		// Pour la vue mois : tout ce que la source a rendu, jour par jour, et aujourd'hui côté serveur.
		today: dayKey(first),
		entries: entries
			.sort((a, b) => a.date.getTime() - b.date.getTime())
			.map(({ date, title, kind, ready }) => ({ day: dayKey(date), title, kind, ready }))
	};
}

/**
 * @param {Date} a
 * @param {Date} b
 */
function sameDay(a, b) {
	return startOfDay(a).getTime() === startOfDay(b).getTime();
}

/** @param {Date} date */
function startOfDay(date) {
	const start = new Date(date);
	start.setHours(0, 0, 0, 0);
	return start;
}

/**
 * Clients médias. Chaque source reste facultative et indépendante des autres.
 * @param {any} providers `providers` de la config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 * @param {typeof import('./http.server.js').request} request
 */
export function createMedia(providers, json, request) {
	const {
		sonarr,
		radarr,
		lidarr,
		audiobookshelf: abs,
		overseerr,
		tautulli,
		immich,
		nextcloud,
		paperless
	} = providers;
	// Ce qu'on écoute : la musique de Navidrome, les livres audio d'Audiobookshelf (clé d'un administrateur).
	const navidrome = providers.navidrome ? createNavidrome(providers.navidrome, json) : null;
	const listening = abs ? createAudiobookshelfSessions(abs, json) : null;
	const jellyfin = providers.jellyfin
		? createJellyfin(providers.jellyfin.sourceName ?? 'jellyfin', providers.jellyfin, json, request)
		: null;
	// Plex lu directement, seulement sans Tautulli : les deux montreraient deux fois les mêmes flux.
	const plex =
		providers.plex && !tautulli
			? createPlex(providers.plex.sourceName ?? 'plex', providers.plex, json, request)
			: null;
	const emby = providers.emby
		? createJellyfin(providers.emby.sourceName ?? 'emby', providers.emby, json, request, 'emby')
		: null;
	const silo = providers.silo
		? createSilo(providers.silo.sourceName ?? 'silo', providers.silo, json, request)
		: null;
	/** @param {any} p */
	const arrHeaders = (p) => ({ 'X-Api-Key': p.key });
	/** @template T @param {() => Promise<T>} load */
	const safe = async (load) => {
		try {
			return await load();
		} catch {
			return undefined;
		}
	};

	function calendarRange(now = new Date()) {
		// Du mois dernier aux deux mois qui viennent : la vue mois de Sorties y navigue. À venir garde
		// ses 60 jours, et ne montre rien d'avant aujourd'hui.
		const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
		const end = new Date(now.getFullYear(), now.getMonth() + 3, 0);
		const far = new Date(now.getTime() + CALENDAR_DAYS * 86400000);
		return `start=${dayKey(start)}&end=${dayKey(far > end ? far : end)}`;
	}

	async function loadCalendar() {
		const range = calendarRange();
		const [episodes, movies, albums] = await Promise.all([
			sonarr
				? safe(() =>
						json(`${sonarr.url}/api/v3/calendar?${range}&includeSeries=true`, {
							headers: arrHeaders(sonarr)
						})
					)
				: [],
			radarr
				? safe(() =>
						json(`${radarr.url}/api/v3/calendar?${range}`, { headers: arrHeaders(radarr) })
					)
				: [],
			lidarr
				? safe(() =>
						json(`${lidarr.url}/api/v1/calendar?${range}&includeArtist=true`, {
							headers: arrHeaders(lidarr)
						})
					)
				: []
		]);
		return { episodes: episodes ?? [], movies: movies ?? [], albums: albums ?? [] };
	}

	/** @param {{ date: Date, title: string, source: string }[]} [events] Ceux des agendas iCal. */
	async function calendar(events = []) {
		const { episodes, movies, albums } =
			sonarr || radarr || lidarr ? await loadCalendar() : { episodes: [], movies: [], albums: [] };
		return mapCalendar(episodes, movies, undefined, albums, events);
	}

	/**
	 * Plex se relève souvent ; ce qui ne change pas à ce rythme garde sa dernière valeur un moment.
	 * @template T
	 * @param {() => Promise<T>} load
	 * @returns {() => Promise<T | undefined>}
	 */
	function slowly(load) {
		/** @type {{ at: number, value: T } | undefined} */
		let hit;
		return async () => {
			if (hit && Date.now() - hit.at < PLEX_EXTRAS_TTL_MS) return hit.value;
			const value = await safe(load);
			if (value !== undefined) hit = { at: Date.now(), value };
			return value ?? hit?.value;
		};
	}
	const upcomingOnce = slowly(calendar);
	const historyOnce = slowly(async () => {
		const { response } = await json(
			`${tautulli.url}/api/v2?apikey=${encodeURIComponent(tautulli.key)}&cmd=get_history&length=${PLEX_LIST_LENGTH}`,
			{ label: 'Tautulli' }
		);
		return response.data?.data ?? [];
	});

	const jellyfinHistoryOnce = slowly(async () => jellyfin?.history(PLEX_LIST_LENGTH) ?? []);
	const plexHistoryOnce = slowly(async () => plex?.history(PLEX_LIST_LENGTH) ?? []);
	const embyHistoryOnce = slowly(async () => emby?.history(PLEX_LIST_LENGTH) ?? []);
	const siloHistoryOnce = slowly(async () => silo?.history(PLEX_LIST_LENGTH) ?? []);

	/** @type {{ at: number, promise: Promise<any> } | undefined} */
	let activityHit;
	/**
	 * L'activité de Tautulli, partagée quelques secondes : la carte puis ses affiches, demandées dans la
	 * foulée, ne la lisent qu'une fois. Un échec n'est pas gardé.
	 */
	function activity() {
		if (!activityHit || Date.now() - activityHit.at > ACTIVITY_TTL_MS) {
			const promise = json(
				`${tautulli.url}/api/v2?apikey=${encodeURIComponent(tautulli.key)}&cmd=get_activity`,
				{ label: 'Tautulli' }
			).then(({ response }) => response.data);
			activityHit = { at: Date.now(), promise };
			promise.catch(() => {
				if (activityHit?.promise === promise) activityHit = undefined;
			});
		}
		return activityHit.promise;
	}

	return {
		hasCounters: Boolean(
			sonarr || radarr || lidarr || abs || overseerr || immich || nextcloud || paperless
		),
		hasCalendar: Boolean(sonarr || radarr || lidarr),
		// Un lecteur au moins : Plex (par Tautulli ou directement), Jellyfin, Emby, Silo, Navidrome ou Audiobookshelf.
		hasPlex: Boolean(tautulli || plex || jellyfin || emby || silo || navidrome || listening),

		/**
		 * L'adresse du serveur Plex, telle que Tautulli la connaît : la détection y rattache ses flux.
		 * @returns {Promise<string>}
		 */
		async plexServer() {
			if (!tautulli) return '';
			const { response } = await json(
				`${tautulli.url}/api/v2?apikey=${encodeURIComponent(tautulli.key)}&cmd=get_server_info`,
				{ label: 'Tautulli' }
			);
			return String(response?.data?.pms_ip ?? '');
		},

		async counters() {
			/** @type {Parameters<typeof mapCounters>[0]} */
			const data = {};
			const jobs = [];
			if (radarr) {
				const headers = arrHeaders(radarr);
				jobs.push(
					safe(() => json(`${radarr.url}/api/v3/movie`, { headers })).then(
						(v) => (data.movies = v)
					),
					safe(() => json(`${radarr.url}/api/v3/wanted/missing?pageSize=1`, { headers })).then(
						(v) => (data.moviesWanted = v?.totalRecords)
					)
				);
			}
			if (sonarr) {
				const headers = arrHeaders(sonarr);
				jobs.push(
					safe(() => json(`${sonarr.url}/api/v3/series`, { headers })).then(
						(v) => (data.series = v)
					),
					safe(() => json(`${sonarr.url}/api/v3/wanted/missing?pageSize=1`, { headers })).then(
						(v) => (data.seriesWanted = v?.totalRecords)
					)
				);
			}
			if (lidarr) {
				const headers = arrHeaders(lidarr);
				jobs.push(
					safe(() => json(`${lidarr.url}/api/v1/artist`, { headers })).then(
						(v) => (data.artists = v)
					),
					safe(() => json(`${lidarr.url}/api/v1/wanted/missing?pageSize=1`, { headers })).then(
						(v) => (data.albumsWanted = v?.totalRecords)
					)
				);
			}
			if (abs) {
				const headers = { Authorization: `Bearer ${abs.key}` };
				jobs.push(
					safe(async () => {
						const { libraries } = await json(`${abs.url}/api/libraries`, { headers });
						const stats = await Promise.all(
							libraries.map((/** @type {any} */ library) =>
								json(`${abs.url}/api/libraries/${library.id}/stats`, { headers })
							)
						);
						return stats.reduce((sum, { totalItems }) => sum + totalItems, 0);
					}).then((v) => (data.books = v))
				);
			}
			if (overseerr) {
				jobs.push(
					safe(() =>
						json(`${overseerr.url}/api/v1/request/count`, {
							headers: { 'X-Api-Key': overseerr.key }
						})
					).then((v) => (data.requests = v))
				);
			}
			if (immich) {
				// Les statistiques du serveur : une clé d'administrateur (permission server.statistics).
				jobs.push(
					safe(() =>
						json(`${immich.url.replace(/\/+$/, '')}/api/server/statistics`, {
							headers: { 'x-api-key': immich.key },
							label: 'Immich'
						})
					).then((v) => (data.photos = v))
				);
			}
			if (nextcloud) {
				jobs.push(
					safe(() =>
						json(
							`${nextcloud.url.replace(/\/+$/, '')}/ocs/v2.php/apps/serverinfo/api/v1/info?format=json&skipApps=true&skipUpdate=true`,
							{ headers: nextcloudHeaders(nextcloud), label: 'Nextcloud' }
						)
					).then((v) => (data.cloud = v))
				);
			}
			if (paperless) {
				jobs.push(
					safe(() =>
						json(`${paperless.url.replace(/\/+$/, '')}/api/statistics/`, {
							headers: { Authorization: `Token ${paperless.key}` },
							label: 'Paperless'
						})
					).then((v) => (data.papers = v))
				);
			}
			await Promise.all(jobs);
			return mapCounters(data);
		},

		/**
		 * Lecture en cours, tous lecteurs réunis. Chacun est lu à part : un lecteur en panne laisse
		 * les autres s'afficher, et la carte ne tombe que s'ils tombent tous.
		 */
		async plexNow() {
			const players = [
				tautulli &&
					(async () => {
						const [current, history] = await Promise.all([activity(), historyOnce()]);
						return { ...mapPlex(current, [], history ?? []), href: openAddress(tautulli) };
					})(),
				plex &&
					(async () => {
						const [{ streams, bandwidth }, recent] = await Promise.all([
							plex.streams(),
							plexHistoryOnce()
						]);
						return {
							source: 'plex',
							href: openAddress(providers.plex),
							streams,
							bandwidth,
							recent: recent ?? []
						};
					})(),
				jellyfin &&
					(async () => {
						const [{ streams, bandwidth }, recent] = await Promise.all([
							jellyfin.streams(),
							jellyfinHistoryOnce()
						]);
						return {
							source: 'jellyfin',
							href: openAddress(providers.jellyfin),
							streams,
							bandwidth,
							recent: recent ?? []
						};
					})(),
				emby &&
					(async () => {
						const [{ streams, bandwidth }, recent] = await Promise.all([
							emby.streams(),
							embyHistoryOnce()
						]);
						return {
							source: 'emby',
							href: openAddress(providers.emby),
							streams,
							bandwidth,
							recent: recent ?? []
						};
					})(),
				silo &&
					(async () => {
						const [{ streams, bandwidth }, recent] = await Promise.all([
							silo.streams(),
							siloHistoryOnce()
						]);
						return {
							source: 'silo',
							href: openAddress(providers.silo),
							streams,
							bandwidth,
							recent: recent ?? []
						};
					})(),
				navidrome &&
					(async () => ({
						source: 'navidrome',
						href: openAddress(providers.navidrome),
						streams: await navidrome()
					}))(),
				listening &&
					(async () => ({
						source: 'audiobookshelf',
						href: openAddress(abs),
						streams: await listening()
					}))()
			].filter(Boolean);
			const [results, upcoming] = await Promise.all([
				Promise.allSettled(players),
				sonarr || radarr || lidarr ? upcomingOnce() : undefined
			]);
			const parts = results.flatMap((result) =>
				result.status === 'fulfilled' ? [result.value] : []
			);
			if (!parts.length) {
				throw /** @type {PromiseRejectedResult} */ (results[0]).reason;
			}
			return mergeNowPlaying(
				/** @type {any[]} */ (parts),
				(upcoming?.items ?? []).slice(0, PLEX_LIST_LENGTH).map((item) => ({
					title: item.title,
					when: `${item.day} ${item.month}`,
					source: item.source
				})),
				PLEX_LIST_LENGTH
			);
		},

		calendar,

		/**
		 * Affiche d'un flux en cours, et de lui seul : l'adresse ne permet de demander rien d'autre.
		 * @param {string} id
		 * @returns {Promise<{ buffer: Buffer, type: string } | null>}
		 */
		async poster(id) {
			// `jellyfin:<source>:<session>` : un flux Jellyfin ; sinon, une session Plex de Tautulli.
			if (id.startsWith('jellyfin:')) {
				const [, name, session] = id.split(':');
				return jellyfin && name === (providers.jellyfin.sourceName ?? 'jellyfin')
					? jellyfin.poster(session)
					: null;
			}
			if (id.startsWith('plex:')) {
				const [, name, session] = id.split(':');
				return plex && name === (providers.plex.sourceName ?? 'plex') ? plex.poster(session) : null;
			}
			if (id.startsWith('emby:')) {
				const [, name, session] = id.split(':');
				return emby && name === (providers.emby.sourceName ?? 'emby') ? emby.poster(session) : null;
			}
			if (id.startsWith('silo:')) {
				const [, name, session] = id.split(':');
				return silo && name === (providers.silo.sourceName ?? 'silo') ? silo.poster(session) : null;
			}
			if (!tautulli) return null;
			const base = `${tautulli.url}/api/v2?apikey=${encodeURIComponent(tautulli.key)}`;
			const session = (await activity()).sessions?.find(
				(/** @type {any} */ item) => String(item.session_key) === id
			);
			const image = session && posterOf(session);
			if (!image) return null;
			const { status, buffer, headers } = await request(
				`${base}&cmd=pms_image_proxy&img=${encodeURIComponent(image)}&width=240&height=360&fallback=poster`,
				{ binary: true, timeoutMs: 5000 }
			);
			return status === 200 && buffer
				? { buffer, type: String(headers['content-type'] ?? 'image/jpeg') }
				: null;
		},

		async releases() {
			const { episodes, movies, albums } = await loadCalendar();
			return mapReleases(episodes, movies, { albums });
		}
	};
}
