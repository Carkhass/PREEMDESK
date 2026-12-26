import { t } from '#lib/i18n/t.js';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CONFIG_DIR } from '#lib/config/load.server.js';
import { createArchive } from './archive.js';

/** Les historiques vivent à côté de la config, dans le volume `/data` de Docker, jamais dans l'image. */
export const HISTORY_DIR = resolve(process.env.PREEMDESK_HISTORY ?? join(CONFIG_DIR, 'history'));
/** Les mesures gardées pour une machine ; une autre cible (la latence) déclare les siennes. */
const MEASURES = ['cpu', 'ram'];
/** Deux relevés par minute : la moyenne de la minute ne dépend pas d'un seul instant. */
const SAMPLE_MS = 30000;
/** Le disque n'est écrit que toutes les 5 minutes : un arrêt brutal en perd au plus autant. */
const SAVE_EVERY = 10;

/**
 * @typedef {{ id: string, measures?: string[], sample: () => Promise<Record<string, number | null> | null> }} Target
 * Une cible à relever : son identifiant (celui de la carte Ressources pour une machine), ses mesures
 * (cpu et ram par défaut) et sa lecture. Une lecture qui rend `null` n'ajoute rien : l'onduleur tient
 * son historique lui-même, sa cible ne sert qu'à le lire page fermée.
 */

/**
 * Sur `globalThis` : le rechargement à chaud de Vite ne doit ni lancer deux relevés, ni perdre les
 * historiques en mémoire.
 * @type {{
 *   __preemdeskHistory?: {
 *     archives: Map<string, import('./archive.js').Archive>,
 *     targets: () => Target[],
 *     timer?: ReturnType<typeof setInterval>,
 *     ticks: number,
 *     warned: boolean,
 *     failing?: Map<string, string>
 *   }
 * }}
 */
const holder = /** @type {any} */ (globalThis);

function store() {
	holder.__preemdeskHistory ??= {
		archives: new Map(),
		targets: () => [],
		ticks: 0,
		warned: false
	};
	return holder.__preemdeskHistory;
}

/** Un fichier par machine : `unraid.json`, `proxmox_101.json`. @param {string} id */
const fileOf = (id) => join(HISTORY_DIR, `${id.replaceAll('/', '_')}.json`);

/**
 * L'historique d'une cible, relu de son fichier la première fois.
 * @param {string} id
 * @param {string[]} [measures]
 */
export function archiveOf(id, measures = MEASURES) {
	const { archives } = store();
	let archive = archives.get(id);
	if (!archive) {
		/** @type {unknown} */
		let saved;
		try {
			saved = JSON.parse(readFileSync(fileOf(id), 'utf8'));
		} catch {
			saved = undefined;
		}
		archive = createArchive(measures, saved);
		archives.set(id, archive);
	}
	return archive;
}

/** Écrit les historiques qui ont changé, chacun d'un coup : un fichier n'est jamais à moitié écrit. */
export function saveHistory() {
	const state = store();
	for (const [id, archive] of state.archives) {
		if (!archive.dirty) continue;
		const file = fileOf(id);
		try {
			mkdirSync(HISTORY_DIR, { recursive: true });
			writeFileSync(`${file}.tmp`, JSON.stringify(archive.toJSON()));
			renameSync(`${file}.tmp`, file);
			archive.saved();
		} catch (error) {
			// Une fois suffit : l'historique continue en mémoire, et le journal ne déborde pas.
			if (!state.warned) {
				console.error(
					t('[preemdesk] historique : écriture impossible dans {HISTORY_DIR} ({error})', {
						HISTORY_DIR,
						error: error instanceof Error ? error.message : error
					})
				);
			}
			state.warned = true;
		}
	}
}

/**
 * Lance le relevé de fond, une seule fois : il tourne même quand aucun navigateur n'est ouvert, sinon
 * l'historique aurait les trous de l'écran éteint. La liste des machines est relue à chaque relevé :
 * elle suit la config sans relancer la minuterie.
 * @param {() => Target[]} targets
 */
export function startRecorder(targets) {
	const state = store();
	state.targets = targets;
	if (state.timer) return;

	async function tick() {
		const now = Math.floor(Date.now() / 1000);
		// Les cibles dont le relevé échoue, et pourquoi ; créée ici aussi pour un état d'avant (dev, HMR).
		const failing = (state.failing ??= new Map());
		/** @type {Target[]} */
		let list = [];
		try {
			list = state.targets();
		} catch {
			list = [];
		}
		await Promise.all(
			list.map(async (target) => {
				const values = await target.sample().catch((error) => {
					// Une ligne au journal quand un relevé tombe, et une quand il reprend : un trou dit sa cause.
					const message = error instanceof Error ? error.message : String(error);
					if (failing.get(target.id) !== message) {
						console.warn(
							t('[preemdesk] historique {id} : relevé impossible ({message})', {
								id: target.id,
								message
							})
						);
					}
					failing.set(target.id, message);
					return null;
				});
				if (!values) return;
				if (failing.delete(target.id)) {
					console.warn(t('[preemdesk] historique {id} : relevé repris', { id: target.id }));
				}
				archiveOf(target.id, target.measures).add(now, values);
			})
		);
		state.ticks += 1;
		if (state.ticks % SAVE_EVERY === 0) saveHistory();
	}

	tick();
	state.timer = setInterval(tick, SAMPLE_MS);
	state.timer.unref?.();
	// adapter-node prévient avant de s'arrêter (docker stop) : les dernières minutes sont gardées.
	process.once(/** @type {any} */ ('sveltekit:shutdown'), saveHistory);
}
