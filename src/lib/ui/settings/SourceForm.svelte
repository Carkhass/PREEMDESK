<script>
	import { untrack } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	import SourceFields from './SourceFields.svelte';
	import { formValues, sourceValues } from './source-values.js';
	import { refresh, send } from './send.js';
	import { groupsWithout, tileNameOf, tileNamed } from './linked.js';

	/**
	 * @type {{
	 *   source: import('#lib/config/sources.js').Source,
	 *   state: { id?: string, configured: boolean, values: Record<string, any>, secrets: Record<string, { set: boolean, env: string | null, locked: boolean }> },
	 *   revision: number,
	 *   groups?: import('./linked.js').Groups,
	 *   onclose: () => void
	 * }}
	 */
	let { source, state: stored, revision, groups = [], onclose } = $props();

	/** Le formulaire part des valeurs reçues à l'ouverture ; un secret part toujours vide. */
	let form = $state(untrack(() => formValues(source, stored)));
	let errors = $state(/** @type {Record<string, string>} */ ({}));
	let message = $state('');
	let tone = $state(/** @type {'ok' | 'bad' | ''} */ (''));
	let busy = $state(false);
	let confirming = $state(false);

	const values = () => sourceValues(source, form);
	/** La source visée : son nom sous `providers`, et son service. */
	const target = () => ({ id: stored.id ?? source.id, kind: source.id });
	/** Sa tuile dans Services, ajoutée avec elle : retirer l'API propose de la retirer aussi. */
	const tile = $derived(
		stored.configured ? tileNamed(groups, tileNameOf(source.name, target().id, source.id)) : null
	);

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
		say(general?.message ?? t('À corriger avant de continuer.'), 'bad');
	}

	async function test() {
		busy = true;
		errors = {};
		say(t('Essai en cours…'), 'ok');
		const result = await send('/api/settings/test', { ...target(), values: values() });
		busy = false;
		if (result.errors?.length) showErrors(result.errors);
		else
			say(result.message ?? (result.ok ? t('Connecté.') : t('Échec.')), result.ok ? 'ok' : 'bad');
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
			say(t('Enregistré.'), 'ok');
			await refresh();
		} else if (result.errors?.length) showErrors(result.errors);
		else say(result.message ?? t('Refusé.'), 'bad');
	}

	/** @param {boolean} [withTile] Retire aussi sa tuile de Services. */
	async function remove(withTile = false) {
		busy = true;
		const result = await send('/api/settings/source', { revision, ...target(), remove: true });
		if (result.ok && withTile && tile) {
			const cleared = await send('/api/settings/services', {
				revision: /** @type {any} */ (result).revision,
				groups: groupsWithout(groups, tile.name)
			});
			if (!cleared.ok) {
				busy = false;
				confirming = false;
				say(
					t('API retirée, mais pas sa tuile : {reason}.', {
						reason: cleared.message ?? t('refusée')
					}),
					'bad'
				);
				await refresh();
				return;
			}
		}
		busy = false;
		confirming = false;
		if (result.ok) {
			onclose();
			await refresh();
		} else say(result.message ?? t('Refusé.'), 'bad');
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
			<button type="button" class="cmd cw-chain-item" disabled={busy} onclick={test}
				>{t('TESTER')}</button
			>
			<button type="submit" class="cmd save cw-chain-item" disabled={busy}
				>{t('ENREGISTRER')}</button
			>
			{#if stored.configured && source.cards?.length}
				<a
					class="cmd cw-chain-item"
					href="/?cards={encodeURIComponent(target().id)}"
					data-sveltekit-reload>{t('VOIR SES CARTES')}</a
				>
			{/if}
		</div>
		<div class="cw-chain ml-auto">
			{#if stored.configured}
				{#if confirming && tile}
					<button
						type="button"
						class="cmd danger cw-chain-item"
						disabled={busy}
						onclick={() => remove(true)}>{t('API ET TUILE')}</button
					>
					<button type="button" class="cmd cw-chain-item" disabled={busy} onclick={() => remove()}
						>{t('API SEULE')}</button
					>
					<button type="button" class="cmd cw-chain-item" onclick={() => (confirming = false)}
						>{t('GARDER')}</button
					>
				{:else if confirming}
					<button
						type="button"
						class="cmd danger cw-chain-item"
						disabled={busy}
						onclick={() => remove()}>{t('CONFIRMER')}</button
					>
					<button type="button" class="cmd cw-chain-item" onclick={() => (confirming = false)}
						>{t('GARDER')}</button
					>
				{:else}
					<button type="button" class="cmd cw-chain-item" onclick={() => (confirming = true)}
						>{t('RETIRER')}</button
					>
				{/if}
			{/if}
			{#if !confirming}
				<button type="button" class="cmd cw-chain-item" onclick={onclose}>{t('FERMER')}</button>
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
