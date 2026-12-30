import { t } from '#lib/i18n/t.js';
import { parseDocument, isMap, isScalar, isSeq } from 'yaml';
import { FIRST_DESK_ID, FIRST_DESK_NAME } from '#lib/widgets/types.js';
import { DEFAULT_DONE_COUNT, dataKey } from './instances.js';
import { keepFormat } from './keep-format.js';

/**
 * Modifications que l'interface a le droit de demander. Rien d'autre n'est écrit : ni les sources,
 * ni leurs adresses, ni leurs clés.
 * @typedef {{ type: string, id?: string, tabs?: string[], col?: number, row?: 'bottom', span?: number, grow?: number, height?: number, beside?: boolean, x?: number, y?: number, w?: number, h?: number, sources?: string[] }} EditedWidget
 * @typedef {{ cols: number, rows: number }} EditedPlateau
 * @typedef {{ plateau: EditedPlateau, widgets: EditedWidget[] }} EditedScreen
 * @typedef {{ name?: string, columns?: string[], plateau?: EditedPlateau, widgets: EditedWidget[], screens?: EditedScreen[] }} EditedLayout
 * @typedef {{
 *   layouts?: {
 *     desktop?: EditedLayout,
 *     wide?: EditedLayout | null,
 *     mobile?: string[],
 *     header?: { side?: 'top' | 'bottom', logo?: number | null, desks?: number | null, tools?: number | null, clock?: number | null } | null,
 *     desks?: (EditedLayout & { id: string, name: string, wide?: EditedLayout })[]
 *   },
 *   appearance?: Record<string, string | number | boolean>,
 *   ambiances?: { name: string, values: Record<string, unknown> }[],
 *   reports?: string[],
 *   diagnose?: boolean,
 *   locale?: string,
 *   deskLabels?: { desk: string, group?: string, pinned?: string[], hide?: string[], tabs?: string[], home?: string[], bio?: boolean, dock?: boolean },
 *   labelCard?: { desk: string, type: string, sources?: string[], from?: { desk: string, index: number } },
 *   serviceOrder?: string[],
 *   unwatched?: string[],
 *   switchedOff?: string[],
 *   assistantPersona?: { persona: 'normal' | 'netrunner' | 'custom', personaPrompt?: string },
 *   title?: string,
 *   topology?: { nodes: Record<string, any>[], links: Record<string, any>[] },
 *   cardSources?: CardSourcesEdit,
 *   cardCams?: CardCamsEdit,
 *   cardEvery?: CardEveryEdit,
 *   cardRange?: CardRangeEdit,
 *   cardRefresh?: CardRefreshEdit,
 *   cardMachines?: CardMachinesEdit,
 *   cardInterfaces?: CardInterfacesEdit,
 *   cardEntities?: CardEntitiesEdit,
 *   cardAlerts?: CardAlertsEdit,
 *   cardViews?: CardViewsEdit,
 *   cardSwitch?: CardSwitchEdit,
 *   cardStorage?: CardStorageEdit,
 *   cardGit?: CardGitEdit,
 *   cardServices?: CardServicesEdit,
 *   cardHide?: CardHideEdit,
 *   cardApi?: CardApiEdit,
 *   cardFrame?: CardFrameEdit,
 *   deskList?: { id: string, name: string }[],
 *   deskMobile?: { desk: string, order: string[] | null },
 *   downloadsDone?: { source: string, categories?: string[], count?: number },
 *   switchWatch?: { source: string, watch: string[] },
 *   panels?: any[],
 *   energy?: { currency?: string | null, pricePerKwh?: number | null, offPeakPrice?: number | null, offPeakHours?: string | null, tariffEntity?: string | null },
 *   wakeDevices?: string[],
 *   severities?: { services?: Record<string, string>, providers?: Record<string, string> }
 * }} ConfigEdits
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, type: string, sources: string[], screen?: number }} CardSourcesEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, cams: string[], screen?: number }} CardCamsEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, every: number | null, screen?: number }} CardEveryEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, type?: 'ups' | 'energy', range: number | null, screen?: number }} CardRangeEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, type: string, refresh: number | null, screen?: number }} CardRefreshEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, machines: string[], screen?: number }} CardMachinesEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, interfaces: string[], screen?: number }} CardInterfacesEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, entities: string[], screen?: number }} CardEntitiesEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, alerts: Record<string, false | null | { above?: number, below?: number, open?: number, severity?: 'critical' | 'warning' }>, screen?: number }} CardAlertsEdit
 * @typedef {{ cpu?: string, ram?: string, stacked?: boolean, metrics?: string, order?: string[] }} NodeViews
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, views: NodeViews, screen?: number }} CardViewsEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, compact: boolean, screen?: number }} CardSwitchEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, view: import('#lib/widgets/storage/views.js').StorageView, screen?: number }} CardStorageEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, view: import('#lib/widgets/git/views.js').GitViewPref, screen?: number }} CardGitEdit
 * @typedef {{ size?: string, groupBy?: boolean, compactPods?: boolean, usage?: boolean, usageBar?: boolean, sort?: string }} ServicesOptions
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, options: ServicesOptions, screen?: number }} CardServicesEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, type: string, hide: string[], screen?: number }} CardHideEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, url: string | null, title: string | null, screen?: number }} CardFrameEdit
 * @typedef {{ desk: string, layout: 'desktop' | 'wide', index: number, view: 'numbers' | 'list', title?: string, list?: string, fields: { path: string, label?: string, format?: string }[], alert?: { path: string, op: string, value: string | number | boolean, message?: string }, screen?: number }} CardApiEdit
 */

