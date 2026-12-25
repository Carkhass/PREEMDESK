import { isReadableColor } from './color.js';
import { CUSTOM_THEME, THEMES } from './themes.js';
import { isWallpaperChoice } from './wallpaper.js';

/**
 * Options d'apparence et de blocs. Le YAML fixe les valeurs ; l'adresse de la page sert
 * d'aperçu non enregistré, jusqu'à ce que l'UI de réglages réécrive le YAML (P3).
 * @typedef {object} Appearance
 * @property {string} theme
 * @property {string} accent La couleur du thème perso, `#rrggbb`.
 * @property {string} second Sa secondaire ; vide : tirée de l'accent.
 * @property {'oled' | 'crt' | 'neon' | 'retro' | 'custom'} background
 * @property {string} wallpaper Image du fond `custom`, rangée à côté de la config ; vide sans image choisie.
 * @property {'holo' | 'glass'} cards
 * @property {number} cardOpacity
 * @property {number} cardEdge Épaisseur du trait des cartes, en pixels.
 * @property {'line' | 'accent' | 'second'} cardEdgeColor Couleur du trait : gris discret, ou une couleur du thème.
 * @property {'simple' | 'bezel'} cardFrame Forme du cadre : trait simple, ou double bezel avec équerres sur les chanfreins.
 * @property {'classic' | 'placed' | 'straddle' | 'engraved' | 'tab'} cardTitle Le titre des cartes : étiquette d'origine, double plaque dans la carte ou posée sur son trait, texte gravé dans le trait, ou onglet biseauté intégré.
 * @property {number} scanlines
 * @property {number} glowLevel
 * @property {number} scale
 * @property {number} artifacts
 * @property {number} logoGlitch
 * @property {number} titleSeconds Durée d'affichage du titre avant le relais du badge.
 * @property {number} badgeSeconds Durée d'affichage du badge ; 0 : le titre reste seul.
 * @property {number} decodeMs Durée du décodage du titre, en millisecondes ; 0 : il apparaît d'un coup.
 * @property {'slow' | 'normal' | 'fast'} tickerSpeed Vitesse du bandeau NET//FEED.
 * @property {'slow' | 'normal' | 'fast' | 'off'} cometSpeed Vitesse des comètes de la carte Ressources ; off les retire.
 * @property {'1h' | '12h' | '24h' | '1w' | '1m' | '1y'} trafficRange
 * @property {string} terminalHide Sources du terminal masquées, séparées par des virgules.
 * @property {'permanent' | 'state'} effects
 * @property {boolean} ticker
 * @property {boolean} lightMode
 * @property {boolean} animations
 * @property {boolean} glitches
 * @property {boolean} glow
 * @property {boolean} servicesXl
 * @property {'sm' | 'md' | 'lg'} serviceSize Taille des tuiles de la carte Services (petite, moyenne, grande).
 * @property {boolean} serviceGroupBy Regroupe les services par gestionnaire (Proxmox, Portainer, autres).
 * @property {boolean} serviceCompactPods Affiche les conteneurs sans lien en puces compactes dans chaque socle.
 * @property {boolean} serviceUsage Affiche la consommation CPU et RAM des conteneurs sur les tuiles Services.
 * @property {boolean} serviceUsageBar Affiche la jauge 2 px de charge CPU sous les tuiles Services.
 * @property {boolean} serviceLogos Le logo de chaque service devant son nom.
 * @property {'sm' | 'md' | 'lg'} dotSize Taille globale des pastilles d'état.
 * @property {boolean} frameLinks Les liens de service s'ouvrent dans la page plutôt qu'un onglet.
 * @property {boolean} nodeStacked Le CPU et la RAM des cartes Hyperviseur l'un sous l'autre.
 * @property {boolean} smallCards Une carte peut être plus petite que son contenu, qui défile alors.
 * @property {boolean} headerWeather La météo sur la ligne de la date, sous l'horloge.
 * @property {boolean} showRefresh Le rythme de chaque carte, à côté de son titre (sinon, au survol).
 * @property {boolean} greeting Au chargement, une salutation à la place du titre, quelques secondes.
 * @property {string} greetingName Le nom de la salutation ; vide : « choom ».
 * @property {string} netrunner Le pseudo affiché derrière « netrunner: » dans l'en-tête ; vide : « choom ».
 * @property {'off' | 'duckduckgo' | 'google' | 'qwant' | 'startpage' | 'brave'} webSearch Le moteur de la recherche web du champ de l'en-tête.
 * @property {'status' | 'config' | 'name' | 'custom'} serviceSort
 * @property {'fast' | 'normal' | 'eco'} refreshRate
 * @property {'bars' | 'chart'} metricStyle
 * @property {'ring' | 'beat' | 'scope' | 'ridges'} cpuView La vue du CPU des cartes Hyperviseur.
 * @property {'ring' | 'level' | 'matrix'} ramView La vue de la RAM des cartes Hyperviseur.
 * @property {'segments' | 'neon'} gaugeStyle
 * @property {boolean} cameras
 * @property {boolean} alertEcg
 * @property {boolean} alertEdges
 * @property {boolean} alertBeacon
 * @property {boolean} alertBreach
 * @property {boolean} alertSlow
 * @property {boolean} alertSound
 * @property {boolean} uiSound
 */

