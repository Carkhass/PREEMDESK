<script>
	import { untrack } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	import SourceFields from './SourceFields.svelte';
	import { formValues } from './source-values.js';
	import { refresh, send } from './send.js';
	import { NOTIFY_FORMS, notifyFields } from '#lib/notify/fields.js';

	/**
	 * Une destination des notifications, ajoutée (`stored` absent) ou modifiée. Ses champs sont ceux d'une
	 * source : un secret arrive vide et, laissé vide, reste tel qu'enregistré (dans `.env`).
	 * @type {{
	 *   stored?: { index: number, kind: string, values: Record<string, any>, secrets: Record<string, { set: boolean, env: string | null, locked: boolean }> },
	 *   revision: number,
	 *   onclose: () => void
	 * }}
	 */
	let { stored, revision, onclose } = $props();

	let kind = $state(untrack(() => stored?.kind ?? ''));
	/** Le service choisi, sous la forme que `SourceFields` affiche. */
	const source = $derived(
		/** @type {import('#lib/config/sources.js').Source} */ (
			/** @type {unknown} */ ({
				id: `notify-${kind}`,
				name: NOTIFY_FORMS[kind]?.name ?? kind,
				fields: notifyFields(kind)
			})
		)
	);
	let form = $state(/** @type {Record<string, any>} */ ({}));
	$effect.pre(() => {
		const next = source;
		form = untrack(() => formValues(next, stored));
	});
	let errors = $state(/** @type {Record<string, string>} */ ({}));
	let message = $state('');
	let tone = $state(/** @type {'ok' | 'bad' | ''} */ (''));
	let busy = $state(false);
	let confirming = $state(false);

	/** @param {string} text @param {'ok' | 'bad'} level */
	function say(text, level) {
		message = text;
		tone = level;
	}

	/** @param {SubmitEvent} event */
	async function save(event) {
		event.preventDefault();
		busy = true;
		errors = {};
		message = '';
		const result = await send(
			'/api/settings/notify',
			{ revision, index: stored?.index ?? null, kind, values: form },
			'PUT'
		);
		busy = false;
		if (result.ok) {
			for (const field of source.fields) if (field.kind === 'secret') form[field.key] = '';
			await refresh();
			if (stored) say(t('Enregistré. Clique sur ENVOYER UN ESSAI pour tester la réception.'), 'ok');
			else onclose();
		} else if (result.errors?.length) {
			errors = Object.fromEntries(result.errors.map((error) => [error.field, error.message]));
			const known = new Set(source.fields.map((field) => field.key));
			say(
				result.errors.find((error) => !known.has(error.field))?.message ?? t('À corriger.'),
				'bad'
			);
		} else say(result.message ?? t('Refusé.'), 'bad');
	}

	async function remove() {
		if (!stored) return;
		busy = true;
		const result = await send('/api/settings/notify', { revision, index: stored.index }, 'DELETE');
		busy = false;
		confirming = false;
		if (result.ok) {
			onclose();
			await refresh();
		} else say(result.message ?? t('Refusé.'), 'bad');
	}
</script>

<form class="sheet" onsubmit={save} autocomplete="off">
	{#if !stored}
		<div class="kinds" role="group" aria-label={t('Service de notification')}>
			<span class="label">{t('Service')}</span>
			<div class="cw-chain">
				{#each Object.entries(NOTIFY_FORMS) as [id, entry] (id)}
					<button
						type="button"
						class="cmd cw-chain-item"
						aria-pressed={kind === id}
						onclick={() => (kind = id)}>{entry.name.toUpperCase()}</button
					>
				{/each}
			</div>
		</div>
	{/if}
	{#if kind}
		<SourceFields {source} stored={stored ?? { secrets: {} }} bind:form {errors} />
	{/if}

	<p class="status font-mono" class:ok={tone === 'ok'} class:bad={tone === 'bad'} role="status">
		{message}
	</p>
	<div class="foot">
		<div class="cw-chain">
			<button type="submit" class="cmd save cw-chain-item" disabled={busy || !kind}
				>{stored ? t('ENREGISTRER') : t('AJOUTER')}</button
			>
		</div>
		<div class="cw-chain ml-auto">
			{#if stored}
				{#if confirming}
					<button type="button" class="cmd danger cw-chain-item" disabled={busy} onclick={remove}
						>{t('CONFIRMER')}</button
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
	.kinds {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.kinds .cw-chain {
		flex-wrap: wrap;
	}
	.label {
		color: var(--color-label);
		font-size: 0.8rem;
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
	.cmd[aria-pressed='true'] {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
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