/** Une modification qui ne s'applique plus au fichier tel qu'il est : rien n'est écrit. */
export class EditRefused extends Error {}

/** Champs de placement : les autres (`options`, `refresh`) restent tels que dans le fichier. */
const COLUMN_PLACEMENT = ['col', 'row', 'span', 'grow', 'height', 'beside'];
const PLATEAU_PLACEMENT = ['x', 'y', 'w', 'h', 'locked'];

/**
 * Identifie un widget : plusieurs cartes à onglets se distinguent par leur `id`, deux cartes du même
 * type par leurs sources. L'interface n'écrit les sources que d'une carte nouvelle, qui en a besoin.
 * @param {string} type
 * @param {string | undefined} id
 * @param {string[] | undefined} [sources]
 */
const widgetKey = (type, id, sources) => (id ? `${type}|${id}` : dataKey(type, sources));

/**
 * Colonnes ou plateau : la disposition ne garde que l'un des deux formats, à la place de l'ancien dans le
 * fichier. Un fichier qui a les deux clés n'en garde qu'une, avec les commentaires des deux.
 * @param {import('yaml').Document} doc
 * @param {(string | number)[]} path
 * @param {EditedLayout} layout
 */
function writeFormat(doc, path, { plateau, columns }) {
	const name = plateau ? 'plateau' : 'columns';
	const value = doc.createNode(
		plateau ? { cols: plateau.cols, rows: plateau.rows } : (columns ?? ['1fr']),
		{ flow: true }
	);
	const map = /** @type {any} */ (doc.getIn(path, true));
	const [kept, ...extra] = isMap(map)
		? /** @type {any[]} */ (map.items).filter((item) =>
				['columns', 'plateau'].includes(String(item.key))
			)
		: [];
	if (!kept) {
		doc.setIn([...path, name], value);
		return;
	}
	const key = doc.createNode(name);
	key.commentBefore = kept.key?.commentBefore;
	key.spaceBefore = kept.key?.spaceBefore;
	value.comment = [
		kept.value?.comment,
		...extra.flatMap((pair) => [pair.key?.commentBefore, pair.value?.comment])
	]
		.filter(Boolean)
		.join('\n');
	kept.key = key;
	kept.value = value;
	map.items = map.items.filter((/** @type {any} */ item) => !extra.includes(item));
}

/**
 * Réécrit la liste des widgets en réutilisant leurs nœuds YAML : commentaires et options suivent.
 * @param {import('yaml').Document} doc
 * @param {(string | number)[]} path
 * @param {EditedLayout} layout
 * @param {Map<string, any>} [fallback] Cartes d'une autre disposition du même desk : une carte qui
 *   n'existe pas encore ici en reprend les réglages (`options`, `refresh`).
 */
