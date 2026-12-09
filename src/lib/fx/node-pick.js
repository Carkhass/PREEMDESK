import { playUi } from './ui-sound.js';

/**
 * La machine choisie d'un clic, partagée par les widgets qui montrent le même graphe (Topologie, Flux).
 * Elle se relâche seule, ce temps après que le pointeur a quitté ces widgets.
 */
export const PICK_RELEASE_MS = 15000;

/**
 * @param {(id: string | null) => void} onchange
 * @param {number} [releaseMs]
 */
export function createNodePick(onchange, releaseMs = PICK_RELEASE_MS) {
	/** @type {string | null} */
	let current = null;
	/** Pointeur ou clavier dans un des widgets : rien ne se relâche tout seul. */
	let held = false;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer;

	/** @param {string | null} id */
	function set(id) {
		clearTimeout(timer);
		current = id;
		onchange(id);
		if (id && !held) timer = setTimeout(() => set(null), releaseMs);
	}
	return {
		/** Un clic choisit sa cible ; un clic sur la même, ou à côté, relâche. @param {string | null} id */
		toggle(id) {
			const next = !id || id === current ? null : id;
			if (next !== current) playUi('tick');
			set(next);
		},
		clear() {
			set(null);
		},
		hold() {
			held = true;
			clearTimeout(timer);
		},
		letGo() {
			held = false;
			clearTimeout(timer);
			if (current) timer = setTimeout(() => set(null), releaseMs);
		},
		get current() {
			return current;
		}
	};
}

/**
 * Tient le choix tant que le pointeur ou le clavier est dans l'élément.
 * Un doigt ne « sort » jamais d'une carte : pour lui, le délai part dès le contact.
 * @param {HTMLElement} node
 * @param {ReturnType<typeof createNodePick> | undefined} initial
 */
export function holdNodePick(node, initial) {
	let pick = initial;
	let byKeyboard = false;
	/** @param {PointerEvent} event */
	const enter = (event) => {
		pick?.hold();
		if (event.pointerType !== 'mouse') pick?.letGo();
	};
	/** @param {PointerEvent} event */
	const leave = (event) => {
		if (event.pointerType === 'mouse') pick?.letGo();
	};
	/** @param {FocusEvent} event */
	const focusIn = (event) => {
		// Un clic donne aussi le focus : seul le clavier doit retenir le choix.
		if (!(/** @type {HTMLElement} */ (event.target).matches(':focus-visible'))) return;
		byKeyboard = true;
		pick?.hold();
	};
	/** @param {FocusEvent} event */
	const focusOut = (event) => {
		if (!byKeyboard || node.contains(/** @type {Node | null} */ (event.relatedTarget))) return;
		byKeyboard = false;
		pick?.letGo();
	};
	/** @param {KeyboardEvent} event */
	const key = (event) => {
		if (event.key !== 'Escape' || !pick?.current) return;
		event.stopPropagation();
		pick.clear();
	};
	node.addEventListener('pointerenter', enter);
	node.addEventListener('pointerdown', enter);
	node.addEventListener('pointerleave', leave);
	node.addEventListener('focusin', focusIn);
	node.addEventListener('focusout', focusOut);
	node.addEventListener('keydown', key);
	return {
		/** @param {ReturnType<typeof createNodePick> | undefined} next */
		update(next) {
			pick = next;
		},
		destroy() {
			node.removeEventListener('pointerenter', enter);
			node.removeEventListener('pointerdown', enter);
			node.removeEventListener('pointerleave', leave);
			node.removeEventListener('focusin', focusIn);
			node.removeEventListener('focusout', focusOut);
			node.removeEventListener('keydown', key);
		}
	};
}
