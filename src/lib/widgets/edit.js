import { normalize } from '#lib/fx/search.js';
import { CARD_SOURCES, sourceChoices } from '#lib/config/instances.js';
import { sourceById } from '#lib/sources/index.js';
import { NOT_AUTO } from './layout.js';
import { FIT_CONTENT, fromColumns, sizeOf } from './plateau.js';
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
 * chacune ; seulement ce que la recherche trouve (nom, description, sources, rubrique, sans accents ni
 * majuscules).
 * @template {{ title: string, note: string, from?: string, category?: string }} E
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
			.filter((entry) =>
				normalize(`${entry.title} ${entry.note} ${entry.from ?? ''} ${label}`).includes(needle)
			)
			.sort(
				(a, b) =>
					a.title.localeCompare(b.title, 'fr') ||
					a.note.localeCompare(b.note, 'fr') ||
					(a.from ?? '').localeCompare(b.from ?? '', 'fr')
			)
	})).filter((group) => group.entries.length);
}

/**
 * Les sources d'une carte de la bibliothèque, nommées comme dans les réglages (« Proxmox · pve-garage ») :
 * celle qu'elle nomme, sinon celle qu'une carte à source unique lit d'office, sinon toutes celles qui
 * l'alimentent. Vide pour une carte qui ne lit aucune source.
 * @param {string} type
 * @param {{ name: string, kind: string }[]} instances
 * @param {string} [source]
 * @returns {string}
 */
export function cardFeeds(type, instances, source) {
	const choices = sourceChoices(type, instances);
	const fed = source
		? instances.filter((instance) => instance.name === source)
		: choices.length
			? choices.slice(0, 1)
			: instances.filter((instance) => sourceById(instance.kind)?.cards?.includes(type));
	return fed
		.map(({ name, kind }) => {
			const service = sourceById(kind)?.name ?? kind;
			return name === kind ? service : `${service} · ${name}`;
		})
		.join(', ');
}

/** Les largeurs d'une colonne d'un desk construit, en cases : la plus large carte y tient à son minimum, et
 * aucune ne s'étire au-delà de la plus large taille d'ajout. */
const BUILT_COLUMN = { min: 18, max: 36 };

/**
 * Les cartes d'un desk construit d'après les API : celles que la fiche de chaque source liste, d'une
 * rubrique ou de toutes, plus Services s'il y a des tuiles. Les premières cartes des fiches passent avant
 * les suivantes : quand la place manque, chaque API garde sa carte principale. Une carte à source unique
 * en a une par source (la première sans `sources`, comme la bibliothèque) ; les Invités réunissent les
 * leurs ; une carte qui réunit plusieurs services n'est posée qu'une fois.
 * @param {{ name: string, kind: string }[]} instances
 * @param {{ categoryOf: (type: string) => string | undefined, category?: string, usable?: (type: string) => boolean, services?: boolean }} options
 * `main` marque la carte principale de chaque API (et Services).
 * @returns {{ type: string, sources?: string[], main?: boolean }[]}
 */
export function deskCards(
	instances,
	{ categoryOf, category, usable = () => true, services = false }
) {
	const wanted = (/** @type {string} */ type) =>
		!NOT_AUTO.has(type) && usable(type) && (!category || categoryOf(type) === category);
	const fiches = instances.map((instance) => ({
		name: instance.name,
		cards: (sourceById(instance.kind)?.cards ?? []).filter(wanted)
	}));
	const order = services && wanted('services') ? [{ type: 'services', name: '', main: true }] : [];
	const depth = Math.max(0, ...fiches.map((fiche) => fiche.cards.length));
	for (let rank = 0; rank < depth; rank += 1)
		for (const fiche of fiches)
			if (fiche.cards[rank])
				order.push({ type: fiche.cards[rank], name: fiche.name, main: rank === 0 });
	const seen = new Set();
	/** @type {{ type: string, sources?: string[], main?: boolean }[]} */
	const cards = [];
	for (const { type, name, main } of order) {
		const choices = sourceChoices(type, instances).map((choice) => choice.name);
		// Une carte qui ne doit pas défiler (Stockage) se pose une fois par source, plutôt que toutes entassées.
		const merged =
			/** @type {Record<string, { mode: string }>} */ (CARD_SOURCES)[type]?.mode === 'merge' &&
			!FIT_CONTENT.has(type);
		const key = choices.length && !merged ? `${type}@${name}` : type;
		if (seen.has(key)) continue;
		seen.add(key);
		/** @type {{ type: string, sources?: string[], main?: boolean }} */
		const card = { type };
		if (merged && choices.length > 1) card.sources = choices;
		else if (choices.length && !merged && name !== choices[0]) card.sources = [name];
		if (main) card.main = true;
		cards.push(card);
	}
	return cards;
}

/**
 * Ces cartes posées sur un plateau vide, sans trou : en colonnes de même largeur, chaque carte dans la
 * colonne la moins chargée où elle tient à sa taille d'ajout (à leur minimum, les cartes s'entassaient), les
 * hauteurs étirées jusqu'en bas (`fromColumns`). Une carte principale (`main`) descend à son minimum s'il le
 * faut. `left` compte celles qui n'ont pas trouvé de place.
 * @param {{ type: string, sources?: string[], main?: boolean }[]} cards
 * @param {{ cols: number, rows: number }} size
 * @returns {{ widgets: { type: string, sources?: string[], x: number, y: number, w: number, h: number }[], left: number }}
 */
export function buildDesk(cards, size) {
	// Juste assez de colonnes pour tout poser à sa taille d'ajout : trois cartes ne font pas trois colonnes
	// étirées jusqu'en bas.
	const heights = cards.reduce((sum, card) => sum + sizeOf(card.type).def[1], 0);
	const count = Math.max(
		1,
		Math.min(
			cards.length,
			Math.floor(size.cols / BUILT_COLUMN.min),
			Math.max(Math.ceil(heights / size.rows), Math.ceil(size.cols / BUILT_COLUMN.max))
		)
	);
	/** @type {{ cards: { type: string, sources?: string[] }[], def: number, min: number }[]} */
	const columns = Array.from({ length: count }, () => ({ cards: [], def: 0, min: 0 }));
	let left = 0;
	for (const { main, ...card } of cards) {
		const { min, def } = sizeOf(card.type);
		const open = columns.filter(
			(column) =>
				column.def + def[1] <= size.rows ||
				((main || !column.cards.length) && column.min + min[1] <= size.rows)
		);
		if (!open.length) {
			left += 1;
			continue;
		}
		const column = open.reduce((best, other) => (other.def < best.def ? other : best));
		column.cards.push(card);
		column.def += def[1];
		column.min += min[1];
	}
	const { cards: placed } = fromColumns(
		columns.map((column) => ({
			main: column.cards.map((card) => ({ ...card, height: null, grow: 0, span: 1 })),
			bottom: [],
			band: null,
			covered: false
		})),
		columns.map(() => '1fr'),
		size,
		() => false
	);
	return {
		widgets: placed.map(
			({ minW: _w, minH: _h, height: _height, grow: _grow, span: _span, ...widget }) => widget
		),
		left
	};
}
