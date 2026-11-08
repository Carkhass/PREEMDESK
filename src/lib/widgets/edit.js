import { DEFAULT_TABS, MAX_HEIGHT, MIN_HEIGHTS } from './types.js';

/**
 * Opérations du mode édition : chacune rend une nouvelle disposition, sans toucher à l'ancienne.
 * @typedef {import('./layout.js').SlotConfig & { col: number }} SlotConfig Une carte d'une disposition en colonnes.
 * @typedef {{ columns: string[], widgets: SlotConfig[] }} EditableLayout
 * @typedef {{ col: number, row?: 'bottom', index: number, side?: 'left' | 'right' }} DropTarget
 */

const MIN_COLUMN_REM = 14;
const MAX_COLUMN_REM = 44;
export const MAX_COLUMNS = 4;
const MAX_GROW = 4;
const NEW_COLUMN = '24rem';
/** Côté d'une case de la grille d'édition : les colonnes s'y calent. */
export const CELL_REM = 2;
/**
 * Rangées de la grille des hauteurs, les mêmes sur tous les desks et à toute résolution : une carte de
 * n cases occupe toujours la même part de la hauteur de l'écran, d'un desk à l'autre.
 */
export const GRID_ROWS = 40;
/** Écart entre deux cartes, en rem : la grille des hauteurs en tient compte (une carte de n cases fait n cases moins un écart). */
export const GAP_REM = 0.75;
/** Une carte plus étroite ne se partage pas : ses deux moitiés seraient illisibles. */
const MIN_SHARED_PX = 360;
const SIDE_ZONE = 0.25;

/**
 * Widgets d'une même zone, dans l'ordre : leur position dans la liste fait l'ordre d'affichage.
 * @param {SlotConfig[]} widgets
 * @param {number} col
 * @param {'bottom' | undefined} row
 */
function zone(widgets, col, row) {
	return widgets.filter((widget) => widget.col === col && widget.row === row);
}

/**
 * Retire une carte de la liste. Si elle ouvrait une rangée, sa voisine prend sa place en tête.
 * @param {SlotConfig[]} widgets
 * @param {number} index
 */
function detach(widgets, index) {
	const moved = widgets[index];
	const others = widgets.filter((_, i) => i !== index);
	const next = others.slice(index).find((w) => w.col === moved.col && w.row === moved.row);
	if (next?.beside && !moved.beside) {
		others[others.indexOf(next)] = { ...next, beside: undefined };
	}
	return others;
}

/**
 * Place un widget dans une zone, à un rang donné parmi ses voisins, ou à côté de l'un d'eux.
 * @param {EditableLayout} layout
 * @param {number} from Indice dans `widgets`.
 * @param {DropTarget} target
 * @returns {EditableLayout}
 */
export function moveWidget(layout, from, { col, row, index, side }) {
	const moved = layout.widgets[from];
	if (!moved) return layout;
	const others = detach(layout.widgets, from);
	const neighbours = zone(others, col, row);
	const placed = {
		...moved,
		col,
		row,
		beside: undefined,
		// Une carte étalée revient à sa colonne si elle quitte le bas du tableau.
		span: row === 'bottom' && !side ? moved.span : undefined
	};

	const anchor = side ? neighbours[index] : undefined;
	if (anchor) {
		const at = others.indexOf(anchor);
		if (side === 'right') {
			return {
				...layout,
				widgets: [...others.slice(0, at + 1), { ...placed, beside: true }, ...others.slice(at + 1)]
			};
		}
		return {
			...layout,
			widgets: [
				...others.slice(0, at),
				{ ...placed, beside: anchor.beside },
				{ ...anchor, beside: true },
				...others.slice(at + 1)
			]
		};
	}

	// Entre deux rangées seulement : une rangée ne se coupe pas en y glissant une carte.
	let rank = index;
	while (neighbours[rank]?.beside) rank += 1;
	const before = neighbours[rank];
	const at = before
		? others.indexOf(before)
		: neighbours.length
			? others.indexOf(neighbours[neighbours.length - 1]) + 1
			: others.length;
	return { ...layout, widgets: [...others.slice(0, at), placed, ...others.slice(at)] };
}

/**
 * Place une carte à côté de la précédente de sa zone, ou l'en sépare.
 * @param {EditableLayout} layout
 * @param {number} index
 * @returns {EditableLayout}
 */
export function toggleBeside(layout, index) {
	const widget = layout.widgets[index];
	if (!widget || zone(layout.widgets, widget.col, widget.row).indexOf(widget) < 1) return layout;
	const widgets = [...layout.widgets];
	widgets[index] = { ...widget, beside: widget.beside ? undefined : true };
	return { ...layout, widgets };
}

