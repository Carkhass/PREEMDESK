<script>
	/**
	 * Une liste à cocher ouverte depuis une carte : les caméras d'une carte Caméras, les machines d'une
	 * carte Ressources. Un élément grisé reste visible, avec sa raison. Les éléments d'un même `group` se
	 * suivent sous son nom.
	 * @type {{
	 *   id: string,
	 *   anchor: HTMLElement | undefined,
	 *   title: string,
	 *   items: { id: string, name: string, note?: string, disabled?: string, group?: string }[],
	 *   chosen: string[],
	 *   hint: string,
	 *   busy: boolean,
	 *   error: string,
	 *   onchange: (chosen: string[]) => void
	 * }}
	 */
	let { id, anchor, title, items, chosen, hint, busy, error, onchange } = $props();

	/** @type {HTMLElement | undefined} */
	let menu = $state();

	function place() {
		if (!anchor || !menu) return;
		const box = anchor.getBoundingClientRect();
		const room = document.documentElement.clientWidth - menu.offsetWidth - 8;
		menu.style.top = `${box.bottom + 4}px`;
		menu.style.left = `${Math.max(8, Math.min(box.left, room))}px`;
	}

	/** @param {string} item */
	function toggle(item) {
		onchange(chosen.includes(item) ? chosen.filter((other) => other !== item) : [...chosen, item]);
	}
</script>

<div
	bind:this={menu}
	{id}
	popover
	class="menu font-mono"
	role="group"
	aria-label={title}
	onbeforetoggle={place}
	ontoggle={place}
>
	<p class="head cw-label">{title}</p>
	{#each items as item, i (item.id)}
		{#if item.group && item.group !== items[i - 1]?.group}
			<p class="group cw-label">{item.group}</p>
		{/if}
		<label class:off={!!item.disabled} title={item.disabled || undefined}>
			<input
				type="checkbox"
				checked={chosen.includes(item.id)}
				disabled={busy || !!item.disabled}
				onchange={() => toggle(item.id)}
			/>
			<span>{item.name}</span>
			{#if item.note}<small>{item.note}</small>{/if}
		</label>
	{/each}
	<p class="hint">{hint}</p>
	{#if error}<p class="error" role="alert">{error}</p>{/if}
</div>

<style>
	.menu {
		position: fixed;
		inset: auto;
		min-width: 12rem;
		max-width: min(18rem, calc(100vw - 1rem));
		max-height: calc(100dvh - 2rem);
		margin: 0;
		padding: 0.3rem 0.5rem 0.4rem;
		overflow-y: auto;
		border: 1px solid var(--sec);
		background: #08080c;
		color: var(--color-ink);
		font-size: 0.72rem;
		box-shadow: var(
			--no-glow,
			0 0 calc(0.8rem * var(--glow))
				color-mix(in srgb, var(--sec) min(100%, 30% * var(--glow)), transparent)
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
		margin: 0.2rem 0 0.15rem;
	}
	.group {
		margin: 0.45rem 0 0.1rem;
		color: var(--sec);
	}
	label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 1.7rem;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	label.off {
		color: var(--color-label);
		cursor: not-allowed;
	}
	small {
		flex: none;
		margin-left: auto;
		color: var(--color-label);
		font-size: 0.65rem;
	}
	input {
		flex: none;
		width: 0.9rem;
		height: 0.9rem;
		margin: 0;
		accent-color: var(--sec);
		cursor: inherit;
	}
	.hint {
		margin: 0.35rem 0 0;
		color: var(--color-label);
		font-size: 0.65rem;
	}
	.error {
		margin: 0.3rem 0 0;
		color: var(--color-red);
	}
	@media (pointer: coarse) {
		label {
			min-height: 44px;
		}
	}
</style>
