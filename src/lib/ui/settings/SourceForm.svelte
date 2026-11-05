<script>
	import { untrack } from 'svelte';
	import { refresh, send } from './send.js';

	/**
	 * @type {{
	 *   source: import('#lib/config/sources.js').Source,
	 *   state: { configured: boolean, values: Record<string, any>, secrets: Record<string, { set: boolean, env: string | null, locked: boolean }> },
	 *   revision: number,
	 *   onclose: () => void
	 * }}
	 */
	let { source, state: stored, revision, onclose } = $props();

	/** Le formulaire part des valeurs reçues à l'ouverture ; un secret part toujours vide. */
	let form = $state(
		untrack(() =>
			Object.fromEntries(
				source.fields.map((field) => {
					if (field.kind === 'secret') return [field.key, ''];
					const value = stored.values[field.key];
					if (field.kind === 'list') return [field.key, (value ?? []).join(', ')];
					if (field.kind === 'bool') return [field.key, value === true];
					return [field.key, value ?? ''];
				})
			)
		)
	);
	let errors = $state(/** @type {Record<string, string>} */ ({}));
	let message = $state('');
	let tone = $state(/** @type {'ok' | 'bad' | ''} */ (''));
	let busy = $state(false);
	let confirming = $state(false);

	const values = () =>
		Object.fromEntries(
			source.fields.map((field) => [
				field.key,
				field.kind === 'list'
					? String(form[field.key])
							.split(',')
							.map((item) => item.trim())
							.filter(Boolean)
					: form[field.key]
			])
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
		say(general?.message ?? 'À corriger avant de continuer.', 'bad');
	}

	async function test() {
		busy = true;
		errors = {};
		say('Essai en cours…', 'ok');
		const result = await send('/api/settings/test', { id: source.id, values: values() });
		busy = false;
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
			id: source.id,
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
		const result = await send('/api/settings/source', { revision, id: source.id, remove: true });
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
	{#each source.fields as field (field.key)}
		{@const secret = stored.secrets[field.key]}
		{#if field.kind === 'bool'}
			<label class="check">
				<input type="checkbox" bind:checked={form[field.key]} />
				<span>{field.label}</span>
			</label>
		{:else}
			<label class="field">
				<span class="label">
					{field.label}{field.required ? ' *' : ''}
					{#if secret?.env}<span class="env">.env : {secret.env}</span>{/if}
				</span>
				{#if field.kind === 'secret'}
					<input
						class="input font-mono"
						class:wrong={errors[field.key]}
						type="password"
						autocomplete="new-password"
						disabled={secret?.locked}
						placeholder={secret?.locked
							? "imposée par l'environnement du serveur"
							: secret?.set
								? 'définie : laisse vide pour la garder'
								: 'à renseigner'}
						aria-invalid={Boolean(errors[field.key])}
						bind:value={form[field.key]}
					/>
				{:else}
					<input
						class="input font-mono"
						class:wrong={errors[field.key]}
						type="text"
						inputmode={field.kind === 'url' ? 'url' : undefined}
						placeholder={field.kind === 'url' ? 'http://192.168.1.10:8080' : ''}
						aria-invalid={Boolean(errors[field.key])}
						bind:value={form[field.key]}
					/>
				{/if}
				{#if errors[field.key]}
					<span class="error font-mono">{errors[field.key]}</span>
				{:else if field.help}
					<span class="hint">{field.help}</span>
				{/if}
			</label>
		{/if}
	{/each}

	<p class="status font-mono" class:ok={tone === 'ok'} class:bad={tone === 'bad'} role="status">
		{message}
	</p>
	<div class="foot">
		<div class="cw-chain">
			<button type="button" class="cmd cw-chain-item" disabled={busy} onclick={test}>TESTER</button>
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
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.label {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0 0.6rem;
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.72rem;
	}
	.env {
		font-size: 0.68rem;
	}
	.input {
		min-width: 0;
		min-height: var(--hit);
		padding: 0 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.82rem;
	}
	.input::placeholder {
		color: var(--color-label);
	}
	.input:focus-visible {
		border-color: var(--acc);
		outline: 1px solid var(--acc);
	}
	.input:disabled {
		opacity: 0.6;
	}
	.input.wrong {
		border-color: var(--color-red);
	}
	.hint {
		color: var(--color-label);
		font-size: 0.8rem;
	}
	.error {
		color: var(--color-red);
		font-size: 0.72rem;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--hit);
		color: var(--color-bright);
		font-size: 0.9rem;
	}
	.check input {
		accent-color: var(--acc);
		width: 1.1rem;
		height: 1.1rem;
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
