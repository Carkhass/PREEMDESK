<script>
	import { canFrame } from '#lib/frame.js';
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	/**
	 * Une page web dans la carte : un panneau Grafana, une page de statut, tout ce qui n'a pas d'API. Son
	 * adresse se colle dans la roue crantée, ou dans le YAML (`options.url`). Un navigateur ne dit pas à
	 * une page qu'une iframe a été refusée : un lien ouvre toujours la page dans un onglet.
	 * @type {{
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { url?: string, title?: string },
	 *   onframe?: (choice: { url: string | null, title: string | null }) => Promise<string>
	 * }}
	 */
	let { status, options = {}, onframe } = $props();
	const url = $derived(options.url ?? '');
	/** Le protocole de la page, connu dans le navigateur seulement : rien ne s'ouvre au rendu serveur. */
	let page = $state('');
	$effect(() => {
		page = location.protocol;
	});
	const browser = $derived(!!page);
	/** Une page en https ne peut pas contenir une page en http : le navigateur la bloquerait. */
	const framed = $derived(!!page && !!url && canFrame(url, page));

	let draftUrl = $state('');
	let draftTitle = $state('');
	let failure = $state('');
	let busy = $state(false);
	$effect(() => {
		draftUrl = url;
		draftTitle = options.title ?? '';
	});

	/** @param {SubmitEvent} event */
	async function save(event) {
		event.preventDefault();
		if (!onframe || busy) return;
		busy = true;
		failure = await onframe({ url: draftUrl.trim() || null, title: draftTitle.trim() || null });
		busy = false;
	}
</script>

{#snippet gear()}
	<CardGear title={t('Page')} problem={failure}>
		<form class="edit font-mono" onsubmit={save}>
			<label
				><span class="cw-label">{t('Adresse')}</span><input
					class="input"
					type="url"
					required
					placeholder="https://grafana.example.org/d-solo/…"
					bind:value={draftUrl}
				/></label
			>
			<label
				><span class="cw-label">{t('Titre')}</span><input
					class="input"
					maxlength="40"
					placeholder={t('PAGE')}
					bind:value={draftTitle}
				/></label
			>
			<button type="submit" class="save" disabled={busy}>{t('ENREGISTRER')}</button>
		</form>
	</CardGear>
{/snippet}

<Panel
	tag={(options.title || t('Page')).toUpperCase()}
	{status}
	hasData={true}
	tagAction={onframe ? gear : undefined}
>
	{#snippet aside()}
		{#if url}
			<a
				class="open cw-card-action font-mono text-[.7rem]"
				href={url}
				target="_blank"
				rel="noopener noreferrer">{t('OUVRIR ↗')}</a
			>
		{/if}
	{/snippet}
	{#if !url}
		<p class="empty font-mono text-label">
			{onframe
				? t('Aucune adresse : roue crantée, Adresse.')
				: t('Aucune adresse : options.url dans le YAML.')}
		</p>
	{:else if framed}
		<!-- Ni formulaire de la page, ni fenêtre du tableau de bord : la page s'exécute chez elle. -->
		<iframe
			src={url}
			title={options.title || t('Page')}
			loading="lazy"
			referrerpolicy="no-referrer"
			sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
		></iframe>
	{:else if browser}
		<p class="empty font-mono text-label">
			{t(
				'Une page en http ne s’ouvre pas dans une page en https : OUVRIR ↗ la montre dans un onglet.'
			)}
		</p>
	{/if}
</Panel>

<style>
	.empty {
		margin: auto;
		font-size: 0.75rem;
		text-align: center;
	}
	iframe {
		flex: 1;
		width: 100%;
		min-height: 0;
		border: 0;
		background: transparent;
	}
	.open {
		color: var(--color-label);
		white-space: nowrap;
	}
	.open:hover {
		color: var(--color-bright);
	}
	.edit {
		display: grid;
		gap: 0.6rem;
		min-width: min(22rem, 80vw);
	}
	.edit label {
		display: grid;
		gap: 0.25rem;
	}
	.input {
		min-width: 0;
		min-height: 2.75rem;
		padding: 0 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.82rem;
	}
	.input:focus-visible {
		border-color: var(--acc);
		outline: 1px solid var(--acc);
	}
	.save {
		justify-self: end;
		min-height: 2.75rem;
		padding: 0 0.75rem;
		color: var(--acc);
		background: transparent;
		border: 1px solid currentColor;
		cursor: pointer;
	}
</style>
