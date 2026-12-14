/**
 * Le zoom de la carte Flux sur une ou plusieurs machines : le reste du flux s'efface, les machines se posent
 * au bord (à gauche en Entrant, à droite en Sortant) et leurs services se déploient dans la place libérée,
 * sur des colonnes aérées que leurs liens traversent, chaque machine face à sa bande.
 */

import { t } from '#lib/i18n/t.js';

/** Les vues où le zoom a un sens : ce qui arrive aux services, ou ce qui en part. */
export const ZOOM_LENSES = ['acces', 'entrant', 'sortant'];

/** Au-delà, les liens vers la dernière colonne traverseraient trop de blocs. */
export const ZOOM_COLUMNS = 3;

/** Une machine qu'on peut ouvrir : un invité ou l'hôte, dont on connaît l'adresse. @param {any} node */
export const zoomable = (node) => !!node?.ip && ['guest', 'host'].includes(node.kind);

/**
 * @typedef {{ id: string, rows: import('#lib/providers/zoom.js').ZoomRow[], more: number, loaded: boolean }} Zoom
 */

/**
 * Les machines qui se déploient d'elles-mêmes : celles qu'on peut ouvrir au bout du chemin (à droite en
 * Entrant et Accès, à gauche en Sortant), quand la carte loge le chemin entier et les colonnes des services.
 * @param {string} lens
 * @param {string[][]} columns Les colonnes de la vue.
 * @param {Map<string, any>} nodes
 * @param {number} room Les colonnes que la carte loge dans sa largeur.
 * @returns {any[]}
 */
export function autoZoomTargets(lens, columns, nodes, room) {
	if (!ZOOM_LENSES.includes(lens) || room < columns.length + ZOOM_COLUMNS) return [];
	const end = (lens === 'sortant' ? columns[0] : columns[columns.length - 1]) ?? [];
	return end.map((id) => nodes.get(id)).filter(zoomable);
}

/**
 * Les colonnes de la vue qui mènent aux machines (Entrant) ou qui en partent (Sortant), réduites à ce chemin,
 * les plus proches d'elles d'abord gardées : autant que `room` en laisse.
 * @param {string[]} ids
 * @param {{ from: string, to: string }[]} links
 * @param {string[][]} columns
 * @param {'out' | 'in'} side
 * @param {number} room
 */
function pathColumns(ids, links, columns, side, room) {
	if (room < 1) return [];
	// Entrant : ce qui arrive jusqu'à elles ; Sortant : où va ce qui part d'elles.
	const along = new Set(ids);
	for (let grew = true; grew;) {
		grew = false;
		for (const link of links) {
			const [here, next] = side === 'out' ? [link.to, link.from] : [link.from, link.to];
			if (along.has(here) && !along.has(next)) {
				along.add(next);
				grew = true;
			}
		}
	}
	const at = ids
		.map((id) => columns.findIndex((column) => column.includes(id)))
		.filter((index) => index >= 0);
	if (!at.length) return [];
	const beside = (
		side === 'out' ? columns.slice(0, Math.max(...at)) : columns.slice(Math.min(...at) + 1)
	)
		.map((column) => column.filter((other) => along.has(other) && !ids.includes(other)))
		.filter((column) => column.length);
	return side === 'out' ? beside.slice(-room) : beside.slice(0, room);
}

/**
 * Les blocs de services d'une machine, les plus actifs dans `share` places, rangés par nom pour qu'un bloc
 * ne change pas de place à chaque relevé, puis « +N » pour le reste.
 * @param {Zoom} zoom
 * @param {number} share
 * @param {'out' | 'in'} side
 * @param {(rate: number) => string} formatRate
 */
function serviceNodes(zoom, share, side, formatRate) {
	const fits = zoom.rows.length + (zoom.more ? 1 : 0) <= share;
	const shown = (fits ? [...zoom.rows] : zoom.rows.slice(0, Math.max(1, share - 1))).sort((a, b) =>
		a.name.localeCompare(b.name)
	);
	const more = zoom.more + zoom.rows.length - shown.length;
	// Deux machines peuvent avoir un service du même nom.
	const idOf = (/** @type {string} */ name) => `zoom:${zoom.id}:${name}`;
	/** @type {{ node: any, row: import('#lib/providers/zoom.js').ZoomRow | null }[]} */
	const added = shown.map((row) => {
		const rate = side === 'out' ? row.rateIn : row.rateOut;
		// Le chiffre dans le bloc : sur des liens serrés, il ne trouverait pas sa place.
		const how = row.via
			? `via ${row.via.toUpperCase()}`
			: row.web
				? t('par Caddy')
				: row.docker
					? t('conteneur')
					: t('non mesuré');
		return {
			row,
			node: {
				id: idOf(row.name),
				kind: 'service',
				name: row.name,
				sub: row.via || rate == null ? how : `${how} · ${formatRate(rate)}`,
				state: row.state === 'failing' ? 'down' : 'up',
				ip: '',
				zoomed: true
			}
		};
	});
	const note = (/** @type {string} */ name, /** @type {string} */ sub) => ({
		row: null,
		node: {
			id: idOf(name),
			kind: 'service',
			name,
			sub,
			state: 'unknown',
			ip: '',
			zoomed: true,
			note: true
		}
	});
	if (more) added.push(note(`+${more}`, t('moins actifs')));
	if (!zoom.loaded) added.push(note(t('RELEVÉ…'), t('premiers débits au prochain relevé')));
	else if (!zoom.rows.length)
		added.push(note(t('RIEN ICI'), t('aucun service ni conteneur connu')));

	const links = added.map(({ node, row }) => {
		// Derrière un tunnel, son trafic est compté dans celui du tunnel : pas de chiffre.
		const rate = !row || row.via ? null : side === 'out' ? row.rateIn : row.rateOut;
		return {
			from: side === 'out' ? zoom.id : node.id,
			to: side === 'out' ? node.id : zoom.id,
			kind: row?.web ? 'web' : 'container',
			views: [],
			rate,
			text: '',
			down: node.state === 'down'
		};
	});
	return { nodes: added.map(({ node }) => node), links };
}