function writeLayout(doc, path, layout, fallback = new Map()) {
	if (layout.name && (layout.name !== FIRST_DESK_NAME || doc.hasIn([...path, 'name']))) {
		doc.setIn([...path, 'name'], layout.name);
	}
	writeFormat(doc, path, layout);
	const placement = layout.plateau ? PLATEAU_PLACEMENT : COLUMN_PLACEMENT;
	const dropped = layout.plateau ? COLUMN_PLACEMENT : PLATEAU_PLACEMENT;
	const current = doc.getIn([...path, 'widgets'], true);
	// Deux cartes identiques dans le fichier : chacune garde son nœud, dans l'ordre, sans quoi elles
	// prendraient toutes deux la place de la dernière.
	/** @type {Map<string, any[]>} */
	const existing = new Map();
	if (isSeq(current)) {
		for (const item of current.items) {
			if (isMap(item)) {
				const sources = /** @type {any} */ (item.get('sources'))?.toJSON?.();
				const key = widgetKey(
					String(item.get('type')),
					/** @type {string | undefined} */ (item.get('id')),
					Array.isArray(sources) ? sources.map(String) : undefined
				);
				existing.set(key, [...(existing.get(key) ?? []), item]);
			}
		}
	}
	// Pour les écrans de ce desk : le premier nœud de chaque carte, avant que la liste ne les prenne.
	const known = new Map([...existing].map(([key, nodes]) => [key, nodes[0]]));
	const items = layout.widgets.map((widget) => {
		const key = widgetKey(widget.type, widget.id, widget.sources);
		const borrowed = fallback.get(key);
		const node = /** @type {any} */ (
			existing.get(key)?.shift() ??
				(borrowed
					? doc.createNode(borrowed.toJSON(), { flow: true })
					: doc.createNode({ type: widget.type }, { flow: true }))
		);
		// Une carte posée en plus d'une autre du même type nomme sa source : sans elle, les deux liraient
		// la même. Une carte déjà dans le fichier a été reconnue par ses sources, qui ne changent pas.
		if (widget.sources?.length && !node.has('sources')) {
			node.set('sources', doc.createNode(widget.sources, { flow: true }));
		}
		// Ancien réglage du bloc central : il n'a plus de sens.
		node.delete('center');
		for (const field of dropped) node.delete(field);
		for (const field of [...placement, 'id', 'tabs']) {
			const value = /** @type {any} */ (widget)[field];
			// Les valeurs par défaut restent implicites : le fichier ne se charge pas pour rien.
			const implicit =
				value === undefined ||
				(field === 'span' && value === 1) ||
				(field === 'grow' && value === 1) ||
				(field === 'beside' && !value) ||
				(field === 'locked' && !value);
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
	if (layout.screens !== undefined) writeScreens(doc, path, layout.screens, known);
}

/**
 * Les dispositions d'une même page pour d'autres tailles d'écran. Chacune garde ses nœuds YAML d'un
 * enregistrement à l'autre, par sa place dans la liste ; une carte nouvelle reprend les réglages de
 * la même carte dans la disposition principale.
 * @param {import('yaml').Document} doc
 * @param {(string | number)[]} path
 * @param {EditedScreen[]} screens
 * @param {Map<string, any>} main
 */
function writeScreens(doc, path, screens, main) {
	if (!screens.length) {
		doc.deleteIn([...path, 'screens']);
		return;
	}
	const current = doc.getIn([...path, 'screens'], true);
	const kept = isSeq(current) ? current.items.slice(0, screens.length) : [];
	while (kept.length < screens.length) kept.push(doc.createNode({ plateau: null, widgets: [] }));
	const seq = /** @type {any} */ (doc.createNode([]));
	seq.items = kept;
	doc.setIn([...path, 'screens'], seq);
	screens.forEach((screen, i) => writeLayout(doc, [...path, 'screens', i], screen, main));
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
		// Un desk en étiquettes ne se compose pas : ce que la page lui prête ne s'écrit jamais.
		if (/** @type {any} */ (items[i]).has?.('labels')) return;
		writeLayout(doc, path, {
			columns: desk.columns,
			plateau: desk.plateau,
			widgets: desk.widgets,
			screens: desk.screens
		});
		if (desk.wide) writeLayout(doc, [...path, 'wide'], desk.wide);
		else doc.deleteIn([...path, 'wide']);
	});
}

/**
 * Les socles, les cartes gardées, les onglets retirés et le biomoniteur d'un desk en étiquettes. Seul un desk
 * déjà en étiquettes s'écrit ainsi.
 * @param {import('yaml').Document} doc
 * @param {{ desk: string, group?: string, pinned?: string[], hide?: string[], tabs?: string[], home?: string[], bio?: boolean, dock?: boolean }} edit
 */
function writeDeskLabels(doc, { desk, group, pinned, hide, tabs, home, bio, dock }) {
	const desks = doc.getIn(['layouts', 'desks'], true);
	const node = isSeq(desks)
		? /** @type {any} */ (desks).items.find((/** @type {any} */ item) => isMap(item) && item.get('id') === desk)
		: null;
	if (!node?.has('labels')) throw new EditRefused(t('ce desk n’est pas en étiquettes'));
	const values = {
		...(group ? { group } : {}),
		...(pinned?.length ? { pinned } : {}),
		...(hide?.length ? { hide } : {}),
		...(tabs !== undefined ? { tabs } : {}),
		...(home !== undefined ? { home } : {}),
		...(bio === false ? { bio } : {}),
		...(dock === false ? { dock } : {})
	};
	node.set('labels', doc.createNode(values, { flow: true }));
}

/**
 * Renomme, réordonne et supprime les desks, sans toucher à leurs cartes : chaque desk garde son nœud
 * YAML. Un desk inconnu du fichier est refusé (il a changé depuis l'affichage).
 * @param {import('yaml').Document} doc
 * @param {{ id: string, name: string }[]} list Le premier desk d'abord.
 */
function writeDeskList(doc, [first, ...others]) {
	doc.setIn(['layouts', 'desktop', 'name'], first.name);
	const current = doc.getIn(['layouts', 'desks'], true);
	const existing = new Map(
		(isSeq(current) ? current.items : []).flatMap((item, i) =>
			isMap(item) ? [[String(item.get('id') ?? `desk-${i + 2}`), item]] : []
		)
	);
	const items = others.map(({ id, name }) => {
		const node = /** @type {any} */ (existing.get(id));
		if (!node) throw new EditRefused(t('Ce desk n’existe plus dans le fichier.'));
		node.set('name', name);
		return node;
	});
	if (!items.length) doc.deleteIn(['layouts', 'desks']);
	else /** @type {any} */ (current).items = items;
}

/**
 * Le chemin YAML d'une disposition d'un desk ; refuse un desk que le fichier n'a plus.
 * @param {import('yaml').Document} doc
 * @param {string} desk
 * @param {'desktop' | 'wide'} [layout]
 * @returns {(string | number)[]}
 */
function deskPath(doc, desk, layout = 'desktop') {
	if (desk === FIRST_DESK_ID) return ['layouts', layout];
	const desks = doc.getIn(['layouts', 'desks'], true);
	const at = isSeq(desks)
		? desks.items.findIndex(
				(item, i) => isMap(item) && String(item.get('id') ?? `desk-${i + 2}`) === desk
			)
		: -1;
	if (at === -1) throw new EditRefused(t('Ce desk n’existe plus dans le fichier.'));
	return ['layouts', 'desks', at, ...(layout === 'wide' ? ['wide'] : [])];
}

/**
 * Une carte du fichier, désignée par son desk, sa disposition, l'écran éventuel et sa place. Refuse si
 * elle n'est plus là, ou plus du même type : le fichier a changé depuis l'affichage.
 * @param {import('yaml').Document} doc
 * @param {{ desk: string, layout: 'desktop' | 'wide', index: number, type: string, screen?: number }} where
 */
function findCard(doc, { desk, layout, index, type, screen }) {
	let path = deskPath(doc, desk, layout);
	if (screen) path = [...path, 'screens', screen - 1];
	const widgets = doc.getIn([...path, 'widgets'], true);
	const card = isSeq(widgets) ? widgets.items[index] : undefined;
	if (!isMap(card) || String(card.get('type')) !== type) {
		throw new EditRefused(t('Cette carte a changé de place dans le fichier.'));
	}
	return { widgets: /** @type {any} */ (widgets), card: /** @type {any} */ (card) };
}

/**
 * Donne à un desk en étiquettes une carte à lui, en fin de liste, afin qu'un réglage fait depuis la vue
 * n'altère pas la carte du desk d'origine. Si `from` est donné, reprend ses `options` et `refresh`.
 * @param {import('yaml').Document} doc
 * @param {{ desk: string, type: string, sources?: string[], from?: { desk: string, index: number } }} edit
 */
function writeLabelCard(doc, { desk, type, sources, from }) {
	const path = deskPath(doc, desk);
	if (!doc.hasIn([...path, 'labels'])) throw new EditRefused(t('ce desk n’est pas en étiquettes'));
	const card = /** @type {any} */ (
		doc.createNode({ type, ...(sources?.length ? { sources } : {}) }, { flow: true })
	);
	if (from) {
		const origin = findCard(doc, { desk: from.desk, layout: 'desktop', index: from.index, type }).card;
		const refresh = origin.get('refresh', true);
		if (refresh !== undefined) card.set('refresh', typeof refresh.clone === 'function' ? refresh.clone() : refresh);
		const options = origin.get('options', true);
		if (options !== undefined) card.set('options', typeof options.clone === 'function' ? options.clone() : options);
	}
	const widgets = doc.getIn([...path, 'widgets'], true);
	if (isSeq(widgets)) widgets.add(card);
	else {
		const list = doc.createNode(/** @type {any[]} */ ([]));
		list.add(card);
		doc.setIn([...path, 'widgets'], list);
	}
}

/**
 * La cadence des images d'une carte Caméras : `options.every`, en secondes, 0 pour le direct ; `null`
 * la retire, la carte reprend son rafraîchissement.
 * @param {import('yaml').Document} doc
 * @param {CardEveryEdit} edit
 */
function writeCardEvery(doc, { desk, layout, index, every, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'cameras', screen });
	const options = card.get('options', true);
	if (every !== null) {
		if (isMap(options)) options.set('every', every);
		else card.set('options', doc.createNode({ every }, { flow: true }));
	} else if (isMap(options)) {
		options.delete('every');
		if (!options.items.length) card.delete('options');
	}
}

