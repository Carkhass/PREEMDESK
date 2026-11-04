<script>
	/**
	 * Le sélecteur de desks : un numéro et un nom, comme les bureaux d'un système.
	 * @type {{
	 *   desks: { id: string, name: string }[],
	 *   current: number,
	 *   onselect: (index: number) => void,
	 *   onadd?: () => void
	 * }}
	 */
	let { desks, current, onselect, onadd } = $props();
</script>

<nav class="desks font-mono" aria-label="Desks">
	{#each desks as desk, i (desk.id)}
		<button
			type="button"
			class="desk-btn"
			aria-current={i === current ? 'page' : undefined}
			onclick={() => onselect(i)}
		>
			<span class="num">{i + 1}</span>{desk.name}
		</button>
	{/each}
	{#if onadd}
		<button type="button" class="desk-btn plus" aria-label="Ajouter un desk" onclick={onadd}
			>+</button
		>
	{/if}
</nav>

<style>
	.desks {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: stretch;
		gap: 0.25rem;
		font-size: 0.72rem;
		letter-spacing: 0.12em;
	}
	.desk-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--hit);
		padding: 0 0.8rem 0 0.35rem;
		border: 1px solid var(--color-line);
		background: rgb(0 0 0 / 0.55);
		color: var(--color-label);
		cursor: pointer;
		clip-path: polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 0 100%);
	}
	.desk-btn:hover {
		color: #fff;
		border-color: var(--color-label);
	}
	.num {
		display: grid;
		place-items: center;
		width: 1.4rem;
		height: 1.4rem;
		background: rgb(255 255 255 / 0.07);
		color: var(--color-bright);
		font-weight: 700;
	}
	.desk-btn[aria-current='page'] {
		border-color: var(--acc);
		color: #fff;
		font-weight: 700;
	}
	.desk-btn[aria-current='page'] .num {
		background: var(--acc-fill);
		color: #000;
	}
	.plus {
		justify-content: center;
		width: var(--hit);
		padding: 0;
		font-size: 1rem;
	}
</style>
