<script>
	import { t } from '#lib/i18n/t.js';
	import { send } from './send.js';
	/**
	 * Les champs d'une source, tels que le catalogue les décrit : ceux de l'onglet API et ceux de la
	 * section Connexion d'un service sont les mêmes. Un secret arrive toujours vide ; vide, il reste tel
	 * qu'enregistré.
	 * @type {{
	 *   source: import('#lib/config/sources.js').Source,
	 *   stored: { secrets: Record<string, { set: boolean, env: string | null, locked: boolean }> } | undefined,
	 *   form: Record<string, any>,
	 *   errors: Record<string, string>,
	 *   skip?: string[]
	 * }}
	 */
	let { source, stored, form = $bindable(), errors, skip = [] } = $props();

	const fields = $derived(
		source.fields.filter((field) => !skip.includes(field.key) && (!field.when || field.when(form)))
	);
	/** Le port habituel du service, dit sous son adresse : on l'oublie facilement. */
	const defaultPort = $derived(source.address ? new URL(source.address).port : '');

	// L'appairage d'une Freebox : la box affiche la demande, on la valide sur son écran. Le jeton reste au
	// serveur ; le champ reçoit seulement sa référence, que l'enregistrement échange contre lui.
	let pairing = $state('');
	let pairNote = $state('');
	let pairBad = $state(false);
	async function pair() {
		pairBad = false;
		pairNote = t('Demande envoyée…');
		pairing = 'wait';
		const started = await send('/api/settings/freebox', { url: String(form.url ?? '').trim() });
		if (!started.ok) {
			pairing = '';
			pairBad = true;
			pairNote = started.message ?? t('Refusé.');
			return;
		}
		const id = /** @type {any} */ (started).id;
		pairNote = t('Valide d’un ✓ sur l’écran de la Freebox…');
		const until = Date.now() + 3 * 60_000;
		while (Date.now() < until) {
			await new Promise((resolve) => setTimeout(resolve, 2000));
			const result = /** @type {any} */ (await send('/api/settings/freebox', { id }));
			if (!result.ok) {
				pairing = '';
				pairBad = true;
				pairNote = result.message ?? t('Serveur injoignable.');
				return;
			}
			if (result.status === 'pending') continue;
			if (result.status === 'granted') {
				form.key = `pairing:${id}`;
				pairNote = t('Appairée. Clique sur ENREGISTRER pour garder le jeton (dans .env).');
			} else {
				pairBad = true;
				pairNote =
					result.status === 'denied'
						? t('Refusée sur la box.')
						: result.status === 'timeout'
							? t('Pas de réponse sur la box à temps : recommence.')
							: t('Appairage perdu : recommence.');
			}
			pairing = '';
			return;
		}
		pairBad = true;
		pairNote = t('Toujours aucune réponse sur la box : recommence.');
		pairing = '';
	}
</script>

{#each fields as field (field.key)}
	{@const secret = stored?.secrets[field.key]}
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
			{#if field.kind === 'select'}
				<!-- Le choix qui porte le nom du défaut est ce défaut : une seule ligne pour les deux. -->
				{@const same = field.choices?.find(([, label]) => label === field.placeholder)?.[0]}
				<select
					class="input font-mono"
					class:wrong={errors[field.key]}
					aria-invalid={Boolean(errors[field.key])}
					bind:value={form[field.key]}
				>
					<option value={same && form[field.key] === same ? same : ''}
						>{field.placeholder ?? '—'}</option
					>
					{#each field.choices ?? [] as [value, label] (value)}
						{#if value !== same}<option {value}>{label}</option>{/if}
					{/each}
				</select>
			{:else if field.kind === 'secret'}
				<input
					class="input font-mono"
					class:wrong={errors[field.key]}
					type="password"
					autocomplete="new-password"
					disabled={secret?.locked}
					placeholder={secret?.locked
						? t('imposée par le serveur')
						: secret?.set
							? t('définie')
							: field.required
								? t('à renseigner')
								: t('facultatif')}
					aria-invalid={Boolean(errors[field.key])}
					bind:value={form[field.key]}
				/>
			{:else}
				<input
					class="input font-mono"
					class:wrong={errors[field.key]}
					type="text"
					inputmode={field.kind === 'url' ? 'url' : undefined}
					placeholder={field.placeholder ??
						(field.kind !== 'url'
							? ''
							: field.key === 'url' && source.address
								? source.address
								: 'http://192.0.2.10:8080')}
					aria-invalid={Boolean(errors[field.key])}
					bind:value={form[field.key]}
				/>
			{/if}
			<!-- Une consigne de champ ne peut ni défiler ni passer à la ligne : l'explication va dessous. -->
			{#if errors[field.key]}
				<span class="error font-mono">{errors[field.key]}</span>
			{:else}
				{#if field.help}<span class="hint">{field.help}</span>{/if}
				{#if field.key === 'url' && defaultPort}
					<span class="hint">{t('Port par défaut : {port}', { port: defaultPort })}</span>
				{/if}
				{#if source.id === 'freebox' && field.key === 'key'}
					<span class="pair">
						<button
							type="button"
							class="cw-card-action"
							disabled={Boolean(pairing) || !String(form.url ?? '').trim()}
							onclick={pair}>{pairing ? '…' : t('APPAIRER')}</button
						>
						{#if pairNote}<span class="hint" class:bad={pairBad} aria-live="polite">{pairNote}</span
							>{/if}
					</span>
				{/if}
				{#if field.kind === 'secret' && secret?.locked}
					<span class="hint"
						>{t('Imposée par l’environnement du serveur : elle ne se modifie pas ici.')}</span
					>
				{:else if field.kind === 'secret' && secret?.set}
					<span class="hint">{t('Laisse vide pour conserver la valeur enregistrée.')}</span>
				{/if}
			{/if}
		</label>
	{/if}
{/each}

<style>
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
	.pair {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.6rem;
	}
	.bad {
		color: var(--color-red);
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
</style>
