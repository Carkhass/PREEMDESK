import { t } from '#lib/i18n/t.js';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_DIR } from '#lib/config/load.server.js';
import { setMute } from './mute.js';

/** À côté de la config, dans /data : une sourdine survit à un redémarrage, sans toucher au YAML. */
const PATH = join(CONFIG_DIR, 'mute.json');

/** Sur `globalThis`, comme les autres états : le rechargement à chaud de Vite ne la perd pas. */
const holder = /** @type {{ __preemdeskMutes?: import('./mute.js').Mutes }} */ (globalThis);

/** Les sourdines en cours, lues une fois sur le disque. */
export function currentMutes() {
	if (!holder.__preemdeskMutes) {
		try {
			const read = JSON.parse(readFileSync(PATH, 'utf8'));
			holder.__preemdeskMutes = read && typeof read === 'object' ? read : {};
		} catch {
			holder.__preemdeskMutes = {};
		}
	}
	return /** @type {import('./mute.js').Mutes} */ (holder.__preemdeskMutes);
}

/**
 * Pose ou lève une sourdine, et la retient. Rend `false` si le disque l'a refusée : elle vaut alors
 * jusqu'au prochain redémarrage seulement.
 * @param {string} id Une alerte, ou `*` pour toutes.
 * @param {number | null} until
 */
export function changeMute(id, until) {
	const next = setMute(currentMutes(), id, until, Date.now());
	holder.__preemdeskMutes = next;
	try {
		writeFileSync(`${PATH}.tmp`, JSON.stringify(next));
		renameSync(`${PATH}.tmp`, PATH);
		return true;
	} catch (error) {
		console.error(
			t('[preemdesk] sourdine non écrite ({error})', {
				error: error instanceof Error ? error.message : error
			})
		);
		return false;
	}
}
