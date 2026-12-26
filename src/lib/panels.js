import { dataKey, providerInstances, sourceChoices } from '#lib/config/instances.js';
import { t } from '#lib/i18n/t.js';
import { WIDGET_TYPES } from '#lib/widgets/types.js';

/** Identifiant d'un panel LCD dans le YAML et son adresse `/panel/<id>`. */
export const PANEL_ID = /^[a-z0-9][a-z0-9-]{0,31}$/;

/** Styles de barres d'un panel LCD ou d'une tuile. */
export const PANEL_GAUGE_STYLES = /** @type {const} */ (['segments', 'neon']);

/** Vues CPU d'une tuile `node` dans un panel LCD (les mêmes que la carte Hyperviseur + `bars`). */
export const PANEL_NODE_CPU_VIEWS = /** @type {const} */ ([
	'bars',
	'ring',
	'beat',
	'scope',
	'ridges'
]);

/** Vues RAM d'une tuile `node` dans un panel LCD (les mêmes que la carte Hyperviseur + `bars`). */
export const PANEL_NODE_RAM_VIEWS = /** @type {const} */ (['bars', 'ring', 'level', 'matrix']);

/** Variantes visuelles des autres instruments LCD (`ring` pour anneau, `compact` pour switch condensé). */
export const PANEL_TILE_VIEWS = /** @type {const} */ (['default', 'ring', 'compact']);

/** Instruments LCD qui proposent une vue alternative en anneau circulaire. */
export const PANEL_RING_TYPES = new Set(['ups', 'storage', 'network', 'services']);

/** Instruments LCD qui affichent des barres de jauge (crantées ou néon). */
export const PANEL_BAR_TYPES = new Set(['node', 'router', 'ups', 'storage', 'network', 'plex-now']);

/** Types autorisés dans une tuile de panel LCD : `clock` en plus des widgets data de Preemdesk. */
export const PANEL_TILE_TYPES = [
	'clock',
	...WIDGET_TYPES.filter(
		(type) =>
			![
				'tabs',
				'ticker',
				'terminal',
				'flow',
				'topology',
				'frame',
				'notes',
				'links',
				'facts',
				'gallery'
			].includes(type)
	)
];

/**
 * Formats matériels courants des mini-écrans de homelab / minilab.
 * @typedef {{ id: string, label: string, width: number, height: number, cols: number, rows: number, header: boolean }} PanelPreset
 * @type {PanelPreset[]}
 */
export const PANEL_PRESETS = [
	{
		id: 'rack-2u',
		label: '2U Rack Bar 7.84"',
		width: 1280,
		height: 400,
		cols: 5,
		rows: 1,
		header: false
	},
	{
		id: 'bar-88',
		label: 'Bar Wide 8.8"',
		width: 1920,
		height: 480,
		cols: 6,
		rows: 1,
		header: true
	},
	{
		id: 'mini-5',
		label: 'Mini Tactile 5" / 7"',
		width: 800,
		height: 480,
		cols: 3,
		rows: 2,
		header: true
	},
	{
		id: 'mini-7hd',
		label: 'Mini 7" HD',
		width: 1024,
		height: 600,
		cols: 3,
		rows: 2,
		header: true
	},
	{
		id: 'square-4',
		label: 'Carré 4"',
		width: 480,
		height: 480,
		cols: 2,
		rows: 2,
		header: false
	},
	{
		id: 'square-hd',
		label: 'Carré HD',
		width: 720,
		height: 720,
		cols: 2,
		rows: 2,
		header: true
	},
	{
		id: 'portrait-bar',
		label: 'Portrait Rack / Tour',
		width: 400,
		height: 1280,
		cols: 1,
		rows: 4,
		header: true
	}
];

/**
 * Libellé court (style Preemdesk sans espace autour de `//`) d'un type d'instrument.
 * @type {Record<string, () => string>}
 */
const TAG_OF = {
	clock: () => t('HORLOGE'),
	node: () => t('HYPERVISEUR'),
	services: () => t('SERVICES'),
	switch: () => t('SWITCH'),
	router: () => t('BOX'),
	ups: () => t('ONDULEUR'),
	storage: () => t('STOCKAGE'),
	network: () => t('ICE//DNS'),
	weather: () => t('MÉTÉO'),
	'plex-now': () => t('LECTURE'),
	alerts: () => t('SYSTÈME'),
	guests: () => t('INVITÉS'),
	downloads: () => t('TORRENTS'),
	containers: () => t('CONTENEURS'),
	uptime: () => t('DISPO'),
	remote: () => t('VPN'),
	security: () => t('SÉCURITÉ'),
	backups: () => t('SAUVEGARDES'),
	indexers: () => t('INDEXEURS'),
	certificates: () => t('CERTIFICATS'),
	home: () => t('MAISON'),
	speed: () => t('DÉBIT'),
	requests: () => t('DEMANDES'),
	updates: () => t('MAJ'),
	counters: () => t('COMPTEURS'),
	calendar: () => t('À VENIR'),
	releases: () => t('SORTIES'),
	cameras: () => t('CAMÉRAS'),
	traffic: () => t('RESSOURCES'),
	ai: () => t('IA'),
	api: () => t('API')
};

