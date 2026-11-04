<script>
	import { TAB_LABELS, TAB_TYPES } from '#lib/widgets/types.js';

	/**
	 * Choix des onglets d'une carte. Comme le reste du mode édition, rien n'est écrit avant ENREGISTRER.
	 * @type {{
	 *   tabs: string[],
	 *   available: string[],
	 *   ontoggle: (type: string) => void,
	 *   onmove: (type: string, delta: -1 | 1) => void
	 * }}
	 */
	let { tabs, available, ontoggle, onmove } = $props();

	/** Assez hautes pour leur propre carte seulement : on dit pourquoi plutôt que de les cacher. */
	const TOO_TALL = [
		{ type: 'topology', label: 'TOPOLOGIE' },
		{ type: 'services', label: 'SERVICES' },
		{ type: 'terminal', label: 'TERMINAL' }
	];

	/** @param {string} type */
	const hasSource = (type) => !available.length || available.includes(type);
	// Les onglets choisis d'abord, dans leur ordre ; puis le reste.
	const rows = $derived([...tabs, ...TAB_TYPES.filter((type) => !tabs.includes(type))]);
</script>

<div
	id="edit-tabs"
	popover
	class="chooser font-mono"
	role="dialog"
	aria-label="Onglets de la carte"
>
	<div class="head">
		<strong>ONGLETS DE CETTE CARTE</strong>
		<button type="button" class="cmd" popovertarget="edit-tabs" popovertargetaction="hide"
			>FERMER</button
		>
	</div>
	{#each rows as type (type)}
		{@const chosen = tabs.includes(type)}
		{@const position = tabs.indexOf(type)}
		<div class="row">
			<label class="pick" class:off={!hasSource(type)}>
				<input
					type="checkbox"
					checked={chosen}
					disabled={!hasSource(type) || (chosen && tabs.length === 1)}
					onchange={() => ontoggle(type)}
				/>
				<span>{TAB_LABELS[type]}</span>
				{#if !hasSource(type)}<small>aucune source configurée</small>{/if}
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
	{#each TOO_TALL as item (item.type)}
		<div class="row">
			<label class="pick off">
				<input type="checkbox" disabled />
				<span>{item.label}</span>
				<small>trop haute pour un onglet</small>
			</label>
		</div>
	{/each}
</div>

<style>
	.chooser {
		position: fixed;
		inset: 4.5rem 1.25rem auto auto;
		width: min(26rem, calc(100vw - 2.5rem));
		max-height: calc(100dvh - 5.5rem);
		margin: 0;
		padding: 0.8rem;
		overflow-y: auto;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
		font-size: 0.8rem;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 0.5rem;
	}
	strong {
		color: var(--color-bright);
		letter-spacing: 0.12em;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-height: var(--hit);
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
	.pick.off {
		color: var(--color-label);
		cursor: not-allowed;
	}
	small {
		margin-left: auto;
		font-size: 0.68rem;
	}
	.cmd {
		min-height: var(--hit);
		padding: 0 0.7rem;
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
		min-width: var(--hit);
		padding: 0;
	}
</style>
