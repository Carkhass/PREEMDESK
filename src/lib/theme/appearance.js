import { THEMES } from './themes.js';

/**
 * Options d'apparence et de blocs. Le YAML fixe les valeurs ; l'adresse de la page sert
 * d'aperçu non enregistré, jusqu'à ce que l'UI de réglages réécrive le YAML (P3).
 * @typedef {object} Appearance
 * @property {string} theme
 * @property {'oled' | 'crt' | 'neon' | 'retro'} background
 * @property {'mountains' | 'city'} horizon
 * @property {'holo' | 'glass'} cards
 * @property {number} cardOpacity
 * @property {number} scanlines
 * @property {number} scale
 * @property {number} artifacts
 * @property {number} logoGlitch
 * @property {'1h' | '12h' | '24h' | '1w' | '1m' | '1y'} trafficRange
 * @property {string} terminalHide Sources du terminal masquées, séparées par des virgules.
 * @property {'permanent' | 'state'} effects
 * @property {boolean} animations
 * @property {'traffic' | 'flow' | 'diagram' | 'releases'} center
 * @property {boolean} servicesXl
 * @property {boolean} centerBlock
 * @property {'status' | 'config' | 'name'} serviceSort
 * @property {'bars' | 'chart'} metricStyle
 * @property {'segments' | 'neon'} gaugeStyle
 * @property {boolean} counters
 * @property {boolean} terminal
 * @property {boolean} cameras
 * @property {boolean} alertEcg
 * @property {boolean} alertEdges
 * @property {boolean} alertBeacon
 * @property {boolean} alertBreach
 * @property {boolean} alertSlow
 * @property {boolean} alertSound
 */

/** @type {Appearance} */
export const DEFAULTS = {
	theme: 'signature',
	background: 'retro',
	horizon: 'mountains',
	cards: 'holo',
	// Sous 85 %, les libellés passent sous 4.5:1 là où le soleil rétro est le plus clair.
	cardOpacity: 85,
	scanlines: 0,
	scale: 100,
	artifacts: 50,
	logoGlitch: 50,
	trafficRange: '24h',
	terminalHide: '',
	effects: 'permanent',
	animations: true,
	center: 'traffic',
	servicesXl: false,
	centerBlock: true,
	serviceSort: 'status',
	metricStyle: 'bars',
	gaugeStyle: 'segments',
	counters: true,
	terminal: true,
	cameras: true,
	alertEcg: true,
	alertEdges: true,
	alertBeacon: false,
	alertBreach: false,
	alertSlow: false,
	alertSound: false
};

/** @type {Record<string, string[]>} */
export const CHOICES = {
	theme: Object.keys(THEMES),
	background: ['oled', 'crt', 'neon', 'retro'],
	horizon: ['mountains', 'city'],
	cards: ['holo', 'glass'],
	center: ['traffic', 'flow', 'diagram', 'releases'],
	trafficRange: ['1h', '12h', '24h', '1w', '1m', '1y'],
	serviceSort: ['status', 'config', 'name'],
	metricStyle: ['bars', 'chart'],
	gaugeStyle: ['segments', 'neon'],
	effects: ['permanent', 'state']
};

/** @type {Record<string, [number, number]>} */
export const RANGES = {
	cardOpacity: [30, 95],
	scanlines: [0, 100],
	scale: [80, 130],
	artifacts: [0, 100],
	logoGlitch: [0, 100]
};

/**
 * Lit les options dans l'adresse ; toute valeur invalide retombe sur le défaut.
 * @param {URLSearchParams} params
 * @param {Appearance} [defaults] Valeurs du YAML.
 * @returns {Appearance}
 */
export function parseAppearance(params, defaults = DEFAULTS) {
	/** @type {Record<string, unknown>} */
	const result = { ...defaults };
	for (const [key, fallback] of Object.entries(defaults)) {
		const raw = params.get(key);
		if (raw === null) continue;
		if (key in CHOICES) {
			if (CHOICES[key].includes(raw)) result[key] = raw;
		} else if (key in RANGES) {
			const value = Number(raw);
			const [min, max] = RANGES[key];
			if (raw !== '' && Number.isFinite(value)) result[key] = Math.min(max, Math.max(min, value));
		} else if (typeof fallback === 'string') {
			if (/^[\p{L},]*$/u.test(raw)) result[key] = raw;
		} else if (typeof fallback === 'boolean') {
			if (raw === '1' || raw === '0') result[key] = raw === '1';
		}
	}
	return /** @type {Appearance} */ (result);
}

/**
 * Inverse de `parseAppearance` : seules les valeurs hors défaut vont dans l'adresse.
 * @param {Appearance} appearance
 * @param {Appearance} [defaults] Valeurs du YAML.
 */
export function appearanceQuery(appearance, defaults = DEFAULTS) {
	const params = new URLSearchParams();
	for (const [key, fallback] of Object.entries(defaults)) {
		const value = appearance[/** @type {keyof Appearance} */ (key)];
		if (value === fallback) continue;
		params.set(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
	}
	return params.toString();
}

/**
 * Variables CSS des cartes : noir pur sur fond OLED, sinon holo net ou verre flouté.
 * @param {Appearance} appearance
 */
export function cardVars({ background, cards, cardOpacity }) {
	const opacity = cardOpacity / 100;
	if (background === 'oled') return '--card-bg:#000;--card-blur:none';
	if (cards === 'glass') {
		return `--card-bg:rgba(14,12,26,${(opacity * 0.8).toFixed(2)});--card-blur:blur(14px) saturate(160%)`;
	}
	return `--card-bg:rgba(0,0,0,${opacity});--card-blur:none`;
}
