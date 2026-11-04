const PLEX_LIST_LENGTH = 5;
const PLEX_EXTRAS_TTL_MS = 120000;
const MONTHS = [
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
const CALENDAR_DAYS = 60;
const CALENDAR_ITEMS = 8;
const RELEASE_DAYS = 14;
const WEEKDAYS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];

/** @param {unknown} value */
const count = (value) => (typeof value === 'number' ? value.toLocaleString('fr-FR') : '—');

/**
 * @param {{ movies?: any[], moviesWanted?: number, series?: any[], seriesWanted?: number, books?: number, requests?: any }} data
 *   Une source absente ou en panne reste `undefined` : sa case disparaît ou affiche « — ».
 */
export function mapCounters(data) {
	/** @type {{ label: string, value: string, sub: string, color: string }[]} */
	const items = [];
	if ('movies' in data) {
		items.push({
			label: 'films',
			value: count(data.movies?.filter((movie) => movie.hasFile).length),
			sub: `radarr · ${count(data.moviesWanted)} wanted`,
			color: 'var(--acc)'
		});
	}
	if ('series' in data) {
		items.push({
			label: 'séries',
			value: count(data.series?.length),
			sub: `sonarr · ${count(data.seriesWanted)} wanted`,
			color: 'var(--acc)'
		});
	}
	if ('books' in data) {
		items.push({
			label: 'livres audio',
			value: count(data.books),
			sub: 'audiobookshelf',
			color: 'var(--sec)'
		});
	}
	if ('requests' in data) {
		items.push({
			label: 'requêtes',
			value: count(data.requests?.total),
			sub: `overseerr · ${count(data.requests?.pending)} en attente`,
			color: 'var(--color-bright)'
		});
	}
	/** @param {unknown} value @param {string} unit */
	const measure = (value, unit) => (typeof value === 'number' ? `${count(value)} ${unit}` : null);
	return {
		items,
		metrics: {
			'radarr.wanted': measure(data.moviesWanted, 'wanted'),
			'radarr.movies': measure(data.movies?.filter((movie) => movie.hasFile).length, 'films'),
			'sonarr.wanted': measure(data.seriesWanted, 'wanted'),
			'sonarr.series': measure(data.series?.length, 'séries'),
			'overseerr.pending': measure(data.requests?.pending, 'en attente'),
			'overseerr.total': measure(data.requests?.total, 'requêtes'),
			'audiobookshelf.books': measure(data.books, 'livres')
		}
	};
}

/**
 * Affiche d'une session : celle de la série pour un épisode, sinon celle du film.
 * @param {any} session
 * @returns {string | undefined}
 */
function posterOf(session) {
	return session.grandparent_thumb || session.thumb || undefined;
}

/**
 * @param {any} activity `data` de Tautulli `get_activity`
 * @param {{ title: string, when: string, source: string }[]} [upcoming]
 * @param {any[]} [history] `data.data` de Tautulli `get_history`, le plus récent d'abord.
 */
export function mapPlex(activity, upcoming = [], history = []) {
	const streams = (activity?.sessions ?? []).map((/** @type {any} */ session) => ({
		id: String(session.session_key ?? session.session_id ?? session.full_title),
		title: session.full_title ?? session.title ?? '—',
		user: session.friendly_name ?? session.user ?? '—',
		state: session.state ?? 'playing',
		progress: Number(session.progress_percent) || 0,
		decision: session.transcode_decision === 'transcode' ? 'transcode' : 'direct',
		player: session.player ?? '',
		poster: Boolean(posterOf(session))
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
			title: item.full_title ?? item.title ?? '—',
			user: item.friendly_name ?? item.user ?? '—',
			// En secondes, ce que donne Tautulli : l'écart se calcule à l'affichage.
			at: Number(item.stopped || item.date) || null
		}))
	};
}

/**
 * Sorties à venir de Sonarr et Radarr, par date.
 * @param {any[]} episodes
 * @param {any[]} movies
 * @param {Date} [now]
 */