/**
 * La carte a-t-elle une voisine précédente à rejoindre ?
 * @param {EditableLayout} layout
 * @param {number} index
 */
export function canSitBeside(layout, index) {
	const widget = layout.widgets[index];
	return Boolean(widget) && zone(layout.widgets, widget.col, widget.row).indexOf(widget) > 0;
}

/**
 * Rangées d'une colonne, de haut en bas, avec ce que chacune peut céder.
 * @param {EditableLayout} layout
 * @param {number} col
 * @param {(index: number) => number} measured Hauteur à l'écran d'une carte, en cases.
 * @param {(type: string) => boolean} isFill La carte prend-elle la place libre de sa colonne ?
 */
function columnRows(layout, col, measured, isFill) {
	/** @param {SlotConfig} widget */
	const minOf = (widget) => /** @type {Record<string, number>} */ (MIN_HEIGHTS)[widget.type] ?? 1;
	/** @type {number[][]} */
	const groups = [];
	layout.widgets.forEach((widget, index) => {
		if (widget.col !== col || widget.row) return;
		if (widget.beside && groups.length) groups[groups.length - 1].push(index);
		else groups.push([index]);
	});
	const bottom = layout.widgets.flatMap((widget, index) =>
		widget.col === col && widget.row === 'bottom' ? [index] : []
	);
	if (bottom.length) groups.push(bottom);

	return groups.map((indexes) => {
		const widgets = indexes.map((index) => layout.widgets[index]);
		const rows = Math.max(...indexes.map(measured));
		const kind = widgets.some((widget) => widget.height)
			? 'sized'
			: widgets.some((widget) => isFill(widget.type))
				? 'fill'
				: 'auto';
		return {
			indexes,
			rows,
			kind,
			// Sans hauteur réglée, une carte suit son contenu : elle ne descend pas en dessous.
			min: kind === 'auto' ? rows : Math.max(...widgets.map(minOf))
		};
	});
}

/**
 * Déplace la frontière entre deux rangées d'une colonne. Le total ne change pas : ce qu'une rangée
 * gagne vient de la place libre sous la pile, puis de ses voisines, la plus proche d'abord. Les autres
 * bords restent où ils sont, et la grille n'a aucune raison de bouger.
 * @param {EditableLayout} layout
 * @param {number} index Carte tirée.
 * @param {'top' | 'bottom'} edge Bord tiré.
 * @param {number} delta Cases, vers le bas si positif.
 * @param {{
 *   measured: (index: number) => number,
 *   total: number,
 *   isFill: (type: string) => boolean
 * }} grid État de la colonne au début du geste.
 * @returns {EditableLayout}
 */
export function moveEdge(layout, index, edge, delta, { measured, total, isFill }) {
	const widget = layout.widgets[index];
	if (!widget) return layout;
	const rows = columnRows(layout, widget.col, measured, isFill);
	const at = rows.findIndex((row) => row.indexes.includes(index));
	if (at === -1) return layout;
	const boundary = edge === 'bottom' ? at + 1 : at;
	// Le haut de la première rangée est le haut du tableau : il ne bouge pas.
	if (boundary === 0) return layout;

	const free = Math.max(0, total - rows.reduce((sum, row) => sum + row.rows, 0));
	const heights = rows.map((row) => row.rows);
	const wanted = Math.round(delta);

	/** @param {typeof rows} list La plus proche d'abord. @param {number} amount */
	const take = (list, amount) => {
		let left = amount;
		for (const row of list) {
			const at_ = rows.indexOf(row);
			const given = Math.min(left, Math.max(0, heights[at_] - row.min));
			heights[at_] -= given;
			left -= given;
		}
		return amount - left;
	};

	if (wanted > 0) {
		// La frontière descend : la rangée du dessus grandit, ce qui est dessous cède.
		const room = Math.min(wanted, MAX_HEIGHT - heights[boundary - 1]);
		const fromFree = Math.min(room, free);
		const taken = fromFree + take(rows.slice(boundary), room - fromFree);
		heights[boundary - 1] += taken;
	} else if (wanted < 0) {
		// La frontière remonte : la rangée du dessous grandit, ce qui est dessus cède.
		const taken = take(rows.slice(0, boundary).reverse(), -wanted);
		if (boundary < rows.length) heights[boundary] += taken;
	}

	const widgets = [...layout.widgets];
	rows.forEach((row, i) => {
		if (heights[i] === row.rows) return;
		const dragged = row.indexes.includes(index);
		// Une carte extensible prend d'elle-même ce qui reste : inutile de la figer sans raison.
		if (row.kind === 'fill' && !dragged) return;
		const targets = row.indexes.filter((at_) => layout.widgets[at_].height);
		for (const target of targets.length ? targets : [row.indexes[0]]) {
			widgets[target] = { ...widgets[target], height: heights[i] };
		}
	});
	return { ...layout, widgets };
}

