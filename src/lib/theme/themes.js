/**
 * @typedef {object} Theme
 * @property {string} acc Accent.
 * @property {string} sec Secondaire.
 * @property {[string, string, string] | null} stops Dégradé de l'accent, ou uni.
 * @property {string} [grid] Couleur imposée à la grille du fond néon.
 * @property {boolean} [sky] Ciel rose derrière la grille néon.
 * @property {{ sun: [string, string, string], sky1: string, sky2: string, grid: string }} retro
 */

/** @type {Record<string, Theme>} */
export const THEMES = {
	jaune: {
		acc: '#fcee0a',
		sec: '#3ad6e0',
		stops: null,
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
		retro: {
			sun: ['#3ad6e0', '#9a6cff', '#ff2a8a'],
			sky1: '#08143a',
			sky2: '#3a1a6a',
			grid: '#3ad6e0'
		}
	},
	rose: {
		acc: '#ff2a8a',
		sec: '#3ad6e0',
		stops: null,
		retro: {
			sun: ['#fcee0a', '#ff8a1f', '#ff2a8a'],
			sky1: '#2a0636',
			sky2: '#8a1350',
			grid: '#ff2a8a'
		}
	},
	signature: {
		acc: '#9a6cff',
		sec: '#3ad6e0',
		stops: ['#3ad6e0', '#9a6cff', '#ff2a8a'],
		retro: {
			sun: ['#3ad6e0', '#9a6cff', '#ff2a8a'],
			sky1: '#140a3a',
			sky2: '#5a1a6a',
			grid: '#9a6cff'
		}
	},
	synthwave: {
		acc: '#ee227d',
		sec: '#30c0b7',
		stops: ['#fd8083', '#ee227d', '#30c0b7'],
		grid: '#30c0b7',
		sky: true,
		retro: {
			sun: ['#ffd36e', '#fd8083', '#ee227d'],
			sky1: '#2a0640',
			sky2: '#8a1f6a',
			grid: '#30c0b7'
		}
	}
};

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
 * @param {string} name
 */
export function themeVars(name) {
	const theme = THEMES[name] ?? THEMES.signature;
	return `--acc:${theme.acc};--sec:${theme.sec};--acc-fill:${accentFill(theme)}`;
}

/**
 * Générateur pseudo-aléatoire à graine fixe : serveur et client tirent les mêmes
 * valeurs, le fond ne change donc pas à l'hydratation.
 * @param {number} seed
 */
function seeded(seed) {
	let state = seed;
	return () => {
		state = (state * 9301 + 49297) % 233280;
		return state / 233280;
	};
}

/**
 * Étoiles du fond rétro, sous forme de `box-shadow`.
 * @param {number} [count]
 */
export function retroStars(count = 46) {
	const rnd = seeded(3);
	return Array.from({ length: count }, () => {
		const x = (rnd() * 100).toFixed(1);
		const y = (rnd() * 46).toFixed(1);
		const spread = rnd() > 0.8 ? '1px' : '0';
		const alpha = (0.35 + rnd() * 0.6).toFixed(2);
		return `${x}vw ${y}vh 0 ${spread} rgba(255,255,255,${alpha})`;
	}).join(', ');
}

/**
 * Immeubles de l'horizon « ville », plus hauts au centre (repère 1000 × 160).
 * @returns {{ x: number, y: number, w: number, h: number }[]}
 */
export function retroCity() {
	const rnd = seeded(11);
	const city = [];
	let x = 0;
	while (x < 1000) {
		const w = 18 + Math.round(rnd() * 34);
		const central = Math.abs(x + w / 2 - 500) < 170;
		const h = Math.round((central ? 70 : 30) + rnd() * (central ? 85 : 70));
		city.push({ x, y: 160 - h, w, h });
		x += w + Math.round(rnd() * 6);
	}
	return city;
}
