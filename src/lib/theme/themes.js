/**
 * @typedef {object} Theme
 * @property {string} acc Accent.
 * @property {string} sec Secondaire.
 * @property {[string, string, string] | null} stops Dégradé de l'accent, ou uni.
 * @property {[string, string]} data Troisième et quatrième couleurs de données, après acc et sec.
 * @property {string} [grid] Couleur imposée à la grille du fond néon.
 * @property {boolean} [sky] Ciel rose derrière la grille néon.
 * @property {{ sun: [string, string, string], sky1: string, sky2: string, grid: string }} retro
 */

import { isReadableColor, oklabDistance } from './color.js';
import { mix } from './retro-scene.js';

/** @type {Record<string, Theme>} */
export const THEMES = {
	jaune: {
		acc: '#fcee0a',
		sec: '#3ad6e0',
		stops: null,
		data: ['#b28dff', '#ff6ec7'],
		retro: {
			sun: ['#fcee0a', '#ff8a1f', '#ff2a8a'],
			sky1: '#2a0a3d',
			sky2: '#7a1f4a',
			grid: '#3ad6e0'
		}
	},
	cyan: {
		acc: '#3ad6e0',
		sec: '#fcee0a',
		stops: null,
		data: ['#b28dff', '#ff6ec7'],
		retro: {
			sun: ['#3ad6e0', '#9a6cff', '#ff2a8a'],
			sky1: '#08143a',
			sky2: '#3a1a6a',
			grid: '#3ad6e0'
		}
	},
	rose: {
		acc: '#ff55a8',
		sec: '#3ad6e0',
		stops: null,
		data: ['#b28dff', '#fcee0a'],
		retro: {
			sun: ['#fcee0a', '#ff8a1f', '#ff2a8a'],
			sky1: '#2a0636',
			sky2: '#8a1350',
			grid: '#ff55a8'
		}
	},
	signature: {
		acc: '#9a6cff',
		sec: '#3ad6e0',
		stops: ['#3ad6e0', '#9a6cff', '#ff55a8'],
		data: ['#ff6ec7', '#fcee0a'],
		retro: {
			sun: ['#3ad6e0', '#9a6cff', '#ff2a8a'],
			sky1: '#140a3a',
			sky2: '#5a1a6a',
			grid: '#9a6cff'
		}
	},
	synthwave: {
		acc: '#ff71ce',
		sec: '#30c0b7',
		stops: ['#ff71ce', '#c77dff', '#30c0b7'],
		data: ['#a98bff', '#e6e9ff'],
		grid: '#30c0b7',
		sky: true,
		retro: {
			sun: ['#ffd36e', '#ff71ce', '#a855f7'],
			sky1: '#1f0640',
			sky2: '#6a1f8a',
			grid: '#30c0b7'
		}
	}
};

/** Le thème fait d'une couleur choisie (`accent`, et `second` au besoin). */
export const CUSTOM_THEME = 'perso';
/** Les couleurs de la maison, d'où se tirent la secondaire et les couleurs de données d'un thème perso. */
const PALETTE = ['#3ad6e0', '#fcee0a', '#ff55a8', '#9a6cff', '#b28dff', '#ff6ec7', '#30c0b7'];

/**
 * Un thème tiré d'une couleur : la secondaire (si elle n'est pas donnée) et les couleurs de données sont
 * celles de la palette qui s'en distinguent le plus ; le fond rétro se teinte de l'accent.
 * @param {string} accent
 * @param {string} [second]
 * @returns {Theme}
 */
export function customTheme(accent, second = '') {
	const gap = (/** @type {string} */ color, /** @type {string[]} */ from) =>
		Math.min(...from.map((other) => oklabDistance(color, other)));
	const far = (/** @type {string[]} */ from) =>
		[...PALETTE].sort((a, b) => gap(b, from) - gap(a, from));
	const sec = isReadableColor(second) ? second : far([accent])[0];
	const [third, fourth] = far([accent, sec]);
	return {
		acc: accent,
		sec,
		// Comme signature et synthwave : l'accent fond vers la secondaire.
		stops: [accent, mix(accent, sec, 0.5), sec],
		data: [third, fourth],
		retro: {
			sun: [accent, mix(accent, '#ff2a8a', 0.5), '#ff2a8a'],
			sky1: mix(accent, '#000000', 0.85),
			sky2: mix(accent, '#2a0a3d', 0.55),
			grid: sec
		}
	};
}

/**
 * Le thème de l'apparence : un des cinq, ou le thème perso (signature si son accent ne se lit pas).
 * @param {{ theme: string, accent?: string, second?: string }} appearance
 * @returns {Theme}
 */
export function themeOf({ theme, accent = '', second = '' }) {
	if (theme === CUSTOM_THEME) {
		return isReadableColor(accent) ? customTheme(accent, second) : THEMES.signature;
	}
	return THEMES[theme] ?? THEMES.signature;
}

/**
 * Remplissage de l'accent : dégradé si le thème en a un, sinon couleur unie.
 * @param {Theme} theme
 */
export function accentFill(theme) {
	if (!theme.stops) return theme.acc;
	const [a, b, c] = theme.stops;
	return `linear-gradient(90deg, ${a}, ${b} 55%, ${c})`;
}

/**
 * Trois teintes de la grille néon, de gauche à droite.
 * @param {Theme} theme
 * @returns {[string, string, string]}
 */
export function neonStops(theme) {
	if (theme.grid) return [theme.grid, theme.grid, theme.grid];
	return theme.stops ?? [theme.acc, theme.acc, theme.acc];
}

/**
 * Variables CSS du thème, posées sur la racine de la page.
 * @param {{ theme: string, accent?: string, second?: string }} appearance
 */
export function themeVars(appearance) {
	const theme = themeOf(appearance);
	const [third, fourth] = theme.data;
	// Le badge du logo : le dégradé de l'accent, et la couleur qui tranche pour son contour décalé.
	const [a, b, c] = theme.stops ?? [theme.acc, theme.acc, theme.acc];
	const edge = theme.stops ? theme.stops[2] : theme.sec;
	return `--acc:${theme.acc};--sec:${theme.sec};--d3:${third};--d4:${fourth};--acc-fill:${accentFill(theme)};--brand-a:${a};--brand-b:${b};--brand-c:${c};--brand-edge:${edge}`;
}
