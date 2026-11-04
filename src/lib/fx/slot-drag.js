import { dropTarget } from '#lib/widgets/edit.js';

/** Sous ce déplacement, c'est un simple clic. */
const START_PX = 5;
/** Le tableau se réorganise sous la carte : on le laisse se poser avant de recalculer. */
const SETTLE_MS = 240;
const SETTLE_PX = 6;

/**
 * Boîte d'une carte, avec ce qu'il faut pour reconnaître les rangées côte à côte.
 * @param {Element} slot
 */
function slotBox(slot) {
	const { left, right, top, bottom } = slot.getBoundingClientRect();
	return { left, right, top, bottom, beside: slot.parentElement?.firstElementChild !== slot };
}

/**
 * Lit les colonnes telles qu'à l'écran, sans la carte déplacée : les rangs ne comptent que ses voisines.
 * @param {HTMLElement} desk
 */
function readColumns(desk) {
	const others = (/** @type {Element} */ parent, /** @type {string} */ selector) =>
		[...parent.querySelectorAll(selector)].filter((slot) => !slot.matches('.placeholder'));
	return [...desk.querySelectorAll('[data-col]')].map((element) => {
		const column = /** @type {HTMLElement} */ (element);
		const box = column.getBoundingClientRect();
		const zone = column.querySelector(':scope > [data-bottom]');
		const zoneBox = zone?.getBoundingClientRect();
		const slots = others(column, ':scope > [data-slot], :scope > [data-row] > [data-slot]');
		return {
			col: Number(column.dataset.col),
			left: box.left,
			right: box.right,
			slots: slots.map((slot) => {
				const inRow = slot.parentElement?.matches('[data-row]');
				return { ...slotBox(slot), beside: Boolean(inRow) && slotBox(slot).beside };
			}),
			bottom:
				zone && zoneBox
					? {
							left: zoneBox.left,
							right: zoneBox.right,
							top: zoneBox.top,
							bottom: zoneBox.bottom,
							slots: others(zone, ':scope > [data-slot]').map(slotBox)
						}
					: undefined
		};
	});
}

/**
 * Attrape une carte : une copie suit le pointeur, et le tableau montre l'emplacement en direct.
 * @param {PointerEvent} event
 * @param {{
 *   desk: HTMLElement,
 *   root: HTMLElement,
 *   element: HTMLElement,
 *   onstart: () => void,
 *   onpreview: (target: import('#lib/widgets/edit.js').DropTarget) => void,
 *   onend: (kept: boolean) => void
 * }} options
 */
export function startSlotDrag(event, { desk, root, element, onstart, onpreview, onend }) {
	const box = element.getBoundingClientRect();
	// La copie vit hors du desk posé sur sa table : elle reprend elle-même son échelle.
	const scale = box.width / element.offsetWidth || 1;
	const grabX = event.clientX - box.left;
	const grabY = event.clientY - box.top;
	const startX = event.clientX;
	const startY = event.clientY;
	/** @type {HTMLElement | null} */
	let ghost = null;
	let lastTarget = '';
	let settledAt = 0;
	let settledX = startX;
	let settledY = startY;
	let frame = 0;

	function lift() {
		ghost = /** @type {HTMLElement} */ (element.cloneNode(true));
		ghost.querySelector('.editor')?.remove();
		ghost.querySelector('.frozen-badge')?.remove();
		ghost.classList.add('slot-ghost');
		ghost.removeAttribute('data-slot');
		ghost.style.width = `${element.offsetWidth}px`;
		ghost.style.height = `${element.offsetHeight}px`;
		ghost.style.transformOrigin = '0 0';
		root.append(ghost);
		onstart();
	}

	/** @param {PointerEvent} moved */
	const move = (moved) => {
		const { clientX: x, clientY: y } = moved;
		if (!ghost) {
			if (Math.hypot(x - startX, y - startY) < START_PX) return;
			lift();
		}
		/** @type {HTMLElement} */ (ghost).style.transform =
			`translate(${x - grabX}px, ${y - grabY}px) scale(${scale})`;

		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			const now = performance.now();
			if (now - settledAt < SETTLE_MS) return;
			if (lastTarget && Math.hypot(x - settledX, y - settledY) < SETTLE_PX) return;
			// Sur sa propre place, la carte y reste : sinon elle sauterait d'une cible à l'autre.
			const place = desk.querySelector('.placeholder')?.getBoundingClientRect();
			if (place && x >= place.left && x <= place.right && y >= place.top && y <= place.bottom)
				return;
			const target = dropTarget({ x, y }, readColumns(desk));
			const signature = JSON.stringify(target);
			if (!target || signature === lastTarget) return;
			lastTarget = signature;
			settledAt = now;
			settledX = x;
			settledY = y;
			onpreview(target);
		});
	};

	/** @param {boolean} kept */
	const stop = (kept) => {
		cancelAnimationFrame(frame);
		removeEventListener('pointermove', move);
		removeEventListener('pointerup', up);
		removeEventListener('pointercancel', cancel);
		removeEventListener('keydown', key);
		ghost?.remove();
		if (ghost) onend(kept);
	};
	const up = () => stop(true);
	const cancel = () => stop(false);
	const key = (/** @type {KeyboardEvent} */ pressed) => {
		if (pressed.key === 'Escape') stop(false);
	};
	addEventListener('pointermove', move);
	addEventListener('pointerup', up);
	addEventListener('pointercancel', cancel);
	addEventListener('keydown', key);
}
