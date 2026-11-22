/**
 * Le zoom de la carte Flux sur une machine : le reste du flux s'efface, la machine se pose au bord (à gauche
 * en Entrant, à droite en Sortant) et ses services se déploient dans la place libérée, sur des colonnes
 * aérées que ses liens traversent.
 */

/** Les vues où le zoom a un sens : ce qui arrive aux services, ou ce qui en part. */
export const ZOOM_LENSES = ['acces', 'entrant', 'sortant'];

/** Au-delà, les liens vers la dernière colonne traverseraient trop de blocs. */
export const ZOOM_COLUMNS = 3;

/** Une machine qu'on peut ouvrir : un invité ou l'hôte, dont on connaît l'adresse. @param {any} node */
export const zoomable = (node) => !!node?.ip && ['guest', 'host'].includes(node.kind);

/**
 * Les colonnes de la vue qui mènent à la machine (Entrant) ou qui en partent (Sortant), réduites à ce chemin,
 * les plus proches d'elle d'abord gardées : autant que `room` en laisse.
 * @param {string} id
 * @param {{ from: string, to: string }[]} links
 * @param {string[][]} columns
 * @param {'out' | 'in'} side
 * @param {number} room
 */
function pathColumns(id, links, columns, side, room) {
	if (room < 1) return [];
	// Entrant : ce qui arrive jusqu'à elle ; Sortant : où va ce qui part d'elle.
	const along = new Set([id]);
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
	const at = columns.findIndex((column) => column.includes(id));
	if (at < 0) return [];
	const beside = (side === 'out' ? columns.slice(0, at) : columns.slice(at + 1))
		.map((column) => column.filter((other) => along.has(other)))
		.filter((column) => column.length);
	return side === 'out' ? beside.slice(-room) : beside.slice(0, room);
}

/**
 * @param {{ nodes: any[], links?: any[] }} view La vue d'où vient la machine.
 * @param {string[][]} [layout] Ses colonnes : celles du chemin restent quand la carte est assez large.
 * @param {{ id: string, rows: import('#lib/providers/zoom.js').ZoomRow[], more: number, loaded: boolean }} zoom
 * @param {'out' | 'in'} side `out` : de la machine vers ses services (Entrant) ; `in` : l'inverse (Sortant).
 * @param {(rate: number) => string} formatRate
 * @param {number} [perColumn] Les blocs qu'une colonne loge en gardant de l'air entre eux.
 * @param {number} [maxColumns] Les colonnes que la carte loge dans sa largeur.
 * @returns {{ nodes: any[], links: any[], columns: string[][] }} Les plus actifs, rangés par nom pour qu'un
 *   bloc ne change pas de place à chaque relevé, puis « +N » pour le reste.
 */
export function zoomGraph(
	view,
	zoom,
	side,
	formatRate,
	perColumn = Infinity,
	maxColumns = 1 + ZOOM_COLUMNS,
	layout = []
) {
	const machine = view.nodes.find((node) => node.id === zoom.id);
	if (!machine) return { nodes: [], links: [], columns: [] };
	const room = perColumn * ZOOM_COLUMNS;
	const fits = zoom.rows.length + (zoom.more ? 1 : 0) <= room;
	const shown = (fits ? [...zoom.rows] : zoom.rows.slice(0, Math.max(1, room - 1))).sort((a, b) =>
		a.name.localeCompare(b.name)
	);
	const more = zoom.more + zoom.rows.length - shown.length;
	/** @type {{ node: any, row: import('#lib/providers/zoom.js').ZoomRow | null }[]} */
	const added = shown.map((row) => {
		const rate = side === 'out' ? row.rateIn : row.rateOut;
		// Le chiffre dans le bloc : sur des liens serrés, il ne trouverait pas sa place.
		const how = row.via ? `via ${row.via.toUpperCase()}` : row.web ? 'par Caddy' : 'conteneur';
		return {
			row,
			node: {
				id: `zoom:${row.name}`,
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
		node: { id: `zoom:${name}`, kind: 'service', name, sub, state: 'unknown', ip: '', zoomed: true }
	});
	if (more) added.push(note(`+${more}`, 'moins actifs'));
	if (!zoom.loaded) added.push(note('RELEVÉ…', 'premiers débits au prochain relevé'));
	else if (!zoom.rows.length) added.push(note('RIEN ICI', 'aucun service ni conteneur connu'));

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

	// Autant de colonnes qu'il en faut, remplies à parts égales, de haut en bas puis de colonne en colonne.
	const ids = added.map(({ node }) => node.id);
	const count = Math.min(ZOOM_COLUMNS, Math.max(1, Math.ceil(ids.length / perColumn)));
	const size = Math.ceil(ids.length / count);
	const chunks = Array.from({ length: count }, (_, i) =>
		ids.slice(i * size, (i + 1) * size)
	).filter((chunk) => chunk.length);
	// Ce qui mène à la machine, dans la place qui reste : la carte large garde le chemin, l'étroite non.
	const path = pathColumns(
		machine.id,
		view.links ?? [],
		layout,
		side,
		maxColumns - 1 - chunks.length
	);
	const kept = new Set([machine.id, ...path.flat()]);
	const pathLinks = (view.links ?? []).filter((link) => kept.has(link.from) && kept.has(link.to));
	return {
		nodes: [...view.nodes.filter((node) => kept.has(node.id)), ...added.map(({ node }) => node)],
		links: [...pathLinks, ...links],
		columns:
			side === 'out' ? [...path, [machine.id], ...chunks] : [...chunks, [machine.id], ...path]
	};
}