/** @type {Appearance} */
export const DEFAULTS = {
	theme: 'signature',
	accent: '#e86bff',
	second: '',
	background: 'retro',
	wallpaper: '',
	cards: 'holo',
	// Sous 85 %, les libellés passent sous 4.5:1 là où le soleil rétro est le plus clair.
	cardOpacity: 85,
	cardEdge: 1,
	cardEdgeColor: 'line',
	cardFrame: 'simple',
	cardTitle: 'classic',
	scanlines: 0,
	glowLevel: 100,
	scale: 100,
	artifacts: 50,
	logoGlitch: 50,
	titleSeconds: 12,
	badgeSeconds: 4,
	decodeMs: 900,
	tickerSpeed: 'normal',
	cometSpeed: 'normal',
	trafficRange: '24h',
	terminalHide: '',
	effects: 'permanent',
	ticker: true,
	lightMode: false,
	animations: true,
	glitches: true,
	glow: true,
	servicesXl: false,
	serviceSize: 'sm',
	serviceGroupBy: true,
	serviceCompactPods: true,
	serviceUsage: false,
	serviceUsageBar: true,
	serviceLogos: true,
	dotSize: 'md',
	frameLinks: false,
	smallCards: false,
	headerWeather: false,
	showRefresh: false,
	greeting: true,
	greetingName: '',
	netrunner: '',
	webSearch: 'off',
	nodeStacked: false,
	serviceSort: 'status',
	refreshRate: 'normal',
	metricStyle: 'bars',
	cpuView: 'ring',
	ramView: 'ring',
	gaugeStyle: 'segments',
	cameras: true,
	alertEcg: true,
	alertEdges: true,
	alertBeacon: false,
	alertBreach: false,
	alertSlow: false,
	alertSound: false,
	uiSound: false
};

/** @type {Record<string, string[]>} */
export const CHOICES = {
	theme: [...Object.keys(THEMES), CUSTOM_THEME],
	background: ['oled', 'crt', 'neon', 'retro', 'custom'],
	cards: ['holo', 'glass'],
	cardEdgeColor: ['line', 'accent', 'second'],
	cardFrame: ['simple', 'bezel'],
	cardTitle: ['classic', 'placed', 'straddle', 'engraved', 'tab'],
	trafficRange: ['1h', '12h', '24h', '1w', '1m', '1y'],
	serviceSort: ['status', 'config', 'name', 'custom'],
	serviceSize: ['sm', 'md', 'lg'],
	refreshRate: ['fast', 'normal', 'eco'],
	metricStyle: ['bars', 'chart'],
	cpuView: ['ring', 'beat', 'scope', 'ridges'],
	ramView: ['ring', 'level', 'matrix'],
	gaugeStyle: ['segments', 'neon'],
	dotSize: ['sm', 'md', 'lg'],
	effects: ['permanent', 'state'],
	tickerSpeed: ['slow', 'normal', 'fast'],
	cometSpeed: ['slow', 'normal', 'fast', 'off'],
	webSearch: ['off', 'duckduckgo', 'google', 'qwant', 'startpage', 'brave']
};

/** @type {Record<string, [number, number]>} */
export const RANGES = {
	cardOpacity: [30, 100],
	cardEdge: [1, 4],
	scanlines: [0, 100],
	glowLevel: [10, 200],
	scale: [80, 130],
	artifacts: [0, 100],
	logoGlitch: [0, 100],
	titleSeconds: [4, 120],
	badgeSeconds: [0, 30],
	decodeMs: [0, 3000]
};

