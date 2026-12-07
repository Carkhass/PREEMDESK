import { t } from '#lib/i18n/t.js';

/**
 * Les préréglages du panneau : ils règlent le mouvement, les effets et l'en-tête, jamais les couleurs, le
 * fond ni les cartes, qui restent les choix de chacun. Tous nomment les mêmes clés : un seul peut
 * correspondre à la fois, sinon le panneau dit « personnalisé ». Deux ambiances à soi (`ambiances:` du YAML)
 * s'y ajoutent, enregistrées depuis le panneau. Nom et texte se lisent à l'usage, dans la langue de l'interface.
 * @type {{ id: string, name: string, text: string, values: Partial<import('./appearance.js').Appearance> }[]}
 */
export const PRESETS = [
	{
		id: 'calm',
		get name() {
			return t('CALME');
		},
		get text() {
			return t('Sans glitch ni décodage, halo doux et logo animé uniquement en cas d’incident.');
		},
		values: {
			glitches: false,
			glow: true,
			glowLevel: 60,
			effects: 'state',
			artifacts: 0,
			logoGlitch: 0,
			decodeMs: 0,
			scanlines: 0,
			cometSpeed: 'slow',
			tickerSpeed: 'slow',
			greeting: true
		}
	},
	{
		id: 'standard',
		name: 'STANDARD',
		get text() {
			return t('Les réglages d’origine de Preemdesk.');
		},
		values: {
			glitches: true,
			glow: true,
			glowLevel: 100,
			effects: 'permanent',
			artifacts: 50,
			logoGlitch: 50,
			decodeMs: 900,
			scanlines: 0,
			cometSpeed: 'normal',
			tickerSpeed: 'normal',
			greeting: true
		}
	},
	{
		id: 'kiosk',
		get name() {
			return t('KIOSQUE');
		},
		get text() {
			return t(
				'Pensé pour un écran mural : aucun effet brusque, pas de salutation, bandeau lent.'
			);
		},
		values: {
			glitches: false,
			glow: true,
			glowLevel: 80,
			effects: 'state',
			artifacts: 0,
			logoGlitch: 0,
			decodeMs: 0,
			scanlines: 0,
			cometSpeed: 'normal',
			tickerSpeed: 'slow',
			greeting: false
		}
	}
];

/** Les clés qu'une ambiance règle, les mêmes pour toutes. */
export const PRESET_KEYS = /** @type {(keyof import('./appearance.js').Appearance)[]} */ (
	Object.keys(PRESETS[0].values)
);

/** Combien d'ambiances à soi le YAML garde. */
export const MAX_AMBIANCES = 2;

/**
 * Les préréglages, puis les ambiances à soi, sous la même forme.
 * @param {{ name: string, values: Record<string, unknown> }[]} [ambiances]
 * @returns {{ id: string, name: string, text: string, values: Record<string, unknown> }[]}
 */
export const allPresets = (ambiances = []) => [
	...PRESETS,
	...ambiances.map(({ name, values }, index) => ({
		id: `own-${index}`,
		name,
		text: t('Ambiance personnalisée, enregistrée depuis ce panneau.'),
		values
	}))
];

/**
 * Le préréglage que les réglages suivent exactement, ou rien.
 * @param {Record<string, unknown>} appearance
 * @param {{ name: string, values: Record<string, unknown> }[]} [ambiances]
 */
export const presetOf = (appearance, ambiances) =>
	allPresets(ambiances).find((preset) =>
		Object.entries(preset.values).every(([key, value]) => appearance[key] === value)
	) ?? null;

/**
 * Les ambiances à soi une fois l'actuelle enregistrée à la place `slot` : seules les clés d'une ambiance.
 * @param {{ name: string, values: Record<string, unknown> }[]} ambiances
 * @param {number} slot
 * @param {Record<string, unknown>} appearance
 */
export function keepAmbiance(ambiances, slot, appearance) {
	const values = Object.fromEntries(PRESET_KEYS.map((key) => [key, appearance[key]]));
	const next = ambiances.slice(0, MAX_AMBIANCES);
	const at = Math.min(slot, next.length);
	next[at] = { name: next[at]?.name ?? `PERSO ${at + 1}`, values };
	return next;
}
