<script>
	import { MAX_DONE_COUNT } from '#lib/config/instances.js';

	/**
	 * Le réglage des derniers terminés : combien en montrer, et de quelles catégories. Chaque case
	 * décochée masque la sienne ; une catégorie créée plus tard s'affiche d'elle-même.
	 * @type {{
	 *   id: string,
	 *   anchor: HTMLElement | undefined,
	 *   categories: string[],
	 *   hidden: string[],
	 *   count: number,
	 *   busy: boolean,
	 *   error: string,
	 *   ontoggle: (category: string) => void,
	 *   oncount: (count: number) => void
	 * }}
	 */
	let { id, anchor, categories, hidden, count, busy, error, ontoggle, oncount } = $props();

	const COUNTS = Array.from({ length: MAX_DONE_COUNT }, (_, i) => i + 1);

	/** @type {HTMLElement | undefined} */
	let menu = $state();

	function place() {
		if (!anchor || !menu) return;
		const box = anchor.getBoundingClientRect();
		const room = document.documentElement.clientWidth - menu.offsetWidth - 8;
		menu.style.top = `${box.bottom + 4}px`;
		menu.style.left = `${Math.max(8, Math.min(box.left, room))}px`;
	}
</script>

<div
	bind:this={menu}
	{id}
	popover
	class="menu font-mono"
	role="group"
	aria-label="Réglage des derniers terminés"
	onbeforetoggle={place}
	ontoggle={place}
>
	<label class="count">
		<span class="cw-label">Nombre</span>
		<select
			value={count}
			disabled={busy}
			onchange={(event) => oncount(Number(event.currentTarget.value))}
		>
			{#each COUNTS as value (value)}<option {value}>{value}</option>{/each}
		</select>
	</label>
	{#if categories.length}<p class="head cw-label">Catégories</p>{/if}
	{#each categories as category (category)}
		<label>
			<input
				type="checkbox"
				checked={!hidden.includes(category)}
				disabled={busy}
				onchange={() => ontoggle(category)}
			/>
			<span>{category || 'sans catégorie'}</span>
		</label>
	{/each}
	{#if error}<p class="error" role="alert">{error}</p>{/if}
</div>

<style>
	.menu {
		position: fixed;
		inset: auto;
		min-width: 11rem;
		max-width: calc(100vw - 1rem);
		max-height: calc(100dvh - 2rem);
		margin: 0;
		padding: 0.3rem 0.5rem 0.4rem;
		overflow-y: auto;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
		font-size: 0.72rem;
		box-shadow: var(
			--no-glow,
			0 0 calc(0.8rem * var(--glow))
				color-mix(in srgb, var(--acc) min(100%, 30% * var(--glow)), transparent)
		);
	}
	.menu:popover-open {
		display: flex;
		flex-direction: column;
	}
	.menu:not(:popover-open) {
		display: none;
	}
	.head {
		margin: 0.45rem 0 0.15rem;
	}
	.count {
		justify-content: space-between;
	}
	select {
		min-height: 1.5rem;
		padding: 0 0.3rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
		cursor: pointer;
	}
	select:focus-visible {
		outline: 1px solid var(--acc);
		outline-offset: -1px;
	}
	label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 1.7rem;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	input {
		flex: none;
		width: 0.9rem;
		height: 0.9rem;
		margin: 0;
		accent-color: var(--acc);
		cursor: inherit;
	}
	.error {
		margin: 0.3rem 0 0;
		color: var(--color-red);
	}
	@media (pointer: coarse) {
		label,
		select {
			min-height: 44px;
		}
	}
</style>
