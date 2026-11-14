<script>
	/**
	 * Le choix des caméras d'une carte. Une caméra qu'une autre carte du desk nomme reste visible mais
	 * grisée : jamais deux fois la même. Tout décocher rend la carte aux caméras que personne ne nomme.
	 * @type {{
	 *   id: string,
	 *   anchor: HTMLElement | undefined,
	 *   cams: { id: string, name: string }[],
	 *   chosen: string[],
	 *   taken: string[],
	 *   busy: boolean,
	 *   error: string,
	 *   onchange: (cams: string[]) => void
	 * }}
	 */
	let { id, anchor, cams, chosen, taken, busy, error, onchange } = $props();

	/** @type {HTMLElement | undefined} */
	let menu = $state();

	function place() {
		if (!anchor || !menu) return;
		const box = anchor.getBoundingClientRect();
		const room = document.documentElement.clientWidth - menu.offsetWidth - 8;
		menu.style.top = `${box.bottom + 4}px`;
		menu.style.left = `${Math.max(8, Math.min(box.left, room))}px`;
	}

	/** @param {string} cam */
	function toggle(cam) {
		onchange(chosen.includes(cam) ? chosen.filter((name) => name !== cam) : [...chosen, cam]);
	}
</script>

<div
	bind:this={menu}
	{id}
	popover
	class="menu font-mono"
	role="group"
	aria-label="Caméras de cette carte"
	onbeforetoggle={place}
	ontoggle={place}
>
	<p class="head cw-label">Caméras de la carte</p>
	{#each cams as cam (cam.id)}
		{@const elsewhere = taken.includes(cam.id)}
		<label class:elsewhere title={elsewhere ? 'Déjà sur une autre carte de ce desk' : undefined}>
			<input
				type="checkbox"
				checked={chosen.includes(cam.id)}
				disabled={busy || elsewhere}
				onchange={() => toggle(cam.id)}
			/>
			<span>{cam.name}</span>
			{#if elsewhere}<small>autre carte</small>{/if}
		</label>
	{/each}
	<p class="hint">
		{chosen.length ? '' : 'Rien de coché : '}la carte montre {chosen.length
			? 'les caméras cochées'
			: 'celles qu’aucune autre carte ne montre'}.
	</p>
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
	label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 1.7rem;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	label.elsewhere {
		color: var(--color-label);
		cursor: not-allowed;
	}
	small {
		margin-left: auto;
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