/**
 * Déplacement au clavier : haut et bas dans la pile, gauche et droite d'une colonne à l'autre.
 * @param {EditableLayout} layout
 * @param {number} from
 * @param {'up' | 'down' | 'left' | 'right'} direction
 * @returns {EditableLayout}
 */
export function nudgeWidget(layout, from, direction) {
	const widget = layout.widgets[from];
	if (!widget) return layout;
	const siblings = zone(layout.widgets, widget.col, widget.row);
	const rank = siblings.indexOf(widget);
	if (direction === 'up' || direction === 'down') {
		const index = rank + (direction === 'up' ? -1 : 1);
		if (index < 0 || index >= siblings.length) return layout;
		return moveWidget(layout, from, { col: widget.col, row: widget.row, index });
	}
	const col = widget.col + (direction === 'left' ? -1 : 1);
	if (col < 1 || col > layout.columns.length) return layout;
	return moveWidget(layout, from, { col, row: widget.row, index: rank });
}

/**
 * Retire un widget : il retourne dans la bibliothèque.
 * @param {EditableLayout} layout
 * @param {number} index
 * @returns {EditableLayout}
 */
export function removeWidget(layout, index) {
	if (!layout.widgets[index]) return layout;
	return { ...layout, widgets: detach(layout.widgets, index) };
}

/**
 * Ajoute un widget en haut de la dernière colonne, où il se voit sans décaler la grande carte.
 * @param {EditableLayout} layout
 * @param {string} type
 * @returns {EditableLayout}
 */
export function addWidget(layout, type) {
	const col = layout.columns.length;
	/** @type {SlotConfig} */
	const widget = { type, col };
	// Une carte à onglets peut se répéter : chacune garde son identité quand on la déplace.
	if (type === 'tabs') {
		const taken = new Set(layout.widgets.map((other) => other.id));
		let rank = layout.widgets.filter((other) => other.type === 'tabs').length + 1;
		while (taken.has(`tabs-${rank}`)) rank += 1;
		widget.id = `tabs-${rank}`;
		widget.tabs = [...DEFAULT_TABS];
	}
	const at = layout.widgets.findIndex((other) => other.col === col && !other.row);
	const position = at === -1 ? layout.widgets.length : at;
	return {
		...layout,
		widgets: [...layout.widgets.slice(0, position), widget, ...layout.widgets.slice(position)]
	};
}

/**
 * Ajoute ou retire un onglet. Une carte à onglets en garde toujours au moins un.
 * @param {EditableLayout} layout
 * @param {number} index
 * @param {string} type
 * @returns {EditableLayout}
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
 * @param {EditableLayout} layout
 * @param {number} index
 * @param {string} type
 * @param {-1 | 1} delta
 * @returns {EditableLayout}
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
 * Un desk neuf : les colonnes du premier, avec ce qui sert partout, les alertes et le terminal.
 * @param {string[]} columns
 * @param {string[]} takenIds
 * @param {number} number Numéro à afficher.
 */
export function newDesk(columns, takenIds, number) {
	let rank = number;
	while (takenIds.includes(`desk-${rank}`)) rank += 1;
	const col = columns.length;
	return {
		id: `desk-${rank}`,
		name: `DESK ${number}`,
		desktop: {
			columns: [...columns],
			widgets: [
				{ type: 'alerts', col },
				{ type: 'terminal', col }
			]
		},
		wide: null
	};
}

/**
 * Largeur en colonnes, en boucle. Une carte étalée passe en bas du tableau, seul endroit où elle
 * peut chevaucher les piles voisines.
 * @param {EditableLayout} layout
 * @param {number} index
 * @returns {EditableLayout}
 */
export function cycleSpan(layout, index) {
	const widget = layout.widgets[index];
	if (!widget) return layout;
	const free = layout.columns.length - widget.col + 1;
	const next = (widget.span ?? 1) + 1;
	const span = next > free ? 1 : next;
	const widgets = [...layout.widgets];
	widgets[index] =
		span > 1
			? { ...widget, span, row: 'bottom', beside: undefined }
			: { ...widget, span: undefined };
	return { ...layout, widgets };
}

/**
 * Hauteur d'une carte en cases, bornée par le minimum de son type. `null` la rend à son contenu.
 * @param {EditableLayout} layout
 * @param {number} index
 * @param {number | null} height
 * @returns {EditableLayout}
 */
export function setHeight(layout, index, height) {
	const widget = layout.widgets[index];
	if (!widget) return layout;
	const min = /** @type {Record<string, number>} */ (MIN_HEIGHTS)[widget.type] ?? 1;
	const widgets = [...layout.widgets];
	widgets[index] = {
		...widget,
		height: height === null ? undefined : Math.min(MAX_HEIGHT, Math.max(min, Math.round(height)))
	};
	return { ...layout, widgets };
}