/**
 * La place des services, partagée entre les machines : celle qui en demande peu la laisse aux autres, et
 * une machine à l'étroit en garde au moins deux (un service et son « +N »).
 * @param {number[]} needs Les blocs que chaque machine voudrait montrer.
 * @param {number} room
 * @returns {number[]}
 */
export function shareRoom(needs, room) {
	const shares = needs.map(() => 0);
	let left = room;
	const order = needs.map((_, i) => i).sort((a, b) => needs[a] - needs[b]);
	order.forEach((i, k) => {
		const fair = Math.floor(left / (order.length - k));
		shares[i] = Math.min(needs[i] || 1, Math.max(2, fair));
		left -= shares[i];
	});
	return shares;
}

/**
 * @param {{ nodes: any[], links?: any[] }} view La vue d'où viennent les machines.
 * @param {Zoom[]} zooms Les machines ouvertes.
 * @param {'out' | 'in'} side `out` : des machines vers leurs services (Entrant) ; `in` : l'inverse (Sortant).
 * @param {(rate: number) => string} formatRate
 * @param {number} [perColumn] Les blocs qu'une colonne loge en gardant de l'air entre eux.
 * @param {number} [maxColumns] Les colonnes que la carte loge dans sa largeur.
 * @param {string[][]} [layout] Ses colonnes : celles du chemin restent quand la carte est assez large.
 * @returns {{ nodes: any[], links: any[], columns: string[][] }}
 */
export function zoomGraph(
	view,
	zooms,
	side,
	formatRate,
	perColumn = Infinity,
	maxColumns = 1 + ZOOM_COLUMNS,
	layout = []
) {
	// Dans l'ordre de la vue : chaque machine garde sa place, de haut en bas.
	const order = layout.flat();
	const open = zooms
		.filter((zoom) => view.nodes.some((node) => node.id === zoom.id))
		.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
	if (!open.length) return { nodes: [], links: [], columns: [] };
	const shares = shareRoom(
		open.map((zoom) => zoom.rows.length + (zoom.more ? 1 : 0)),
		perColumn * ZOOM_COLUMNS
	);
	const groups = open.map((zoom, i) => serviceNodes(zoom, shares[i], side, formatRate));
	const total = groups.reduce((sum, group) => sum + group.nodes.length, 0);

	// Autant de colonnes qu'il en faut. Chaque machine remplit sa bande de haut en bas puis de colonne en
	// colonne : ses services restent face à elle.
	const count = Math.min(ZOOM_COLUMNS, Math.max(1, Math.ceil(total / perColumn)));
	/** @type {string[][]} */
	const chunks = Array.from({ length: count }, () => []);
	for (const group of groups) {
		const ids = group.nodes.map((node) => node.id);
		const size = Math.ceil(ids.length / count);
		chunks.forEach((chunk, i) => chunk.push(...ids.slice(i * size, (i + 1) * size)));
	}
	const filled = chunks.filter((chunk) => chunk.length);
	// Leur colonne reste entière : une voisine fermée garde sa place, rétractée.
	const opened = open.map((zoom) => zoom.id);
	const machines = layout.some((column) => column.some((id) => opened.includes(id)))
		? layout.filter((column) => column.some((id) => opened.includes(id))).flat()
		: opened;
	// Ce qui mène aux machines, dans la place qui reste : la carte large garde le chemin, l'étroite non.
	const path = pathColumns(
		machines,
		view.links ?? [],
		layout,
		side,
		maxColumns - 1 - filled.length
	);
	const kept = new Set([...machines, ...path.flat()]);
	const pathLinks = (view.links ?? []).filter((link) => kept.has(link.from) && kept.has(link.to));
	return {
		nodes: [...view.nodes.filter((node) => kept.has(node.id)), ...groups.flatMap((g) => g.nodes)],
		links: [...pathLinks, ...groups.flatMap((g) => g.links)],
		columns: side === 'out' ? [...path, machines, ...filled] : [...filled, machines, ...path]
	};
}