/**
 * Le rythme d'une carte, en secondes ; `null` la rend au rythme de son type.
 * @param {import('yaml').Document} doc
 * @param {CardRefreshEdit} edit
 */
function writeCardRefresh(doc, { desk, layout, index, type, refresh, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type, screen });
	if (refresh === null) card.delete('refresh');
	else card.set('refresh', refresh);
}

/**
 * La durée de la courbe d'une carte Onduleur, en heures ; `null` la ramène à 1 h, sans rien écrire.
 * @param {import('yaml').Document} doc
 * @param {CardRangeEdit} edit
 */
function writeCardRange(doc, { desk, layout, index, type = 'ups', range, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type, screen });
	const options = card.get('options', true);
	const def = type === 'energy' ? 24 : 1;
	if (range !== null && range !== def) {
		if (isMap(options)) options.set('range', range);
		else card.set('options', doc.createNode({ range }, { flow: true }));
	} else if (isMap(options)) {
		options.delete('range');
		if (!options.items.length) card.delete('options');
	}
}

/**
 * Écrit les réglages tarifaires de la carte Énergie dans `energy:`.
 * @param {import('yaml').Document} doc
 * @param {NonNullable<ConfigEdits['energy']>} patch
 */
function writeEnergy(doc, patch) {
	for (const [key, value] of Object.entries(patch)) {
		if (value === undefined) continue;
		if (value === null || value === '') doc.deleteIn(['energy', key]);
		else doc.setIn(['energy', key], value);
	}
	const section = doc.get('energy', true);
	if (isMap(section) && !section.items.length) doc.delete('energy');
}

/**
 * Les caméras d'une carte Caméras. Vide : elle montre celles qu'aucune autre carte du desk ne nomme.
 * Une caméra déjà nommée par une autre carte du desk est refusée : jamais deux fois la même.
 * @param {import('yaml').Document} doc
 * @param {CardCamsEdit} edit
 */
function writeCardCams(doc, { desk, layout, index, cams, screen }) {
	const { widgets, card } = findCard(doc, { desk, layout, index, type: 'cameras', screen });
	const elsewhere = new Set(
		/** @type {any[]} */ (widgets.items).flatMap((item, i) => {
			if (i === index || !isMap(item) || String(item.get('type')) !== 'cameras') return [];
			const theirs = /** @type {any} */ (item.getIn(['options', 'cams'])) ?.toJSON?.();
			return Array.isArray(theirs) ? theirs.map(String) : [];
		})
	);
	const clash = cams.find((cam) => elsewhere.has(cam));
	if (clash) throw new EditRefused(t('La caméra {clash} est déjà sur une autre carte de ce desk.', { clash }));
	const options = card.get('options', true);
	if (cams.length) {
		if (isMap(options)) options.set('cams', doc.createNode(cams, { flow: true }));
		else card.set('options', doc.createNode({ cams }, { flow: true }));
	} else if (isMap(options)) {
		options.delete('cams');
		if (!options.items.length) card.delete('options');
	}
}

