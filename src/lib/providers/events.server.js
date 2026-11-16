import { diffEvents } from './events.js';

const TICK_MS = 15000;
// Assez large pour qu'une source masquée ne vide pas le journal des autres.
const MAX_LINES = 200;

/**
 * Journal partagé par tous les navigateurs ouverts. Sur `globalThis` : le rechargement à chaud
 * de Vite ne doit pas lancer plusieurs relevés.
 * @type {{
 *   __preemdeskEvents?: {
 *     lines: { at: number, kind: string, text: string }[],
 *     listeners: Set<(lines: any[]) => void>,
 *     timer?: ReturnType<typeof setInterval>,
 *     snapshot: import('./events.js').Snapshot | null,
 *     revision: number,
 *     ready: Promise<void>
 *   }
 * }}
 */
const holder = /** @type {any} */ (globalThis);

function store() {
	holder.__preemdeskEvents ??= {
		lines: [],
		listeners: new Set(),
		snapshot: null,
		revision: -1,
		ready: Promise.resolve()
	};
	return holder.__preemdeskEvents;
}

/**
 * Lance le relevé périodique, une seule fois par version de la config.
 * @param {() => Promise<import('./events.js').Snapshot>} collect
 * @param {number} revision
 */
export function startEvents(collect, revision) {
	const state = store();
	if (state.revision === revision && state.timer) return state.ready;

	clearInterval(state.timer);
	state.revision = revision;

	async function tick() {
		try {
			const { lines, snapshot } = diffEvents(state.snapshot, await collect());
			state.snapshot = snapshot;
			if (!lines.length) return;
			// L'heure en millisecondes : le navigateur l'affiche dans son fuseau, pas dans celui du conteneur.
			const stamped = lines.map(({ time, ...line }) => ({
				...line,
				at: time ? time * 1000 : Date.now()
			}));
			state.lines = [...state.lines, ...stamped].slice(-MAX_LINES);
			for (const listener of state.listeners) listener(stamped);
		} catch (error) {
			console.error(`[preemdesk] journal : ${error instanceof Error ? error.message : error}`);
		}
	}

	state.ready = tick();
	state.timer = setInterval(tick, TICK_MS);
	state.timer.unref?.();
	return state.ready;
}

export const eventLines = () => store().lines;

/**
 * Ajoute une ligne au journal tout de suite, sans attendre le prochain relevé : ce que fait le terminal
 * (déverrouillage, sessions ouvertes et fermées) s'y lit au moment où ça arrive.
 * @param {string} kind
 * @param {string} text
 */
export function announce(kind, text) {
	const state = store();
	const line = { kind, text, at: Date.now() };
	state.lines = [...state.lines, line].slice(-MAX_LINES);
	for (const listener of state.listeners) listener([line]);
}
export const lastSnapshot = () => store().snapshot;

/**
 * @param {(lines: any[]) => void} listener
 * @returns {() => void} Désabonnement.
 */
export function subscribe(listener) {
	const { listeners } = store();
	listeners.add(listener);
	return () => listeners.delete(listener);
}
