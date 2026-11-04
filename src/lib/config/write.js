import { parseDocument, isMap, isSeq } from 'yaml';

/**
 * Modifications que l'interface a le droit de demander. Rien d'autre n'est écrit : ni les sources,
 * ni leurs adresses, ni leurs clés.
 * @typedef {{ type: string, col: number, row?: 'bottom', span?: number, grow?: number, height?: number, beside?: boolean, center?: boolean }} EditedWidget
 * @typedef {{ columns: string[], widgets: EditedWidget[] }} EditedLayout
 * @typedef {{
 *   layouts?: { desktop?: EditedLayout, wide?: EditedLayout | null, mobile?: string[] },
 *   appearance?: Record<string, string | number | boolean>,
 *   topology?: { nodes: Record<string, any>[], links: Record<string, any>[] },
 *   severities?: { services?: Record<string, string>, providers?: Record<string, string> }
 * }} ConfigEdits
 */

/** Champs de placement : les autres (`options`, `refresh`) restent tels que dans le fichier. */
const PLACEMENT = ['col', 'row', 'span', 'grow', 'height', 'beside', 'center'];

/**
 * Identifie un widget : le bloc central et une carte du même type détachée sont distincts.
 * @param {string} type
 * @param {boolean | undefined} center
 */
const widgetKey = (type, center) => `${type}|${center === false ? 'seule' : 'bloc'}`;

/**
 * Réécrit la liste des widgets en réutilisant leurs nœuds YAML : commentaires et options suivent.
 * @param {import('yaml').Document} doc
 * @param {string} name
 * @param {EditedLayout} layout
 */
function writeLayout(doc, name, layout) {
	doc.setIn(['layouts', name, 'columns'], doc.createNode(layout.columns, { flow: true }));
	const current = doc.getIn(['layouts', name, 'widgets'], true);
	const existing = new Map();
	if (isSeq(current)) {
		for (const item of current.items) {
			if (isMap(item)) {
				existing.set(
					widgetKey(String(item.get('type')), /** @type {boolean | undefined} */ (item.get('center'))),
					item
				);
			}
		}
	}
	const items = layout.widgets.map((widget) => {
		const key = widgetKey(widget.type, widget.center);
		const node = /** @type {any} */ (
			existing.get(key) ?? doc.createNode({ type: widget.type }, { flow: true })
		);
		for (const field of PLACEMENT) {
			const value = /** @type {any} */ (widget)[field];
			// Les valeurs par défaut restent implicites : le fichier ne se charge pas pour rien.
			const implicit =
				value === undefined ||
				(field === 'span' && value === 1) ||
				(field === 'grow' && value === 1) ||
				(field === 'beside' && !value) ||
				(field === 'center' && value !== false);
			if (implicit) node.delete(field);
			else node.set(field, value);
		}
		return node;
	});
	if (isSeq(current)) /** @type {any} */ (current).items = items;
	else {
		const seq = /** @type {any} */ (doc.createNode([]));
		seq.items = items;
		doc.setIn(['layouts', name, 'widgets'], seq);
	}
}

/**
 * Ajoute à une liste de la topologie ce qu'elle n'a pas encore, sans toucher à ce qui s'y trouve.
 * @param {import('yaml').Document} doc
 * @param {string} name
 * @param {Record<string, any>[]} entries
 * @param {(entry: Record<string, any>) => string} keyOf
 */
function appendTopology(doc, name, entries, keyOf) {
	let list = doc.getIn(['topology', name], true);
	if (!isSeq(list)) {
		doc.setIn(['topology', name], doc.createNode([]));
		list = doc.getIn(['topology', name], true);
	}
	const seq = /** @type {import('yaml').YAMLSeq} */ (list);
	const present = new Set(seq.items.flatMap((item) => (isMap(item) ? [keyOf(item.toJSON())] : [])));
	for (const entry of entries) {
		if (present.has(keyOf(entry))) continue;
		seq.add(doc.createNode(entry, { flow: true }));
		present.add(keyOf(entry));
	}
}

/**
 * Applique des modifications au texte du YAML, sans toucher au reste du fichier.
 * @param {string} text
 * @param {ConfigEdits} edits
 * @returns {string}
 */
export function applyEdits(text, edits) {
	const doc = parseDocument(text);

	const { layouts, appearance, severities, topology } = edits;
	if (layouts?.desktop) writeLayout(doc, 'desktop', layouts.desktop);
	if (layouts?.wide) writeLayout(doc, 'wide', layouts.wide);
	if (layouts?.wide === null) doc.deleteIn(['layouts', 'wide']);
	if (layouts?.mobile) {
		doc.setIn(['layouts', 'mobile', 'widgets'], doc.createNode(layouts.mobile, { flow: true }));
	}

	for (const [key, value] of Object.entries(appearance ?? {})) {
		doc.setIn(['appearance', key], value);
	}

	if (topology) {
		appendTopology(doc, 'nodes', topology.nodes, (node) => String(node.id));
		appendTopology(doc, 'links', topology.links, (l) => `${l.from}|${l.to}|${l.kind}`);
	}

	for (const [id, severity] of Object.entries(severities?.providers ?? {})) {
		const provider = doc.getIn(['providers', id], true);
		if (isMap(provider)) provider.set('severity', severity);
	}
	const groups = doc.get('services', true);
	if (isSeq(groups)) {
		for (const group of groups.items) {
			const items = isMap(group) ? group.get('items', true) : null;
			if (!isSeq(items)) continue;
			for (const service of items.items) {
				if (!isMap(service)) continue;
				const severity = severities?.services?.[String(service.get('name'))];
				if (severity) service.set('severity', severity);
			}
		}
	}

	return doc.toString({ lineWidth: 0 });
}