/**
 * Déplace la séparation entre deux colonnes. La colonne élastique (`1fr`) absorbe la différence :
 * on règle celle des deux qui a une largeur fixe.
 * @param {string[]} columns
 * @param {number} gutter Rang de la colonne à gauche de la séparation, à partir de 0.
 * @param {number} deltaRem Vers la droite si positif.
 * @returns {string[]}
 */
export function resizeColumns(columns, gutter, deltaRem) {
	const left = parseFloat(columns[gutter]);
	const right = parseFloat(columns[gutter + 1]);
	const leftFixed = columns[gutter]?.endsWith('rem');
	const target = leftFixed ? gutter : gutter + 1;
	const current = leftFixed ? left : right;
	if (!Number.isFinite(current) || !columns[target]?.endsWith('rem')) return columns;
	const next = current + (leftFixed ? deltaRem : -deltaRem);
	const width = snapWidth(next);
	return columns.map((column, i) => (i === target ? `${width}rem` : column));
}

/** @param {number} rem */
const snapWidth = (rem) =>
	Math.round(Math.min(MAX_COLUMN_REM, Math.max(MIN_COLUMN_REM, rem)) / CELL_REM) * CELL_REM;

/**
 * La première et la dernière colonne ont-elles la même largeur ? Le mode édition le signale.
 * @param {string[]} columns
 */
export function columnsMatch(columns) {
	const last = columns.at(-1);
	return columns.length >= 3 && columns[0].endsWith('rem') && columns[0] === last;
}

/**
 * @param {EditableLayout} layout
 * @returns {EditableLayout}
 */
export function addColumn(layout) {
	if (layout.columns.length >= MAX_COLUMNS) return layout;
	return { ...layout, columns: [...layout.columns, NEW_COLUMN] };
}

/**
 * Retire la dernière colonne, seulement si elle est vide et qu'une élastique reste.
 * @param {EditableLayout} layout
 * @returns {EditableLayout}
 */
export function removeLastColumn(layout) {
	const last = layout.columns.length;
	const reaches = (/** @type {SlotConfig} */ w) => w.col + (w.span ?? 1) - 1 >= last;
	const rest = layout.columns.slice(0, -1);
	if (last <= 1 || layout.widgets.some(reaches) || !rest.includes('1fr')) return layout;
	return { ...layout, columns: rest };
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
 * Où tombe une carte, à partir du pointeur et des boîtes à l'écran. Sur le bord d'une carte assez
 * large, elle se place à côté ; ailleurs, au-dessus ou en dessous de la rangée entière.
 * @typedef {{ top: number, bottom: number, left?: number, right?: number, beside?: boolean }} SlotBox
 * @param {{ x: number, y: number }} point
 * @param {{
 *   col: number,
 *   left: number,
 *   right: number,
 *   slots: SlotBox[],
 *   bottom?: { left: number, right: number, top: number, bottom: number, slots: { left: number, right: number }[] }
 * }[]} columns
 * @returns {DropTarget | null}
 */
export function dropTarget({ x, y }, columns) {
	const column = columns.find((c) => x >= c.left && x <= c.right);
	if (!column) return null;
	const { bottom, slots } = column;
	if (bottom && y >= bottom.top && y <= bottom.bottom) {
		const index = bottom.slots.findIndex((slot) => x < (slot.left + slot.right) / 2);
		return {
			col: column.col,
			row: 'bottom',
			index: index === -1 ? bottom.slots.length : index
		};
	}

	const hit = slots.findIndex(
		(s) =>
			s.left !== undefined &&
			s.right !== undefined &&
			x >= s.left &&
			x <= s.right &&
			y >= s.top &&
			y <= s.bottom
	);
	if (hit !== -1) {
		const slot = slots[hit];
		const width = /** @type {number} */ (slot.right) - /** @type {number} */ (slot.left);
		if (width >= MIN_SHARED_PX) {
			if (x < /** @type {number} */ (slot.left) + width * SIDE_ZONE) {
				return { col: column.col, index: hit, side: 'left' };
			}
			if (x > /** @type {number} */ (slot.right) - width * SIDE_ZONE) {
				return { col: column.col, index: hit, side: 'right' };
			}
		}
		let rank = hit;
		if (y < (slot.top + slot.bottom) / 2) {
			while (rank > 0 && slots[rank].beside) rank -= 1;
			return { col: column.col, index: rank };
		}
		while (slots[rank + 1]?.beside) rank += 1;
		return { col: column.col, index: rank + 1 };
	}
	const index = slots.findIndex((slot) => y < (slot.top + slot.bottom) / 2);
	return { col: column.col, index: index === -1 ? slots.length : index };
}
