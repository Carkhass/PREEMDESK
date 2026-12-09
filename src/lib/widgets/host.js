import { cardSource, parseDataKey } from '#lib/config/instances.js';
import { t } from '#lib/i18n/t.js';
import { SOURCES } from '#lib/sources/index.js';
import { CARD_CATEGORIES } from '#lib/widgets/types.js';

/**
 * Le socle d'une carte qu'aucune machine ne porte (plusieurs sources, aucune, un service qu'on ne sait pas placer) :
 * sa rubrique, le réseau avec ce qui y donne accès, la maison avec les médias.
 * @type {Record<string, string>}
 */
const FAMILY_SOCLES = {
	network: 'RÉSEAU & ACCÈS',
	media: 'MAISON & MÉDIAS',
	home: 'MAISON & MÉDIAS'
};

const compact = (/** @type {string} */ text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Le socle d'une carte, pour les socles par HÔTE : la machine de la tuile de sa source (l'invité ou l'hôte
 * Proxmox, `hosts` de la carte Services) avec son genre (`machines`), sinon la source elle-même quand c'est une
 * machine (Unraid, Glances…), sinon sa rubrique.
 * @param {{ type: string, dataKey: string }} slot
 * @param {{
 *   instances?: { name: string, kind: string }[],
 *   hosts?: Record<string, string>,
 *   machines?: Record<string, string>,
 *   category?: string
 * }} known `hosts` : nom de tuile → machine qui la porte ; `machines` : machine → son genre (« LXC · DOCKER ») ;
 *   `category` : la rubrique de la carte (`meta.category`).
 * @returns {{ name: string, badge: string, machine: boolean }}
 */
export function hostOfCard(
	slot,
	{ instances = [], hosts = {}, machines = {}, category = 'tools' }
) {
	const { sources } = parseDataKey(slot.dataKey);
	const list = sources.length
		? sources
		: [cardSource({ type: slot.type }, instances)].filter(Boolean);
	if (list.length === 1) {
		const name = /** @type {string} */ (list[0]);
		const kind = instances.find((instance) => instance.name === name)?.kind ?? name;
		const source = SOURCES.find((candidate) => candidate.id === kind);
		const byTile = new Map(
			Object.entries(hosts).map(([tile, machine]) => [compact(tile), machine])
		);
		const machine = byTile.get(compact(name)) ?? byTile.get(compact(source?.name ?? ''));
		if (machine)
			return { name: machine.toUpperCase(), badge: machines[machine] ?? '', machine: true };
		if (source?.cards?.includes('node')) {
			const badge = (source.name ?? kind).toUpperCase();
			return {
				name: name.toUpperCase(),
				badge: compact(badge) === compact(name) ? '' : badge,
				machine: true
			};
		}
	}
	return {
		name: FAMILY_SOCLES[category]
			? t(FAMILY_SOCLES[category])
			: (CARD_CATEGORIES.find((candidate) => candidate.id === category)?.label ??
				category.toUpperCase()),
		badge: '',
		machine: false
	};
}