/**
 * Nom lisible d'un instrument dans le sélecteur du Studio Panels.
 * @param {string} type
 * @returns {string}
 */
export function instrumentLabel(type) {
	return TAG_OF[type]?.() ?? type.toUpperCase();
}

/**
 * Étiquette de tuile au format exact Preemdesk (`TAG//SOURCE`, jamais d'espace autour de `//`).
 * @param {{ type: string, sources?: string[], label?: string }} tile
 * @param {any} [data]
 * @returns {string}
 */
export function instrumentTag(tile, data) {
	if (tile.label?.trim()) return tile.label.trim().toUpperCase();
	const base = instrumentLabel(tile.type);
	if (base.includes('//')) return base;
	const src = tile.sources?.[0] ?? data?.source;
	if (
		src &&
		src !== 'demo' &&
		tile.type !== 'clock' &&
		tile.type !== 'services' &&
		tile.type !== 'alerts'
	) {
		return `${base}//${String(src).toUpperCase()}`;
	}
	return base;
}

/**
 * Clé de données (`/api/widgets/<key>`) lue par une tuile, ou `null` pour `clock`.
 * @param {{ type: string, sources?: string[] }} tile
 * @returns {string | null}
 */
export function tileDataKey(tile) {
	if (tile.type === 'clock') return null;
	return dataKey(tile.type, tile.sources);
}

/**
 * Toutes les clés de widgets uniques nécessaires au rendu d'un panel (toutes pages confondues).
 * Inclut `alerts` dès que la bascule alerte critique plein écran est active.
 * @param {{ alertFullscreen?: boolean, pages?: { tiles?: { type: string, sources?: string[] }[] }[] }} panel
 * @returns {string[]}
 */
export function panelDataKeys(panel) {
	const keys = new Set();
	for (const page of panel.pages ?? []) {
		for (const tile of page.tiles ?? []) {
			const key = tileDataKey(tile);
			if (key) keys.add(key);
		}
	}
	if (panel.alertFullscreen !== false) keys.add('alerts');
	return [...keys];
}

/**
 * Crée un panel de départ adapté au format choisi et aux sources réellement configurées.
 * @param {string} presetId
 * @param {Record<string, any> | undefined} providers
 * @param {string[]} [takenIds]
 */
export function createStarterPanel(presetId, providers, takenIds = []) {
	const preset = PANEL_PRESETS.find((item) => item.id === presetId) ?? PANEL_PRESETS[0];
	const instances = providerInstances(providers);
	const has = (/** @type {string} */ type) => sourceChoices(type, instances).length > 0;

	/** Ordre de préférence des instruments selon ce que le homelab expose vraiment. */
	const candidates = [
		'node',
		'services',
		'switch',
		'router',
		'ups',
		'storage',
		'network',
		'weather',
		'plex-now',
		'alerts'
	];
	const active = candidates.filter((type) => type === 'services' || type === 'alerts' || has(type));
	const pool =
		active.length >= 3
			? active
			: ['node', 'services', 'switch', 'router', 'clock', 'storage', 'ups', 'network'];

	const capacity = preset.cols * preset.rows;
	const firstTiles = pool
		.slice(0, Math.max(1, capacity - 1))
		.map((type) => ({ type, colSpan: 1, rowSpan: 1 }));
	if (firstTiles.length < capacity && !firstTiles.some((item) => item.type === 'clock')) {
		firstTiles.push({ type: 'clock', colSpan: 1, rowSpan: 1 });
	}
	while (firstTiles.length < capacity) {
		const next = pool[firstTiles.length % pool.length];
		firstTiles.push({ type: next, colSpan: 1, rowSpan: 1 });
	}

	let id = preset.id;
	let suffix = 2;
	const used = new Set(takenIds);
	while (used.has(id)) {
		id = `${preset.id}-${suffix}`;
		suffix += 1;
	}

	return {
		id,
		name: t(preset.label),
		width: preset.width,
		height: preset.height,
		cols: preset.cols,
		rows: preset.rows,
		header: preset.header,
		arrows: true,
		rotate: 0,
		alertFullscreen: true,
		shift: true,
		pages: [
			{
				name: t('Page 1'),
				tiles: firstTiles
			}
		]
	};
}
