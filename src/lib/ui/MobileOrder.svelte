<script>
	import { onMount } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	/**
	 * L'ordre des cartes d'un desk sur téléphone, de haut en bas. Le téléphone y arrive par son bouton
	 * d'édition, le desktop par le menu des desks ; rien d'autre ne change que l'ordre de la pile.
	 * @type {{
	 *   name: string,
	 *   items: { key: string, title: string }[],
	 *   own: boolean,
	 *   onsave: (order: string[] | null) => Promise<string>,
	 *   onclose: () => void
	 * }}
	 */
	let { name, items, own, onsave, onclose } = $props();

	// Une copie à soi : rien ne s'écrit avant ENREGISTRER.
	// svelte-ignore state_referenced_locally
	let list = $state([...items]);
	let busy = $state(false);
	let failure = $state('');
	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();

	onMount(() => dialog?.showModal());

	/** @param {number} index @param {-1 | 1} delta */
	function move(index, delta) {
		const next = [...list];
		[next[index], next[index + delta]] = [next[index + delta], next[index]];
		list = next;
	}

	/** @param {string[] | null} order */
	async function save(order) {
		busy = true;
		failure = await onsave(order);
		busy = false;
		if (!failure) dialog?.close();
	}
</script>

<dialog
	bind:this={dialog}
	class="cw-panel cw-settings order"
	aria-label={t('Ordre mobile de {name}', { name })}
	{onclose}
>
	<div class="head flex items-center justify-between gap-3">
		<h2 class="cw-tag">MOBILE // {name}</h2>
		<button type="button" class="close font-mono text-data" onclick={() => dialog?.close()}
			>{t('ANNULER')}</button
		>
	</div>
	<p class="m-0 font-mono text-micro leading-snug text-label">
		{t(
			'Ordre des cartes sur mobile, de haut en bas. La disposition sur ordinateur n’est pas modifiée.'
		)}
	</p>
	<ol class="rows" aria-busy={busy}>
		{#each list as item, i (item.key)}
			<li class="row">
				<span class="num font-mono">{i + 1}</span>
				<span class="title font-mono">{item.title}</span>
				<button
					type="button"
					class="act"
					aria-label={t('Monter {name}', { name: item.title })}
					disabled={busy || i === 0}
					onclick={() => move(i, -1)}>↑</button
				>
				<button
					type="button"
					class="act"
					aria-label={t('Descendre {name}', { name: item.title })}
					disabled={busy || i === list.length - 1}
					onclick={() => move(i, 1)}>↓</button
				>
			</li>
		{/each}
	</ol>
	<div class="foot flex flex-wrap items-center gap-2">
		<button
			type="button"
			class="save font-mono text-data"
			disabled={busy}
			onclick={() => save(list.map((item) => item.key))}>{t('ENREGISTRER')}</button
		>
		{#if own}
			<button
				type="button"
				class="close font-mono text-data"
				disabled={busy}
				title={t('Réinitialiser l’ordre de ce desk pour reprendre l’ordre commun.')}
				onclick={() => save(null)}>{t('ORDRE COMMUN')}</button
			>
		{/if}
	</div>
	{#if failure}<p class="m-0 font-mono text-micro text-warn" role="alert">{failure}</p>{/if}
</dialog>

<style>
	/* Au centre de l'écran (cw-panel le mettrait dans le flux) ; seule la liste défile, ENREGISTRER
	   reste en vue. */
	.order {
		position: fixed;
		inset: 0;
		width: min(26rem, calc(100vw - 1rem));
		height: fit-content;
		max-height: calc(100dvh - 2rem);
		margin: auto;
	}
	.order::backdrop {
		background: rgb(0 0 0 / 0.7);
	}
	.rows {
		display: grid;
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		scrollbar-gutter: stable;
		gap: 0.25rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.num {
		width: 1.5rem;
		color: var(--color-label);
		text-align: right;
	}
	/* Un nom long passe à la ligne : rien n'est coupé. */
	.title {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	/* Les commandes du menu des desks : même bord, même cible. */
	.act,
	.save,
	.close {
		min-width: var(--hit);
		min-height: var(--hit);
	}
	.act,
	.close {
		border: 1px solid var(--color-line);
		background: transparent;
		color: var(--color-bright);
	}
	.act:hover:not(:disabled),
	.close:hover:not(:disabled) {
		border-color: var(--acc);
	}
	.act:disabled {
		opacity: 0.35;
	}
	.save {
		padding-inline: 1rem;
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
		letter-spacing: 0.14em;
	}
	.close {
		padding-inline: 0.75rem;
	}
</style>
