/**
 * Les préréglages du panneau : ils règlent le mouvement, les effets et l'en-tête, jamais les couleurs, le
 * fond ni les cartes, qui restent les choix de chacun. Tous nomment les mêmes clés : un seul peut
 * correspondre à la fois, sinon le panneau dit « personnalisé ».
 * @type {{ id: string, name: string, text: string, values: Partial<import('./appearance.js').Appearance> }[]}
 */
export const PRESETS = [
	{
		id: 'calm',
		name: 'CALME',
		text: 'Ni glitch ni décodage, halo doux, logo qui ne s’anime que sur incident.',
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
		text: 'Les réglages d’origine de Preemdesk.',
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
		id: 'demo',
		name: 'DÉMO',
		text: 'Pour montrer son homelab : halo fort, scanlines, logo agité, comètes rapides.',
		values: {
			glitches: true,
			glow: true,
			glowLevel: 150,
			effects: 'permanent',
			artifacts: 70,
			logoGlitch: 70,
			decodeMs: 1400,
			scanlines: 25,
			cometSpeed: 'fast',
			tickerSpeed: 'normal',
			greeting: true
		}
	},
	{
		id: 'kiosk',
		name: 'KIOSQUE',
		text: 'Un écran mural qu’on lit de loin : rien ne saute, pas de salutation, bandeau lent.',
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

/**
 * Le préréglage que les réglages suivent exactement, ou rien.
 * @param {Record<string, unknown>} appearance
 */
export const presetOf = (appearance) =>
	PRESETS.find((preset) =>
		Object.entries(preset.values).every(([key, value]) => appearance[key] === value)
	) ?? null;
