import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HISTORY_DIR } from '#lib/history/recorder.server.js';

/**
 * Le cluster de chaque source Proxmox à sa dernière lecture réussie, gardé avec les historiques : une panne ou un
 * redémarrage ne change pas l'identité de ses invités.
 * @typedef {import('./cluster.js').ClusterIdentity} ClusterIdentity
 */
const FILE = join(HISTORY_DIR, 'clusters.json');

/** @param {any} value @returns {value is ClusterIdentity | null} */
const isIdentity = (value) =>
	value === null ||
	(typeof value?.name === 'string' &&
		Array.isArray(value.nodes) &&
		value.nodes.every((/** @type {unknown} */ node) => typeof node === 'string'));

/** @type {Map<string, ClusterIdentity | null>} */
let known = new Map();
try {
	known = new Map(
		Object.entries(JSON.parse(readFileSync(FILE, 'utf8'))).filter(([, value]) => isIdentity(value))
	);
} catch {
	// Premier lancement, ou fichier illisible : la première lecture le refait.
}

/** L'adresse compte : une source qui vise une autre machine se relit. @param {{ source: string, url?: string }} item */
const keyOf = (item) => `${item.source} ${item.url}`;

/** @param {{ source: string, url?: string }} item */
export const knownCluster = (item) => known.get(keyOf(item));

/**
 * @param {{ source: string, url?: string }} item
 * @param {ClusterIdentity | null | false | undefined} identity `null` hors cluster, `false` refusée au jeton,
 * `undefined` lecture ratée.
 */
export function rememberCluster(item, identity) {
	const key = keyOf(item);
	if (identity === undefined || (identity === false && known.has(key))) return;
	const value = identity || null;
	if (known.has(key) && JSON.stringify(known.get(key)) === JSON.stringify(value)) return;
	known.set(key, value);
	try {
		mkdirSync(HISTORY_DIR, { recursive: true });
		writeFileSync(`${FILE}.tmp`, JSON.stringify(Object.fromEntries(known)));
		renameSync(`${FILE}.tmp`, FILE);
	} catch {
		// Disque en lecture seule : la mémoire suffit jusqu'au redémarrage, et `saveHistory` le signale déjà.
	}
}
