<script>
	import { untrack } from 'svelte';
	import SourceFields from './SourceFields.svelte';
	import { formValues, sourceValues } from './source-values.js';
	import { refresh, send } from './send.js';

	/**
	 * @type {{
	 *   source: import('#lib/config/sources.js').Source,
	 *   state: { id?: string, configured: boolean, values: Record<string, any>, secrets: Record<string, { set: boolean, env: string | null, locked: boolean }> },
	 *   revision: number,
	 *   onclose: () => void
	 * }}
	 */
	let { source, state: stored, revision, onclose } = $props();

	/** Le formulaire part des valeurs reçues à l'ouverture ; un secret part toujours vide. */
	let form = $state(untrack(() => formValues(source, stored)));
	let errors = $state(/** @type {Record<string, string>} */ ({}));
	let message = $state('');
	let tone = $state(/** @type {'ok' | 'bad' | ''} */ (''));
	let busy = $state(false);
	let confirming = $state(false);
	/**
	 * Ce que le test propose de reprendre dans un champ : l'empreinte d'une machine SSH, à valider.
	 * @type {{ field: string, value: string, label: string } | null}
	 */
	let suggest = $state(null);

	const values = () => sourceValues(source, form);
	/** La source visée : son nom sous `providers`, et son service. */
	const target = () => ({ id: stored.id ?? source.id, kind: source.id });

	/** @param {string} text @param {'ok' | 'bad'} kind */
	function say(text, kind) {
		message = text;
		tone = kind;
	}

	/** @param {{ field: string, message: string }[] | undefined} list */
	function showErrors(list) {
		errors = Object.fromEntries((list ?? []).map((error) => [error.field, error.message]));
		const known = new Set(source.fields.map((field) => field.key));
		const general = (list ?? []).find((error) => !known.has(error.field));
		say(general?.message ?? 'À corriger avant de continuer.', 'bad');
	}

	async function test() {
		busy = true;
		errors = {};
		say('Essai en cours…', 'ok');
		const result = await send('/api/settings/test', { ...target(), values: values() });
		busy = false;
		suggest = result.suggest ?? null;
		if (result.errors?.length) showErrors(result.errors);
		else say(result.message ?? (result.ok ? 'Connecté.' : 'Échec.'), result.ok ? 'ok' : 'bad');
	}

	/** @param {SubmitEvent} event */
	async function save(event) {
		event.preventDefault();
		busy = true;
		errors = {};
		message = '';
		const result = await send('/api/settings/source', {
			revision,
			...target(),
			values: values()
		});
		busy = false;
		if (result.ok) {
			for (const field of source.fields) if (field.kind === 'secret') form[field.key] = '';
			say('Enregistré.', 'ok');
			await refresh();
		} else if (result.errors?.length) showErrors(result.errors);
		else say(result.message ?? 'Refusé.', 'bad');
	}

	async function remove() {
		busy = true;
		const result = await send('/api/settings/source', { revision, ...target(), remove: true });
		busy = false;
		confirming = false;
		if (result.ok) {
			onclose();
			await refresh();
		} else say(result.message ?? 'Refusé.', 'bad');
	}
</script>

<form class="sheet" onsubmit={save} autocomplete="off">
	<p class="help">{source.help}</p>
	<SourceFields {source} {stored} bind:form {errors} />

	<p class="status font-mono" class:ok={tone === 'ok'} class:bad={tone === 'bad'} role="status">
		{message}
	</p>
	<div class="foot">
		<div class="cw-chain">
			<button type="button" class="cmd cw-chain-item" disabled={busy} onclick={test}>TESTER</button>
			{#if suggest}
				{@const { field, value, label } = suggest}
				<button
					type="button"
					class="cmd cw-chain-item"
					onclick={() => {
						form[field] = value;
						suggest = null;
						say('Reprise dans le formulaire : ENREGISTRER pour la garder, puis TESTER.', 'ok');
					}}>{label}</button
				>
			{/if}
			<button type="submit" class="cmd save cw-chain-item" disabled={busy}>ENREGISTRER</button>
		</div>
		<div class="cw-chain ml-auto">
			{#if stored.configured}
				{#if confirming}
					<button type="button" class="cmd danger cw-chain-item" disabled={busy} onclick={remove}
						>CONFIRMER</button
					>
					<button type="button" class="cmd cw-chain-item" onclick={() => (confirming = false)}
						>GARDER</button
					>
				{:else}
					<button type="button" class="cmd cw-chain-item" onclick={() => (confirming = true)}
						>RETIRER</button
					>
				{/if}
			{/if}
			{#if !confirming}
				<button type="button" class="cmd cw-chain-item" onclick={onclose}>FERMER</button>
			{/if}
		</div>
	</div>
</form>

<style>
	.sheet {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding: 0.7rem 0.3rem 0.9rem;
	}
	.help {
		margin: 0;
		color: var(--color-ink);
		font-size: 0.9rem;
	}
	.status {
		min-height: 1.1rem;
		margin: 0;
		font-size: 0.75rem;
	}
	.status.ok {
		color: var(--color-green);
	}
	.status.bad {
		color: var(--color-red);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.cmd {
		min-height: 2.2rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.72rem;
	}
	.cmd:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.2);
		color: #fff;
	}
	.cmd:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.save,
	.save:hover:not(:disabled) {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	.danger,
	.danger:hover:not(:disabled) {
		background: var(--color-red);
		color: #fff;
		font-weight: 700;
	}
	@media (pointer: coarse) {
		.cmd {
			min-height: 44px;
		}
	}
</style>
