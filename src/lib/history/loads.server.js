import { t } from '#lib/i18n/t.js';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HISTORY_DIR } from './recorder.server.js';

/**
 * Les derniers relevés de charge du CPU de chaque machine, cœur par cœur, ou le total seul : les crêtes de
 * la carte Hyperviseur en repartent au chargement de la page au lieu de repartir vides. Les cartes les
 * nourrissent, et le relevé de fond page fermée ; ils sont gardés dans le volume à l'arrêt.
 */

/** Autant de relevés que les crêtes en montrent (`SAMPLES` de `Ridges.svelte`). */
const KEEP = 36;
/** Au-delà, un relevé ne dit plus rien du moment. */
const KEEP_MS = 30 * 60000;
/** Le relevé de fond ne s'ajoute que si aucune carte n'a lu la machine depuis : il ne double pas la page. */
const FILL_GAP_MS = 20000;
/** Deux cartes de la même machine à la fois : la seconde lecture remplace la première. */
const SAME_MS = 1000;
const FILE = join(HISTORY_DIR, 'core-loads.json');

/** @typedef {{ at: number, loads: number[] }} LoadPoint */

/** @param {unknown} value @returns {value is number} */
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/** @param {any} point @returns {point is LoadPoint} */
const isPoint = (point) =>
	isNumber(point?.at) &&
	Array.isArray(point.loads) &&
	point.loads.length > 0 &&
	point.loads.every(isNumber);

/**
 * La mémoire de toutes les machines, à partir de ce qu'elle a écrit la dernière fois.
 * @param {unknown} [saved] Ce que `toJSON` a rendu, relu du disque : ce qui n'a pas la bonne forme est ignoré.
 */
export function createLoadMemory(saved) {
	/** @type {Map<string, LoadPoint[]>} */
	const lists = new Map();
	if (saved && typeof saved === 'object') {
		for (const [name, points] of Object.entries(saved)) {
			const valid = Array.isArray(points) ? points.filter(isPoint).slice(-KEEP) : [];
			if (valid.length) lists.set(name, valid);
		}
	}
	let dirty = false;

	/** @param {LoadPoint[]} list @param {number} now */
	const recent = (list, now) => list.filter((point) => now - point.at <= KEEP_MS);

	return {
		/**
		 * Ajoute un relevé et rend les derniers, du plus ancien au plus récent.
		 * @param {string} name La source.
		 * @param {number} at
		 * @param {(number | null | undefined)[]} loads En %, un par cœur, ou le total seul.
		 * @param {{ fill?: boolean }} [how] `fill` : le relevé de fond.
		 * @returns {LoadPoint[]}
		 */
		add(name, at, loads, { fill = false } = {}) {
			let list = lists.get(name) ?? [];
			const last = list.at(-1);
			if (!loads.length || !loads.every(isNumber)) return recent(list, at);
			if (fill && last && at - last.at < FILL_GAP_MS) return recent(list, at);
			// Un autre nombre de cœurs (une autre machine sous ce nom) : les relevés d'avant ne se lisent plus.
			if (last && last.loads.length !== loads.length) list = [];
			const point = { at, loads: loads.map(Math.round) };
			list =
				list.length && at - list[list.length - 1].at < SAME_MS
					? [...list.slice(0, -1), point]
					: [...list, point];
			list = list.slice(-KEEP);
			lists.set(name, list);
			dirty = true;
			return recent(list, at);
		},
		get dirty() {
			return dirty;
		},
		saved() {
			dirty = false;
		},
		/** Retire les relevés expirés et les machines devenues vides. @param {number} [now] */
		prune(now = Date.now()) {
			for (const [name, list] of lists) {
				const kept = recent(list, now);
				if (kept.length) lists.set(name, kept);
				else lists.delete(name);
			}
		},
		toJSON() {
			return Object.fromEntries(lists);
		}
	};
}

/** @type {{ __preemdeskLoads?: ReturnType<typeof createLoadMemory> }} */
const holder = /** @type {any} */ (globalThis);

/** Relue du disque la première fois ; sur `globalThis`, elle survit au rechargement à chaud de Vite. */
function memory() {
	if (!holder.__preemdeskLoads) {
		/** @type {unknown} */
		let saved;
		try {
			saved = JSON.parse(readFileSync(FILE, 'utf8'));
		} catch {
			saved = undefined;
		}
		holder.__preemdeskLoads = createLoadMemory(saved);
		// adapter-node prévient avant de s'arrêter (docker stop) : les crêtes repartent de là après une mise à jour.
		process.once(/** @type {any} */ ('sveltekit:shutdown'), saveLoads);
	}
	return holder.__preemdeskLoads;
}

/**
 * Garde la charge que vient de lire une source et rend ses derniers relevés.
 * @param {string} name
 * @param {(number | null | undefined)[]} loads
 * @param {{ fill?: boolean }} [how]
 */
export function keepLoads(name, loads, how) {
	return memory().add(name, Date.now(), loads, how);
}

/** Écrit la mémoire d'un coup, si elle a changé : un fichier n'est jamais à moitié écrit. */
export function saveLoads() {
	const loads = memory();
	if (!loads.dirty) return;
	loads.prune();
	try {
		mkdirSync(HISTORY_DIR, { recursive: true });
		writeFileSync(`${FILE}.tmp`, JSON.stringify(loads));
		renameSync(`${FILE}.tmp`, FILE);
		loads.saved();
	} catch (error) {
		console.error(
			t('[preemdesk] crêtes : écriture impossible dans {HISTORY_DIR} ({error})', {
				HISTORY_DIR,
				error: error instanceof Error ? error.message : error
			})
		);
	}
}