/**
 * Les machines d'une carte Ressources, dans l'ordre de ses lignes. Vide : elle revient au nœud de sa source.
 * Deux cartes peuvent montrer la même machine : rien ne se confond, chacune a ses lignes.
 * @param {import('yaml').Document} doc
 * @param {CardMachinesEdit} edit
 */
function writeCardMachines(doc, { desk, layout, index, machines, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'traffic', screen });
	const options = card.get('options', true);
	if (machines.length) {
		if (isMap(options)) options.set('machines', doc.createNode(machines, { flow: true }));
		else card.set('options', doc.createNode({ machines }, { flow: true }));
	} else if (isMap(options)) {
		options.delete('machines');
		if (!options.items.length) card.delete('options');
	}
}

/**
 * Les interfaces d'une carte Débit, dans l'ordre de ses lignes. Vide : la carte n'a plus de bloc INTERFACES.
 * @param {import('yaml').Document} doc
 * @param {CardInterfacesEdit} edit
 */
function writeCardInterfaces(doc, { desk, layout, index, interfaces, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'speed', screen });
	const options = card.get('options', true);
	if (interfaces.length) {
		if (isMap(options)) options.set('interfaces', doc.createNode(interfaces, { flow: true }));
		else card.set('options', doc.createNode({ interfaces }, { flow: true }));
	} else if (isMap(options)) {
		options.delete('interfaces');
		if (!options.items.length) card.delete('options');
	}
}

/**
 * Les entités d'une carte Maison, dans l'ordre donné. Une entité déjà écrite sous sa forme longue
 * (`{ entity, name, alert }`) la garde : seul le choix change, pas ce qu'on avait réglé à la main.
 * @param {import('yaml').Document} doc
 * @param {CardEntitiesEdit} edit
 */
function writeCardEntities(doc, { desk, layout, index, entities, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'home', screen });
	const options = card.get('options', true);
	const before = isMap(options) ? options.get('entities', true) : null;
	/** @type {Map<string, unknown>} */
	const kept = new Map();
	if (isSeq(before)) {
		for (const item of before.items) {
			const id = isScalar(item) ? item.value : isMap(item) ? item.get('entity') : null;
			if (typeof id === 'string') kept.set(id, item);
		}
	}
	if (!entities.length) {
		if (isMap(options)) {
			options.delete('entities');
			if (!options.items.length) card.delete('options');
		}
		return;
	}
	const list = /** @type {import('yaml').YAMLSeq<unknown>} */ (doc.createNode([]));
	for (const id of entities) list.add(kept.get(id) ?? doc.createNode(id));
	// Une liste de chaînes tient sur une ligne ; avec des formes longues, une entité par ligne.
	list.flow = entities.every((id) => !isMap(kept.get(id)));
	if (isMap(options)) options.set('entities', list);
	else card.set('options', doc.createNode({ entities: list }, { flow: true }));
}

/**
 * Les alertes des entités d'une carte Maison, réglées depuis la colonne ALARME de son menu ENTITÉS. Une entité sans règle
 * redevient une simple chaîne, sauf si elle garde un nom à elle ; une entité absente de la carte est ignorée.
 * @param {import('yaml').Document} doc
 * @param {CardAlertsEdit} edit
 */
function writeCardAlerts(doc, { desk, layout, index, alerts, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'home', screen });
	const options = card.get('options', true);
	const list = isMap(options) ? options.get('entities', true) : null;
	if (!isSeq(list)) return;
	list.items = list.items.map((item) => {
		const id = isScalar(item) ? item.value : isMap(item) ? item.get('entity') : null;
		if (typeof id !== 'string' || !(id in alerts)) return item;
		const rule = alerts[id];
		const name = isMap(item) ? item.get('name') : undefined;
		if (rule === null && name === undefined) return doc.createNode(id);
		const node = isMap(item) ? item : doc.createNode({ entity: id }, { flow: true });
		if (rule === null) node.delete('alert');
		else node.set('alert', doc.createNode(rule, { flow: true }));
		node.flow = true;
		return node;
	});
	// Une liste de chaînes tient sur une ligne ; avec des formes longues, une entité par ligne.
	list.flow = list.items.every((item) => !isMap(item));
}

/**
 * Les vues d'une carte Hyperviseur, choisies depuis sa roue crantée : seules celles données changent.
 * @param {import('yaml').Document} doc
 * @param {CardViewsEdit} edit
 */
function writeCardViews(doc, { desk, layout, index, views, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'node', screen });
	const options = card.get('options', true);
	if (isMap(options)) {
		for (const [key, value] of Object.entries(views)) {
			if (Array.isArray(value)) {
				if (value.length) options.set(key, doc.createNode(value, { flow: true }));
				else options.delete(key);
			} else {
				options.set(key, value);
			}
		}
		if (!options.items.length) card.delete('options');
	} else {
		const cleaned = Object.fromEntries(
			Object.entries(views).filter(([, value]) => !Array.isArray(value) || value.length)
		);
		if (Object.keys(cleaned).length) card.set('options', doc.createNode(cleaned, { flow: true }));
	}
}

/**
 * Les options d'affichage d'une carte Services (`size`, `groupBy`, `compactPods`, `sort`), posées sur
 * cette carte seule afin que chaque desk garde les siennes.
 * @param {import('yaml').Document} doc
 * @param {CardServicesEdit} edit
 */
