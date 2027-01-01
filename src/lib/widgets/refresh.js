import { dataKey } from '#lib/config/instances.js';
import { scaleRefresh } from '#lib/theme/appearance.js';

/** Le rythme de chaque carte, en secondes, au réglage Rafraîchissement « normal ». */
export const DEFAULT_REFRESH = {
	node: 5,
	guests: 10,
	flow: 10,
	topology: 10,
	'plex-now': 10,
	cameras: 10,
	services: 30,
	notes: 30,
	downloads: 10,
	requests: 60,
	// Ces outils ne relisent les registres que toutes les heures ou presque.
	updates: 300,
	// Le CPU de chaque conteneur se mesure entre deux relevés : une lecture par conteneur à chaque fois.
	containers: 15,
	backups: 300,
	indexers: 120,
	certificates: 900,
	uptime: 30,
	remote: 60,
	api: 60,
	// Les jetons de l'assistant ne bougent que quand on lui parle.
	ai: 30,
	ups: 10,
	energy: 15,
	// La météo change lentement, et Open-Meteo demande de ne pas l'interroger sans cesse.
	weather: 900,
	// Anecdotes et images changent une fois par jour ; l'heure suffit à voir passer minuit.
	facts: 3600,
	gallery: 3600,
	links: 300,
	speed: 30,
	home: 30,
	router: 10,
	switch: 15,
	lan: 10,
	alerts: 10,
	ticker: 30,
	storage: 60,
	traffic: 60,
	network: 60,
	counters: 300,
	calendar: 1800,
	releases: 1800,
	git: 300
};

/**
 * Le plus vif qu'une carte puisse demander : sa source ne change pas plus vite. Les mesures en direct
 * (CPU, RAM, températures, débit de la box) descendent à 2 s ; les autres, à leur rythme par défaut.
 */
const MIN_REFRESH = {
	node: 2,
	router: 2,
	switch: 5,
	lan: 5,
	ups: 5,
	energy: 5,
	guests: 5,
	downloads: 5,
	'plex-now': 5
};

/** Les rythmes qu'on peut choisir pour une carte, au-dessus de son plancher. */
export const REFRESH_STEPS = [2, 3, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

/** @param {string} type */
export const refreshFloor = (type) =>
	/** @type {Record<string, number>} */ (MIN_REFRESH)[type] ??
	/** @type {Record<string, number>} */ (DEFAULT_REFRESH)[type] ??
	60;

/** Les rythmes proposés à une carte de ce type. @param {string} type */
export const refreshSteps = (type) => REFRESH_STEPS.filter((step) => step >= refreshFloor(type));

/**
 * Le rythme d'une carte : le sien s'il en a un (jamais sous son plancher), sinon celui de son type,
 * multiplié selon le réglage Rafraîchissement.
 * @param {string} type
 * @param {number | null | undefined} own
 * @param {string} [rate]
 */
export function cardRefresh(type, own, rate) {
	if (own) return Math.max(refreshFloor(type), own);
	return scaleRefresh(/** @type {Record<string, number>} */ (DEFAULT_REFRESH)[type] ?? 60, rate);
}

/**
 * Le rythme de chaque type, puis celui de chaque carte qui a le sien, sous sa clé de données
 * (`node@pve-garage`). Deux cartes qui lisent les mêmes données prennent la plus vive.
 * @param {string[]} types
 * @param {{ type: string, sources?: string[], refresh?: number }[]} widgets
 * @param {string} [rate]
 * @returns {Record<string, number>}
 */
export function refreshTable(types, widgets, rate) {
	/** @type {Record<string, number>} */
	const table = Object.fromEntries(types.map((type) => [type, cardRefresh(type, null, rate)]));
	const placed = widgets.filter((widget) => widget.type in table);
	/** @type {Record<string, number>} */
	const own = {};
	for (const widget of placed) {
		const key = dataKey(widget.type, widget.sources);
		if (widget.refresh) own[key] = cardRefresh(widget.type, widget.refresh, rate);
	}
	// Une carte au rythme choisi l'emporte, même plus lent ; une autre qui lit les mêmes données sans rythme
	// à elle garde le sien, s'il est plus vif.
	for (const widget of placed) {
		const key = dataKey(widget.type, widget.sources);
		if (key in own && !widget.refresh) own[key] = Math.min(own[key], table[widget.type]);
	}
	return { ...table, ...own };
}

/** « 5 s », « 15 min », « 1 h ». @param {number} seconds */
export function rhythmLabel(seconds) {
	if (seconds < 60) return `${Math.round(seconds * 10) / 10} s`;
	if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
	return `${Math.round(seconds / 3600)} h`;
}
