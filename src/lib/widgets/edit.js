import { normalize } from '#lib/fx/search.js';
import { CARD_CATEGORIES, DEFAULT_TABS } from './types.js';

/**
 * Opérations du mode édition qui ne tiennent pas au plateau lui-même (voir `plateau.js`) : les onglets
 * d'une carte, l'ordre mobile, un desk neuf. Chacune rend une nouvelle valeur, sans toucher à l'ancienne.
 * @typedef {import('./layout.js').SlotConfig} SlotConfig
 * @typedef {{ widgets: SlotConfig[] }} EditableLayout
 */

/** Écart entre deux cases du plateau, en rem : une carte de n cases en couvre n, écarts compris. */
export const GAP_REM = 0.75;

/**
 * Ajoute ou retire un onglet. Une carte à onglets en garde toujours au moins un.
 * @template {EditableLayout} L
 * @param {L} layout
 * @param {number} index
 * @param {string} type
 * @returns {L}
 */
export function toggleTab(layout, index, type) {
	const widget = layout.widgets[index];
	if (!widget) return layout;
	const tabs = widget.tabs ?? DEFAULT_TABS;
	const next = tabs.includes(type) ? tabs.filter((tab) => tab !== type) : [...tabs, type];
	if (!next.length) return layout;
	const widgets = [...layout.widgets];
	widgets[index] = { ...widget, tabs: next };
	return { ...layout, widgets };
}

/**
 * Change la place d'un onglet dans sa carte.
 * @template {EditableLayout} L
 * @param {L} layout
 * @param {number} index
 * @param {string} type
 * @param {-1 | 1} delta
 * @returns {L}
 */
export function moveTab(layout, index, type, delta) {
	const widget = layout.widgets[index];
	if (!widget) return layout;
	const tabs = moveInOrder(widget.tabs ?? DEFAULT_TABS, type, delta);
	const widgets = [...layout.widgets];
	widgets[index] = { ...widget, tabs };
	return { ...layout, widgets };
}

/**
 * Un desk neuf, avec ce qui sert partout : les alertes et le terminal, en colonne à droite. La page le
 * pose aussitôt sur le plateau, à la taille de l'écran (`onPlateau`).
 * @param {string[]} takenIds
 * @param {number} number Numéro à afficher.
 */
export function newDesk(takenIds, number) {
	let rank = number;
	while (takenIds.includes(`desk-${rank}`)) rank += 1;
	return {
		id: `desk-${rank}`,
		name: `DESK ${number}`,
		desktop: {
			columns: ['1fr', '24rem'],
			widgets: [
				{ type: 'alerts', col: 2 },
				{ type: 'terminal', col: 2 }
			]
		},
		wide: null
	};
}

/**
 * Remonte ou descend un widget dans l'ordre d'empilement mobile.
 * @param {string[]} order
 * @param {string} type
 * @param {-1 | 1} delta
 * @returns {string[]}
 */
export function moveInOrder(order, type, delta) {
	const at = order.indexOf(type);
	const to = at + delta;
	if (at === -1 || to < 0 || to >= order.length) return order;
	const next = [...order];
	[next[at], next[to]] = [next[to], next[at]];
	return next;
}

/**
 * La bibliothèque rangée : par rubrique, dans l'ordre de `CARD_CATEGORIES`, par ordre alphabétique dans
 * chacune ; seulement ce que la recherche trouve (nom, description, rubrique, sans accents ni majuscules).
 * @template {{ title: string, note: string, category?: string }} E
 * @param {E[]} entries
 * @param {string} query
 * @returns {{ id: string, label: string, entries: E[] }[]}
 */
export function libraryGroups(entries, query) {
	const needle = normalize(query);
	return CARD_CATEGORIES.map(({ id, label }) => ({
		id,
		label,
		entries: entries
			.filter((entry) => (entry.category ?? 'tools') === id)
			.filter((entry) => normalize(`${entry.title} ${entry.note} ${label}`).includes(needle))
			.sort((a, b) => a.title.localeCompare(b.title, 'fr') || a.note.localeCompare(b.note, 'fr'))
	})).filter((group) => group.entries.length);
}
