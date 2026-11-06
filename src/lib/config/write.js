import { parseDocument, isMap, isSeq } from 'yaml';
import { FIRST_DESK_NAME } from '#lib/widgets/types.js';
import { dataKey } from './instances.js';

/**
 * Modifications que l'interface a le droit de demander. Rien d'autre n'est écrit : ni les sources,
 * ni leurs adresses, ni leurs clés.
 * @typedef {{ type: string, id?: string, tabs?: string[], col: number, row?: 'bottom', span?: number, grow?: number, height?: number, beside?: boolean, sources?: string[] }} EditedWidget
 * @typedef {{ name?: string, columns: string[], widgets: EditedWidget[] }} EditedLayout
 * @typedef {{
 *   layouts?: {
 *     desktop?: EditedLayout,
 *     wide?: EditedLayout | null,
 *     mobile?: string[],
 *     desks?: (EditedLayout & { id: string, name: string, wide?: EditedLayout })[]
 *   },
 *   appearance?: Record<string, string | number | boolean>,
 *   serviceOrder?: string[],
 *   unwatched?: string[],
 *   switchedOff?: string[],
 *   topology?: { nodes: Record<string, any>[], links: Record<string, any>[] },
 *   severities?: { services?: Record<string, string>, providers?: Record<string, string> }
 * }} ConfigEdits
 */

/** Champs de placement : les autres (`options`, `refresh`) restent tels que dans le fichier. */
const PLACEMENT = ['col', 'row', 'span', 'grow', 'height', 'beside', 'id', 'tabs'];

/**
 * Identifie un widget : plusieurs cartes à onglets se distinguent par leur `id`, deux cartes du même
 * type par leurs sources. Celles-ci ne servent qu'à reconnaître la carte : l'interface ne les écrit pas.
 * @param {string} type
 * @param {string | undefined} id
 * @param {string[] | undefined} [sources]
 */
const widgetKey = (type, id, sources) => (id ? `${type}|${id}` : dataKey(type, sources));

/**
 * Réécrit la liste des widgets en réutilisant leurs nœuds YAML : commentaires et options suivent.
 * @param {import('yaml').Document} doc
 * @param {(string | number)[]} path
 * @param {EditedLayout} layout
 */
function writeLayout(doc, path, layout) {
	if (layout.name && (layout.name !== FIRST_DESK_NAME || doc.hasIn([...path, 'name']))) {
		doc.setIn([...path, 'name'], layout.name);
	}
	doc.setIn([...path, 'columns'], doc.createNode(layout.columns, { flow: true }));
	const current = doc.getIn([...path, 'widgets'], true);
	const existing = new Map();
	if (isSeq(current)) {
		for (const item of current.items) {
			if (isMap(item)) {
				const sources = /** @type {any} */ (item.get('sources'))?.toJSON?.();
				existing.set(
					widgetKey(
						String(item.get('type')),
						/** @type {string | undefined} */ (item.get('id')),
						Array.isArray(sources) ? sources.map(String) : undefined
					),
					item
				);
			}
		}
	}
	const items = layout.widgets.map((widget) => {
		const key = widgetKey(widget.type, widget.id, widget.sources);
		const node = /** @type {any} */ (
			existing.get(key) ?? doc.createNode({ type: widget.type }, { flow: true })
		);
		// Ancien réglage du bloc central : il n'a plus de sens.
		node.delete('center');
		for (const field of PLACEMENT) {
			const value = /** @type {any} */ (widget)[field];
			// Les valeurs par défaut restent implicites : le fichier ne se charge pas pour rien.
			const implicit =
				value === undefined ||
				(field === 'span' && value === 1) ||
				(field === 'grow' && value === 1) ||
				(field === 'beside' && !value);
			if (implicit) node.delete(field);
			else if (field === 'tabs') node.set(field, doc.createNode(value, { flow: true }));
			else node.set(field, value);
		}
		return node;
	});
	if (isSeq(current)) /** @type {any} */ (current).items = items;
	else {
		const seq = /** @type {any} */ (doc.createNode([]));
		seq.items = items;
		doc.setIn([...path, 'widgets'], seq);
	}
}

/**
 * Réécrit les desks après le premier. Un desk garde son nœud YAML par son `id` : ses commentaires
 * et les options de ses cartes le suivent, même s'il change de place ou de nom.
 * @param {import('yaml').Document} doc
 * @param {NonNullable<NonNullable<ConfigEdits['layouts']>['desks']>} desks
 */
function writeDesks(doc, desks) {
	if (!desks.length) {
		doc.deleteIn(['layouts', 'desks']);
		return;
	}
	const current = doc.getIn(['layouts', 'desks'], true);
	const existing = new Map();
	if (isSeq(current)) {
		for (const item of current.items) {
			if (isMap(item)) existing.set(item.get('id'), item);
		}
	}
	const items = desks.map((desk) => {
		const node = /** @type {any} */ (existing.get(desk.id) ?? doc.createNode({ id: desk.id }));
		node.set('name', desk.name);
		return node;
	});
	if (isSeq(current)) /** @type {any} */ (current).items = items;
	else {
		const seq = /** @type {any} */ (doc.createNode([]));
		seq.items = items;
		doc.setIn(['layouts', 'desks'], seq);
	}
	desks.forEach((desk, i) => {
		const path = ['layouts', 'desks', i];
		writeLayout(doc, path, { columns: desk.columns, widgets: desk.widgets });
		if (desk.wide) writeLayout(doc, [...path, 'wide'], desk.wide);
		else doc.deleteIn([...path, 'wide']);
	});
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
 * Écrit l'ordre manuel des services, juste après leur section la première fois.
 * @param {import('yaml').Document} doc
 * @param {string[]} names
 */
function writeServiceOrder(doc, names) {
	const node = doc.createNode(names, { flow: true });
	const root = /** @type {any} */ (doc.contents);
	if (doc.has('serviceOrder') || !isMap(root)) {
		doc.set('serviceOrder', node);
		return;
	}
	const after = root.items.findIndex((pair) => String(pair.key) === 'services');
	if (after === -1) doc.set('serviceOrder', node);
	else root.items.splice(after + 1, 0, doc.createPair('serviceOrder', node));
}

/**
 * Applique des modifications au texte du YAML, sans toucher au reste du fichier.
 * @param {string} text
 * @param {ConfigEdits} edits
 * @returns {string}
 */
export function applyEdits(text, edits) {
	const doc = parseDocument(text);

	const { layouts, appearance, severities, topology, serviceOrder } = edits;
	if (layouts?.desktop) writeLayout(doc, ['layouts', 'desktop'], layouts.desktop);
	if (layouts?.wide) writeLayout(doc, ['layouts', 'wide'], layouts.wide);
	if (layouts?.desks) writeDesks(doc, layouts.desks);
	if (layouts?.wide === null) doc.deleteIn(['layouts', 'wide']);
	if (layouts?.mobile) {
		doc.setIn(['layouts', 'mobile', 'widgets'], doc.createNode(layouts.mobile, { flow: true }));
	}

	for (const [key, value] of Object.entries(appearance ?? {})) {
		doc.setIn(['appearance', key], value);
	}

	if (serviceOrder) writeServiceOrder(doc, serviceOrder);

	for (const field of /** @type {const} */ (['unwatched', 'switchedOff'])) {
		const ids = edits[field];
		if (ids?.length) doc.setIn(['topology', field], doc.createNode(ids, { flow: true }));
		else if (ids) doc.deleteIn(['topology', field]);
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
