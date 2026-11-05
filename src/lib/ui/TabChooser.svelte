<script>
	import { TAB_LABELS, TAB_TYPES } from '#lib/widgets/types.js';

	/**
	 * Choix des onglets d'une carte : une liste, près du bouton qui l'ouvre. En mode édition, rien n'est
	 * écrit avant ENREGISTRER ; sinon, l'écriture se fait à sa fermeture (`onclose`).
	 * @type {{
	 *   tabs: string[],
	 *   available: string[],
	 *   anchor?: HTMLElement | null,
	 *   message?: string,
	 *   ontoggle: (type: string) => void,
	 *   onmove: (type: string, delta: -1 | 1) => void,
	 *   onclose?: () => void
	 * }}
	 */
	let { tabs, available, anchor = null, message = '', ontoggle, onmove, onclose } = $props();

	/** @param {string} type */
	const hasSource = (type) => !available.length || available.includes(type);
	// Les onglets choisis d'abord, dans leur ordre ; puis ce qu'on peut encore ajouter.
	const rows = $derived([
		...tabs,
		...TAB_TYPES.filter((type) => !tabs.includes(type) && hasSource(type))
	]);

	/** @type {HTMLElement | undefined} */
	let menu = $state();

	const MARGIN_PX = 8;
	/** Sous le bouton, ou au-dessus s'il n'y a pas la place. */
	function place() {
		if (!anchor || !menu) return;
		const box = anchor.getBoundingClientRect();
		const room = document.documentElement.clientWidth - menu.offsetWidth - MARGIN_PX;
		const below = box.bottom + 4;
		const fits = below + menu.offsetHeight <= innerHeight - MARGIN_PX;
		menu.style.left = `${Math.max(MARGIN_PX, Math.min(box.left, room))}px`;
		menu.style.top = `${fits ? below : Math.max(MARGIN_PX, box.top - menu.offsetHeight - 4)}px`;
	}

	/** @param {ToggleEvent} event */
	function ontogglemenu(event) {
		place();
		if (event.newState === 'closed') onclose?.();
	}
</script>

<div
	bind:this={menu}
	id="edit-tabs"
	popover
	class="chooser cw-menu font-mono"
	role="dialog"
	aria-label="Onglets de la carte"
	onbeforetoggle={place}
	ontoggle={ontogglemenu}
>
	{#if message}<p class="message" role="alert">{message}</p>{/if}
	{#each rows as type (type)}
		{@const chosen = tabs.includes(type)}
		{@const position = tabs.indexOf(type)}
		<div class="row">
			<label class="pick">
				<input
					type="checkbox"
					checked={chosen}
					disabled={chosen && tabs.length === 1}
					onchange={() => ontoggle(type)}
				/>
				<span>{TAB_LABELS[type]}</span>
			</label>
			{#if chosen}
				<button
					type="button"
					class="cmd arrow"
					disabled={position === 0}
					aria-label="Avancer {TAB_LABELS[type]}"
					onclick={() => onmove(type, -1)}>←</button
				>
				<button
					type="button"
					class="cmd arrow"
					disabled={position === tabs.length - 1}
					aria-label="Reculer {TAB_LABELS[type]}"
					onclick={() => onmove(type, 1)}>→</button
				>
			{/if}
		</div>
	{/each}
</div>

<style>
	.chooser {
		position: fixed;
		inset: auto;
		width: min(17rem, calc(100vw - 1rem));
		max-height: calc(100dvh - 1rem);
		margin: 0;
		padding: 0.2rem 0.5rem;
		overflow-y: auto;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
		font-size: 0.74rem;
	}
	.message {
		margin: 0.3rem 0;
		color: var(--color-bright);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}
	.row + .row {
		border-top: 1px solid var(--color-line);
	}
	.pick {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--hit);
		color: var(--color-bright);
		cursor: pointer;
	}
	.pick input {
		flex: none;
		width: 1rem;
		height: 1rem;
		accent-color: var(--acc);
	}
	.cmd {
		min-height: 2rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
		font-weight: 700;
	}
	.cmd:hover:not(:disabled) {
		border-color: var(--acc);
	}
	.cmd:disabled {
		color: var(--color-label);
	}
	.arrow {
		min-width: 2rem;
		padding: 0;
	}
	@media (pointer: coarse) {
		.cmd,
		.arrow {
			min-width: 44px;
			min-height: 44px;
		}
	}
</style>