function writeCardServices(doc, { desk, layout, index, options: patch, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'services', screen });
	const options = card.get('options', true);
	if (isMap(options)) for (const [key, value] of Object.entries(patch)) options.set(key, value);
	else card.set('options', doc.createNode(patch, { flow: true }));
}

/**
 * L'adresse et le titre d'une carte Page ; `null` retire l'un ou l'autre.
 * @param {import('yaml').Document} doc
 * @param {CardFrameEdit} edit
 */
function writeCardFrame(doc, { desk, layout, index, url, title, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'frame', screen });
	let options = card.get('options', true);
	if (!isMap(options)) {
		options = doc.createNode({}, { flow: true });
		card.set('options', options);
	}
	const map = /** @type {import('yaml').YAMLMap} */ (options);
	for (const [key, value] of /** @type {const} */ ([
		['url', url],
		['title', title]
	])) {
		if (value) map.set(key, value);
		else map.delete(key);
	}
	if (!map.items.length) card.delete('options');
}

/**
 * Les champs d'une carte API (`options.view`, `list`, `fields`), un champ par ligne. Le reste de ses options
 * (`hide`, `title`…) ne bouge pas. Sans champ, le choix s'efface.
 * @param {import('yaml').Document} doc
 * @param {CardApiEdit} edit
 */
function writeCardApi(doc, { desk, layout, index, view, title, list, fields, alert, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'api', screen });
	let options = card.get('options', true);
	if (!isMap(options)) {
		if (!fields.length) return;
		options = doc.createNode({});
		card.set('options', options);
	}
	const map = /** @type {import('yaml').YAMLMap} */ (options);
	map.flow = false;
	for (const key of ['view', 'list', 'fields', 'alert']) map.delete(key);
	if (!fields.length) {
		if (!map.items.length) card.delete('options');
		return;
	}
	// Une carte aux champs nombreux se lit mieux sur plusieurs lignes, un champ par ligne.
	/** @type {any} */ (card).flow = false;
	// Le titre d'un modèle ne remplace jamais celui qu'on a donné à la carte.
	if (title && !map.has('title')) map.set('title', title);
	map.set('view', view);
	if (view === 'list' && list) map.set('list', list);
	const seq = /** @type {import('yaml').YAMLSeq<unknown>} */ (doc.createNode([]));
	for (const field of fields) {
		const item = { path: field.path, ...(field.label ? { label: field.label } : {}), ...(field.format && field.format !== 'auto' ? { format: field.format } : {}) };
		const node = doc.createNode(item);
		/** @type {any} */ (node).flow = true;
		seq.add(node);
	}
	map.set('fields', seq);
	if (alert) {
		const node = doc.createNode({
			path: alert.path,
			op: alert.op,
			value: alert.value,
			...(alert.message ? { message: alert.message } : {})
		});
		/** @type {any} */ (node).flow = true;
		map.set('alert', node);
	}
}

/**
 * Ce qu'une carte masque (`options.hide`) ; vide, la clé s'efface, et `options` avec si elle reste vide.
 * @param {import('yaml').Document} doc
 * @param {CardHideEdit} edit
 */
function writeCardHide(doc, { desk, layout, index, type, hide, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type, screen });
	const options = card.get('options', true);
	if (hide.length) {
		const list = doc.createNode(hide, { flow: true });
		if (isMap(options)) options.set('hide', list);
		else card.set('options', doc.createNode({ hide }, { flow: true }));
	} else if (isMap(options)) {
		options.delete('hide');
		if (!options.items.length) card.delete('options');
	}
}

/**
 * Change les sources d'une seule carte, désignée par son desk, sa disposition et sa place. Vide : la
 * carte revient aux sources par défaut. Deux cartes du même type ne lisent pas les mêmes sources sur
 * une disposition : elles se confondraient.
 * @param {import('yaml').Document} doc
 * @param {CardSourcesEdit} edit
 */
function writeCardSources(doc, { desk, layout, index, type, sources, screen }) {
	const { widgets, card } = findCard(doc, { desk, layout, index, type, screen });
	const wanted = dataKey(type, sources);
	const twin = /** @type {any[]} */ (isSeq(widgets) ? widgets.items : []).some((item, i) => {
		if (i === index || !isMap(item) || String(item.get('type')) !== type || item.get('id')) return false;
		const theirs = /** @type {any} */ (item.get('sources'))?.toJSON?.();
		return dataKey(type, Array.isArray(theirs) ? theirs.map(String) : undefined) === wanted;
	});
	if (twin) throw new EditRefused(t('Une autre carte de ce type lit déjà cette source sur ce desk.'));
	const before = /** @type {any} */ (card.get('sources'))?.toJSON?.();
	if (sources.length) card.set('sources', doc.createNode(sources, { flow: true }));
	else card.delete('sources');
	if (card.get('id')) return;
	renameLabelKey(doc, deskPath(doc, desk), dataKey(type, Array.isArray(before) ? before.map(String) : undefined), wanted);
}

/**
 * Un desk en étiquettes range ses cartes par clé (`home: [gallery]`) : celle qui change de source garde sa place.
 * @param {import('yaml').Document} doc
 * @param {(string | number)[]} path Le desk.
 * @param {string} from
 * @param {string} to
 */
function renameLabelKey(doc, path, from, to) {
	for (const list of ['home', 'tabs', 'pinned', 'hide']) {
		const at = [...path, 'labels', list];
		const keys = /** @type {any} */ (doc.getIn(at))?.toJSON?.();
		if (!Array.isArray(keys) || !keys.includes(from)) continue;
		const next = keys.filter((key) => key !== to).map((key) => (key === from ? to : key));
		doc.setIn(at, doc.createNode(next, { flow: true }));
	}
}

