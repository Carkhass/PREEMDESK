import { cardSource, parseDataKey } from '#lib/config/instances.js';
import { SOURCES } from '#lib/sources/index.js';

/** Les socles par hôte qui ne sont pas une machine : les cartes qui mêlent leurs sources, puis celles d'un service introuvable. */
export const SHARED_HOST = 'TRANSVERSAL';
export const UNKNOWN_HOST = 'AILLEURS';

const compact = (/** @type {string} */ text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * La machine qui porte une carte, pour les socles par HÔTE : celle de la tuile de sa source (l'invité ou l'hôte
 * Proxmox, `hosts` de la carte Services), sinon la source elle-même quand c'est une machine (Unraid, Glances…).
 * Une carte sans source unique est TRANSVERSAL ; un service qu'on ne sait pas placer, AILLEURS.
 * @param {{ type: string, dataKey: string }} slot
 * @param {{ instances?: { name: string, kind: string }[], hosts?: Record<string, string> }} known
 *   `hosts` : nom de tuile → machine qui la porte.
 * @returns {string}
 */
export function hostOfCard(slot, { instances = [], hosts = {} }) {
	const { sources } = parseDataKey(slot.dataKey);
	const list = sources.length
		? sources
		: [cardSource({ type: slot.type }, instances)].filter(Boolean);
	if (list.length !== 1) return SHARED_HOST;
	const name = /** @type {string} */ (list[0]);
	const kind = instances.find((instance) => instance.name === name)?.kind ?? name;
	const source = SOURCES.find((candidate) => candidate.id === kind);
	const byTile = new Map(Object.entries(hosts).map(([tile, machine]) => [compact(tile), machine]));
	const machine = byTile.get(compact(name)) ?? byTile.get(compact(source?.name ?? ''));
	if (machine) return machine.toUpperCase();
	return source?.cards?.includes('node') ? name.toUpperCase() : UNKNOWN_HOST;
}