export function mapCalendar(episodes, movies, now = new Date()) {
	const entries = [
		...episodes.map((episode) => ({
			date: new Date(episode.airDateUtc ?? episode.airDate),
			title: `${episode.series?.title ?? episode.title} S${String(episode.seasonNumber).padStart(2, '0')}E${String(episode.episodeNumber).padStart(2, '0')}`,
			source: 'sonarr'
		})),
		...movies.flatMap((movie) => {
			const release = movie.digitalRelease ?? movie.physicalRelease ?? movie.inCinemas;
			const label = movie.digitalRelease || movie.physicalRelease ? 'radarr' : 'radarr · en salle';
			return release ? [{ date: new Date(release), title: movie.title, source: label }] : [];
		})
	]
		.filter(({ date }) => !Number.isNaN(date.getTime()) && date >= startOfDay(now))
		.sort((a, b) => a.date.getTime() - b.date.getTime())
		.slice(0, CALENDAR_ITEMS);

	return {
		month: MONTHS[(entries[0]?.date ?? now).getMonth()],
		items: entries.map(({ date, title, source }) => ({
			day: String(date.getDate()).padStart(2, '0'),
			month: MONTHS[date.getMonth()],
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
 * @param {{ now?: Date, days?: number }} [options]
 */
export function mapReleases(episodes, movies, { now = new Date(), days = RELEASE_DAYS } = {}) {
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
		})
	].filter(({ date }) => !Number.isNaN(date.getTime()));

	return {
		days: Array.from({ length: days }, (_, i) => {
			const day = new Date(first);
			day.setDate(first.getDate() + i);
			return {
				key: `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`,
				weekday: WEEKDAYS[day.getDay()],
				day: day.getDate(),
				month: MONTHS[day.getMonth()],
				today: i === 0,
				items: entries
					.filter(({ date }) => sameDay(date, day))
					.map(({ title, kind, ready }) => ({ title, kind, ready }))
			};
		})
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
	const { sonarr, radarr, audiobookshelf: abs, overseerr, tautulli } = providers;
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
		const end = new Date(now.getTime() + CALENDAR_DAYS * 86400000);
		return `start=${now.toISOString().slice(0, 10)}&end=${end.toISOString().slice(0, 10)}`;
	}

	async function loadCalendar() {
		const range = calendarRange();
		const [episodes, movies] = await Promise.all([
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
				: []
		]);
		return { episodes: episodes ?? [], movies: movies ?? [] };
	}

	async function calendar() {
		const { episodes, movies } = await loadCalendar();
		return mapCalendar(episodes, movies);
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
			`${tautulli.url}/api/v2?apikey=${tautulli.key}&cmd=get_history&length=${PLEX_LIST_LENGTH}`,
			{ label: 'Tautulli' }
		);
		return response.data?.data ?? [];
	});

	return {
		hasCounters: Boolean(sonarr || radarr || abs || overseerr),
		hasCalendar: Boolean(sonarr || radarr),
		hasPlex: Boolean(tautulli),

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
			await Promise.all(jobs);
			return mapCounters(data);
		},

		async plexNow() {
			const [{ response }, upcoming, history] = await Promise.all([
				json(`${tautulli.url}/api/v2?apikey=${tautulli.key}&cmd=get_activity`, {
					label: 'Tautulli'
				}),
				sonarr || radarr ? upcomingOnce() : undefined,
				historyOnce()
			]);
			return mapPlex(
				response.data,
				(upcoming?.items ?? []).slice(0, PLEX_LIST_LENGTH).map((item) => ({
					title: item.title,
					when: `${item.day} ${item.month}`,
					source: item.source
				})),
				history ?? []
			);
		},

		calendar,

		/**
		 * Affiche d'un flux en cours, et de lui seul : l'adresse ne permet de demander rien d'autre.
		 * @param {string} id
		 * @returns {Promise<{ buffer: Buffer, type: string } | null>}
		 */
		async poster(id) {
			if (!tautulli) return null;
			const base = `${tautulli.url}/api/v2?apikey=${tautulli.key}`;
			const { response } = await json(`${base}&cmd=get_activity`, { label: 'Tautulli' });
			const session = response.data.sessions?.find(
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
			const { episodes, movies } = await loadCalendar();
			return mapReleases(episodes, movies);
		}
	};
}