/** Les clients de la carte Téléchargements : ceux dont les derniers terminés se règlent depuis elle. */
const DOWNLOADERS = ['qbittorrent', 'transmission', 'deluge', 'sabnzbd', 'nzbget'];

/**
 * Les derniers terminés de la carte Téléchargements, réglés sur la source qu'elle lit. Seul ce qui
 * s'écarte du défaut s'écrit.
 * @param {import('yaml').Document} doc
 * @param {{ source: string, categories?: string[], count?: number }} edit
 */
function writeDownloadsDone(doc, { source, categories, count }) {
	const provider = doc.getIn(['providers', source], true);
	const kind = String(isMap(provider) ? (provider.get('kind') ?? source) : '');
	if (!isMap(provider) || !DOWNLOADERS.includes(kind)) {
		throw new EditRefused(t('Cette source n’existe plus dans le fichier.'));
	}
	if (categories?.length) provider.set('hideCategories', doc.createNode(categories, { flow: true }));
	else if (categories) provider.delete('hideCategories');
	if (count === DEFAULT_DONE_COUNT) provider.delete('doneCount');
	else if (count) provider.set('doneCount', count);
}

/**
 * Vue façade ou condensée d'une carte Switch (`options.compact`), réglée dans sa roue crantée.
 * @param {import('yaml').Document} doc
 * @param {CardSwitchEdit} edit
 */
function writeCardSwitch(doc, { desk, layout, index, compact, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'switch', screen });
	const options = card.get('options', true);
	if (compact) {
		if (isMap(options)) options.set('compact', true);
		else card.set('options', doc.createNode({ compact: true }, { flow: true }));
	} else if (isMap(options)) {
		options.delete('compact');
		if (!options.items.length) card.delete('options');
	}
}

/**
 * Vue d'une carte Stockage (`options.view`), réglée dans sa roue crantée ; `bars` est le défaut et s'efface.
 * @param {import('yaml').Document} doc
 * @param {CardStorageEdit} edit
 */
function writeCardStorage(doc, { desk, layout, index, view, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'storage', screen });
	const options = card.get('options', true);
	if (view !== 'bars') {
		if (isMap(options)) options.set('view', view);
		else card.set('options', doc.createNode({ view }, { flow: true }));
	} else if (isMap(options)) {
		options.delete('view');
		if (!options.items.length) card.delete('options');
	}
}

/**
 * Vue d'une carte Git (`options.view`), réglée dans sa roue crantée ; `auto` est le défaut et s'efface.
 * @param {import('yaml').Document} doc
 * @param {CardGitEdit} edit
 */
function writeCardGit(doc, { desk, layout, index, view, screen }) {
	const { card } = findCard(doc, { desk, layout, index, type: 'git', screen });
	const options = card.get('options', true);
	if (view !== 'auto') {
		if (isMap(options)) options.set('view', view);
		else card.set('options', doc.createNode({ view }, { flow: true }));
	} else if (isMap(options)) {
		options.delete('view');
		if (!options.items.length) card.delete('options');
	}
}

/**
 * Ports surveillés d'un switch SNMP (`providers.<source>.watch`), cochés depuis sa carte.
 * @param {import('yaml').Document} doc
 * @param {{ source: string, watch: string[] }} edit
 */
function writeSwitchWatch(doc, { source, watch }) {
	const provider = doc.getIn(['providers', source], true);
	const kind = String(isMap(provider) ? (provider.get('kind') ?? source) : '');
	if (!isMap(provider) || kind !== 'snmp') {
		throw new EditRefused(t('Cette source SNMP n’existe plus dans le fichier.'));
	}
	const unique = [...new Set(watch.map((item) => item.trim()).filter(Boolean))];
	if (unique.length) provider.set('watch', doc.createNode(unique, { flow: true }));
	else provider.delete('watch');
}

/**
 * Écrit les panels LCD configurés depuis le Studio (`/panels`), en omettant les valeurs par défaut.
 * @param {import('yaml').Document} doc
 * @param {any[]} panels
 */
