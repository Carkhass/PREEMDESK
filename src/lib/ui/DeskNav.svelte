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

<nav class="desks cw-chain" aria-label="Desks">
	{#each desks as desk, i (desk.id)}
		<button
			type="button"
			class="desk-btn cw-chain-item"
			aria-current={i === current ? 'page' : undefined}
			onclick={() => onselect(i)}
		>
			<span class="num">{i + 1}</span>{desk.name}
		</button>
	{/each}
	{#if onadd}
		<button
			type="button"
			class="desk-btn plus cw-chain-item"
			aria-label="Ajouter un desk"
			onclick={onadd}>+</button
		>
	{/if}
</nav>

<style>
	/* La forme des onglets de carte, en plus grand : c'est la navigation de toute la page. */
	.desks {
		flex: none;
	}
	/* Sur le fond de la page, plus sombre qu'une carte : il leur faut plus de présence. */
	.desk-btn {
		min-height: 2.2rem;
		background: rgb(255 255 255 / 0.13);
		font-size: 0.72rem;
	}
	.desk-btn:hover {
		background: rgb(255 255 255 / 0.2);
	}
	.desk-btn[aria-current='page'] {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	.num {
		font-weight: 700;
	}
	.desk-btn:not([aria-current='page']) .num {
		color: var(--color-bright);
	}
	.plus {
		font-size: 1rem;
	}
	/* Au doigt : cible de 44 px, fond sur la bande du milieu, comme les onglets des cartes. */
	@media (pointer: coarse) {
		.desk-btn {
			min-height: 44px;
		}
		.desk-btn,
		.desk-btn:hover,
		.desk-btn[aria-current='page'] {
			background-clip: padding-box;
		}
	}
</style>
