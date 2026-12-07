import { t } from '#lib/i18n/t.js';

/**
 * Les vues de la carte Hyperviseur : comment elle montre le CPU et la RAM. Chaque carte a les siennes
 * (`options.cpu`, `options.ram`) ; les anneaux restent le défaut.
 */

export const CPU_VIEWS = /** @type {const} */ ([
	{
		id: 'ring',
		get label() {
			return t('Anneau');
		}
	},
	{
		id: 'beat',
		get label() {
			return t('Battement');
		}
	},
	{
		id: 'scope',
		get label() {
			return t('Oscilloscope');
		}
	},
	{
		id: 'ridges',
		get label() {
			return t('Crêtes');
		}
	}
]);
export const RAM_VIEWS = /** @type {const} */ ([
	{
		id: 'ring',
		get label() {
			return t('Anneau');
		}
	},
	{
		id: 'level',
		get label() {
			return t('Niveau');
		}
	},
	{
		id: 'matrix',
		get label() {
			return t('Matrice');
		}
	}
]);

/** @typedef {typeof CPU_VIEWS[number]['id']} CpuView */
/** @typedef {typeof RAM_VIEWS[number]['id']} RamView */

/**
 * Les vues d'une carte d'après ses options ; une valeur inconnue revient à l'anneau.
 * @param {{ cpu?: unknown, ram?: unknown } | undefined} options
 * @returns {{ cpu: CpuView, ram: RamView }}
 */
export function viewsOf(options) {
	const pick = (/** @type {readonly { id: string }[]} */ views, /** @type {unknown} */ value) =>
		views.some((view) => view.id === value) ? String(value) : 'ring';
	return {
		cpu: /** @type {CpuView} */ (pick(CPU_VIEWS, options?.cpu)),
		ram: /** @type {RamView} */ (pick(RAM_VIEWS, options?.ram))
	};
}

/** Battements par minute au repos, et à pleine charge. */
export const REST_BPM = 40;
export const FULL_BPM = 180;

/**
 * Le rythme du cœur pour une charge, de 0 à 1 : 40 battements par minute au repos, 180 à fond.
 * @param {number} load
 */
export const beatsPerMinute = (load) =>
	REST_BPM + Math.min(1, Math.max(0, load)) * (FULL_BPM - REST_BPM);

/**
 * La hauteur du battement pour une charge, en part de la place : un battement franc au repos, qui
 * monte presque jusqu'en haut à pleine charge.
 * @param {number} load
 */
export const beatHeight = (load) => 0.45 + Math.min(1, Math.max(0, load)) * 0.53;

/**
 * Où en est la couleur, du vert (0, tout va bien) à l'orange (1) : atteint à 90 % de charge.
 * @param {number} load
 */
export const strain = (load) => Math.min(1, Math.max(0, load) / 0.9);