function writePanels(doc, panels) {
	if (!panels.length) {
		doc.delete('panels');
		return;
	}
	const clean = panels.map((panel) => {
		/** @type {Record<string, unknown>} */
		const out = {
			id: panel.id,
			name: panel.name,
			width: panel.width,
			height: panel.height,
			cols: panel.cols,
			rows: panel.rows
		};
		if (panel.header) out.header = true;
		if (panel.arrows === false) out.arrows = false;
		if (panel.rotate) out.rotate = panel.rotate;
		if (panel.alertFullscreen === false) out.alertFullscreen = false;
		if (panel.shift === false) out.shift = false;
		if (panel.theme) out.theme = panel.theme;
		if (panel.gaugeStyle) out.gaugeStyle = panel.gaugeStyle;
		out.pages = panel.pages.map((/** @type {any} */ page) => ({
			name: page.name,
			tiles: page.tiles.map((/** @type {any} */ tile) => {
				/** @type {Record<string, unknown>} */
				const item = { type: tile.type };
				if (tile.sources?.length) item.sources = tile.sources;
				if (tile.label?.trim()) item.label = tile.label.trim();
				if (tile.colSpan && tile.colSpan > 1) item.colSpan = tile.colSpan;
				if (tile.rowSpan && tile.rowSpan > 1) item.rowSpan = tile.rowSpan;
				if (tile.gaugeStyle) item.gaugeStyle = tile.gaugeStyle;
				if (tile.type === 'node') {
					if (tile.cpu && tile.cpu !== 'bars') item.cpu = tile.cpu;
					if (tile.ram && tile.ram !== 'bars') item.ram = tile.ram;
					if (tile.stacked) item.stacked = true;
				}
				if (tile.view && tile.view !== 'default') item.view = tile.view;
				return doc.createNode(item, { flow: true });
			})
		}));
		return out;
	});
	doc.set('panels', doc.createNode(clean));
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
	// L'en-tête : en haut et ses blocs rangés d'eux-mêmes, sauf réglage. Seul ce qui s'écarte du
	// défaut s'écrit.
	if (layouts && 'header' in layouts) {
		const places = Object.fromEntries(
			Object.entries(layouts.header ?? {}).filter(
				([key, value]) => typeof value === 'number' || (key === 'side' && value === 'bottom')
			)
		);
		if (Object.keys(places).length) {
			doc.setIn(['layouts', 'header'], doc.createNode(places, { flow: true }));
		} else doc.deleteIn(['layouts', 'header']);
	}

	for (const [key, value] of Object.entries(appearance ?? {})) {
		doc.setIn(['appearance', key], value);
	}

	if (edits.ambiances?.length) {
		doc.set(
			'ambiances',
			edits.ambiances.map(({ name, values }) =>
				doc.createNode({ name, values: doc.createNode(values, { flow: true }) })
			)
		);
	} else if (edits.ambiances) doc.delete('ambiances');

	if (edits.reports) doc.set('reports', doc.createNode(edits.reports, { flow: true }));
	if (edits.diagnose !== undefined) doc.setIn(['assistant', 'diagnose'], edits.diagnose);
	if (edits.locale) doc.set('locale', edits.locale);
	if (edits.energy) writeEnergy(doc, edits.energy);

	if (edits.deskLabels) writeDeskLabels(doc, edits.deskLabels);

	if (serviceOrder) writeServiceOrder(doc, serviceOrder);
	// Avant les réglages de carte : l'un d'eux s'écrit dessus.
	if (edits.labelCard) writeLabelCard(doc, edits.labelCard);
	if (edits.cardSources) writeCardSources(doc, edits.cardSources);
	if (edits.cardCams) writeCardCams(doc, edits.cardCams);
	if (edits.cardEvery) writeCardEvery(doc, edits.cardEvery);
	if (edits.cardRange) writeCardRange(doc, edits.cardRange);
	if (edits.cardRefresh) writeCardRefresh(doc, edits.cardRefresh);
	if (edits.cardMachines) writeCardMachines(doc, edits.cardMachines);
	if (edits.cardInterfaces) writeCardInterfaces(doc, edits.cardInterfaces);
	if (edits.cardEntities) writeCardEntities(doc, edits.cardEntities);
	if (edits.cardAlerts) writeCardAlerts(doc, edits.cardAlerts);
	if (edits.cardViews) writeCardViews(doc, edits.cardViews);
	if (edits.cardSwitch) writeCardSwitch(doc, edits.cardSwitch);
	if (edits.cardStorage) writeCardStorage(doc, edits.cardStorage);
	if (edits.cardGit) writeCardGit(doc, edits.cardGit);
	if (edits.cardServices) writeCardServices(doc, edits.cardServices);
	if (edits.cardHide) writeCardHide(doc, edits.cardHide);
	if (edits.cardApi) writeCardApi(doc, edits.cardApi);
	if (edits.cardFrame) writeCardFrame(doc, edits.cardFrame);
	if (edits.deskList) writeDeskList(doc, edits.deskList);
	if (edits.deskMobile) {
		const path = [...deskPath(doc, edits.deskMobile.desk), 'mobile'];
		const { order } = edits.deskMobile;
		if (order) doc.setIn(path, doc.createNode(order, { flow: true }));
		else doc.deleteIn(path);
	}
	if (edits.downloadsDone) writeDownloadsDone(doc, edits.downloadsDone);
	if (edits.switchWatch) writeSwitchWatch(doc, edits.switchWatch);
	if (edits.panels) writePanels(doc, edits.panels);
	// Hors d'`EditsSchema` : seule l'API des actions, en mode admin, l'écrit.
	if (edits.wakeDevices) {
		doc.setIn(['actions', 'wake', 'devices'], doc.createNode(edits.wakeDevices, { flow: true }));
	}

	for (const field of /** @type {const} */ (['unwatched', 'switchedOff'])) {
		const ids = edits[field];
		if (ids?.length) doc.setIn(['topology', field], doc.createNode(ids, { flow: true }));
		else if (ids) doc.deleteIn(['topology', field]);
	}

	if (edits.title) {
		doc.set('title', edits.title);
	}

	if (edits.assistantPersona) {
		const { persona, personaPrompt: custom } = edits.assistantPersona;
		if (persona === 'normal') {
			doc.deleteIn(['assistant', 'persona']);
			doc.deleteIn(['assistant', 'personaPrompt']);
		} else {
			doc.setIn(['assistant', 'persona'], persona);
			const trimmed = (custom ?? '').trim();
			if (persona === 'custom' && trimmed) doc.setIn(['assistant', 'personaPrompt'], trimmed);
			else doc.deleteIn(['assistant', 'personaPrompt']);
		}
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

	return keepFormat(text, parseDocument(text), doc, { lineWidth: 0 });
}
