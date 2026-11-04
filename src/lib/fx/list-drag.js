/** Sous ce déplacement, c'est un simple clic. */
const START_PX = 5;

/**
 * Case qui contient un point. Dans un espace entre deux cases, aucune : l'élément reste où il est,
 * et ne saute pas d'une place à l'autre.
 * @param {{ x: number, y: number }} point
 * @param {{ left: number, top: number, width: number, height: number }[]} cells
 * @returns {number} Le rang de la case, -1 s'il n'y en a pas.
 */
export function cellAt({ x, y }, cells) {
	return cells.findIndex(
		({ left, top, width, height }) => x >= left && x < left + width && y >= top && y < top + height
	);
}

/**
 * Attrape un élément d'une grille : une copie suit le pointeur et la liste se réordonne en direct.
 * Tout se compte dans le repère de la liste, dont le desk posé sur sa table change l'échelle : les
 * positions `offset*` ignorent l'échelle et les animations, elles ne bougent pas sous le pointeur.
 * @param {PointerEvent} event
 * @param {{
 *   list: HTMLElement,
 *   item: HTMLElement,
 *   onstart: () => void,
 *   oncell: (index: number) => void,
 *   onend: (kept: boolean) => void
 * }} options
 */
export function startListDrag(event, { list, item, onstart, oncell, onend }) {
	const box = list.getBoundingClientRect();
	const scale = box.width / list.offsetWidth || 1;
	const local = (/** @type {number} */ x, /** @type {number} */ y) => ({
		x: (x - box.left) / scale + list.scrollLeft,
		y: (y - box.top) / scale + list.scrollTop
	});
	const start = local(event.clientX, event.clientY);
	const grabX = start.x - item.offsetLeft;
	const grabY = start.y - item.offsetTop;
	const startX = event.clientX;
	const startY = event.clientY;
	/** @type {HTMLElement | null} */
	let ghost = null;

	function lift() {
		ghost = /** @type {HTMLElement} */ (item.cloneNode(true));
		ghost.removeAttribute('data-cell');
		ghost.classList.add('list-ghost');
		ghost.style.width = `${item.offsetWidth}px`;
		ghost.style.height = `${item.offsetHeight}px`;
		list.append(ghost);
		onstart();
	}

	/** @param {PointerEvent} moved */
	const move = (moved) => {
		if (!ghost) {
			if (Math.hypot(moved.clientX - startX, moved.clientY - startY) < START_PX) return;
			lift();
		}
		const point = local(moved.clientX, moved.clientY);
		/** @type {HTMLElement} */ (ghost).style.transform =
			`translate(${point.x - grabX}px, ${point.y - grabY}px)`;
		const cells = /** @type {HTMLElement[]} */ ([...list.querySelectorAll(':scope > [data-cell]')]);
		const index = cellAt(
			point,
			cells.map((cell) => ({
				left: cell.offsetLeft,
				top: cell.offsetTop,
				width: cell.offsetWidth,
				height: cell.offsetHeight
			}))
		);
		if (index !== -1) oncell(index);
	};

	/** @param {boolean} kept */
	const stop = (kept) => {
		removeEventListener('pointermove', move);
		removeEventListener('pointerup', up);
		removeEventListener('pointercancel', cancel);
		removeEventListener('keydown', key, true);
		ghost?.remove();
		if (ghost) onend(kept);
	};
	const up = () => stop(true);
	const cancel = () => stop(false);
	const key = (/** @type {KeyboardEvent} */ pressed) => {
		if (pressed.key !== 'Escape') return;
		pressed.stopPropagation();
		stop(false);
	};
	addEventListener('pointermove', move);
	addEventListener('pointerup', up);
	addEventListener('pointercancel', cancel);
	// En capture : Échap annule ce glissement, pas davantage.
	addEventListener('keydown', key, true);
}