/** Options en texte libre, et ce qu'elles acceptent. @type {Record<string, (raw: string) => boolean>} */
export const PATTERNS = {
	terminalHide: (raw) => /^[\p{L},]*$/u.test(raw),
	wallpaper: (raw) => raw === '' || isWallpaperChoice(raw),
	accent: (raw) => isReadableColor(raw),
	second: (raw) => raw === '' || isReadableColor(raw)
};

/** Ce que le mode léger impose : tout ce qui bouge ou se recompose. Les données continuent d'arriver. */
export const LIGHT_FORCED = {
	animations: false,
	glitches: false,
	glow: false,
	background: 'oled',
	scanlines: 0
};

/**
 * L'apparence à l'écran. Les réglages eux-mêmes ne changent pas : quitter le mode léger les retrouve.
 * @param {Appearance} appearance
 * @returns {Appearance}
 */
export function appliedAppearance(appearance) {
	return appearance.lightMode
		? /** @type {Appearance} */ ({ ...appearance, ...LIGHT_FORCED })
		: appearance;
}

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
		} else if (key in PATTERNS) {
			if (PATTERNS[key](raw)) result[key] = raw;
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
 * Opacité réelle d'une carte de verre pour un réglage entre 0 et 1. Le verre reste plus léger que le
 * réglage sur presque toute la course (80 %), puis rattrape le plein en haut : 90 % → 0,78 ;
 * 95 % → 0,87 ; 98 % → 0,94 ; 100 % → opaque. Sans ce rattrapage, 95 % donnait 0,76 et 100 % sautait
 * d'un coup au plein.
 * @param {number} opacity
 */
export const glassAlpha = (opacity) => 0.8 * opacity + 0.2 * opacity ** 12;

/**
 * Variables CSS des cartes : noir pur sur fond OLED, sinon holo net ou verre flouté ; puis leur trait.
 * @param {Appearance} appearance
 */
export function cardVars(appearance) {
	return `${cardFill(appearance)};${edgeVars(appearance)}`;
}

/** @param {Appearance} appearance */
function cardFill({ background, cards, cardOpacity }) {
	const opacity = cardOpacity / 100;
	if (background === 'oled') return '--card-bg:#000;--card-blur:none';
	// À 100 %, plus aucune transparence : le fond ne traverse plus les cartes, et le flou n'a plus rien à flouter.
	if (opacity >= 1) return `--card-bg:${cards === 'glass' ? '#0e0c1a' : '#000'};--card-blur:none`;
	if (cards === 'glass') {
		return `--card-bg:rgba(14,12,26,${glassAlpha(opacity).toFixed(2)});--card-blur:blur(14px) saturate(160%)`;
	}
	return `--card-bg:rgba(0,0,0,${opacity});--card-blur:none`;
}

/** Couleur du trait selon le réglage ; le gris n'en pose pas, pour que l'accent d'une carte touchée passe. */
const EDGE_COLORS = { line: '', accent: 'var(--acc)', second: 'var(--sec)' };

/** @param {Appearance} appearance */
function edgeVars({ cardEdge, cardEdgeColor }) {
	const color = EDGE_COLORS[cardEdgeColor] ?? '';
	return `--edge-w:${cardEdge}px${color ? `;--edge-c:${color}` : ''}`;
}

/** Multiplie la durée d'une animation qui défile : plus lent, elle dure plus longtemps. @type {Record<string, number>} */
const PACES = { slow: 1.6, normal: 1, fast: 0.6 };

/**
 * Variables CSS du rythme des animations qui défilent.
 * @param {Appearance} appearance
 */
export function paceVars({ tickerSpeed, cometSpeed }) {
	const pace = `--ticker-pace:${PACES[tickerSpeed] ?? 1};--comet-pace:${PACES[cometSpeed] ?? 1}`;
	// Retirée, la comète n'est plus affichée : ses animations ne tournent plus du tout.
	return cometSpeed === 'off' ? `${pace};--comet-display:none` : pace;
}

/** Multiplie l'intervalle de chaque carte. @type {Record<string, number>} */
const REFRESH_FACTORS = { fast: 0.5, normal: 1, eco: 3 };

/**
 * Intervalle réel d'une carte, en secondes, selon le réglage Rafraîchissement.
 * @param {number} seconds
 * @param {string} [rate]
 */
export function scaleRefresh(seconds, rate = 'normal') {
	return Math.max(1, seconds * (REFRESH_FACTORS[rate] ?? 1));
}
