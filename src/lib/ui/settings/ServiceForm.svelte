<script>
	import { untrack } from 'svelte';
	import SuggestInput from './SuggestInput.svelte';
	import { SOURCES, sourceById } from '#lib/config/sources.js';
	import { t } from '#lib/i18n/t.js';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import { logoOf } from '#lib/widgets/services/logos.js';
	import { refresh, send } from './send.js';
	import { groupsWithout, sourceOfTile } from './linked.js';

	/** Mesures qu'un service peut afficher sur sa tuile. */
	// Les mesures des sources (`metrics` dans leur fiche), et celles qui en additionnent plusieurs.
	const METRICS = [
		...SOURCES.flatMap((source) => source.metrics ?? []),
		'dns.blocked',
		'dns.queries',
		'plex.streams'
	].sort();

	/**
	 * @type {{
	 *   groups: { group: string, items: Record<string, any>[] }[],
	 *   item?: Record<string, any>,
	 *   groupName?: string,
	 *   revision: number,
	 *   sources?: { id: string, kind: string, configured: boolean, values: Record<string, any>, secrets: Record<string, { set: boolean, env: string | null, locked: boolean }> }[],
	 *   onclose: () => void,
	 *   onsource?: (kind: string, from?: { href?: string, name?: string }) => void
	 * }}
	 */
	let { groups, item, groupName, revision, sources = [], onclose, onsource } = $props();

	const start = untrack(() => item ?? {});
	const originalName = start.name;
	let form = $state({
		name: start.name ?? '',
		group: untrack(() => groupName ?? groups[0]?.group ?? ''),
		href: start.href ?? '',
		watch: start.ping === false ? 'none' : start.ping ? 'other' : 'same',
		ping: typeof start.ping === 'string' ? start.ping : '',
		mono: start.mono ?? '',
		meta: start.meta ?? '',
		metric: start.metric ?? '',
		container: start.container ?? '',
		guest: start.guest === undefined ? '' : String(start.guest)
	});
	let errors = $state(/** @type {Record<string, string>} */ ({}));
	let message = $state('');
	let tone = $state(/** @type {'ok' | 'bad' | ''} */ (''));
	let busy = $state(false);
	let confirming = $state(false);

	const previewLogo = $derived(
		logoOf({ name: form.name.trim() || 'service', href: form.href.trim(), icon: start.icon })
	);
	const testTarget = $derived(form.watch === 'other' ? form.ping.trim() : form.href.trim());

	async function testService() {
		if (!testTarget) {
			errors = { [form.watch === 'other' ? 'ping' : 'href']: t('à renseigner') };
			return;
		}
		busy = true;
		errors = {};
		tone = 'ok';
		message = t('Essai en cours…');
		const result = await send('/api/settings/services/test', { url: testTarget });
		busy = false;
		tone = result.ok ? 'ok' : 'bad';
		message = result.message ?? (result.ok ? t('Connecté.') : t('Échec.'));
	}

	/** Le service du catalogue qui porte ce nom, s'il y en a un : son API se connecte dans l'onglet API. */
	const apiKind = $derived(
		SOURCES.find((source) => source.name.toLowerCase() === form.name.trim().toLowerCase())?.id ?? ''
	);
	const apiConnected = $derived(
		sources.some((source) => source.id === apiKind && source.configured)
	);
	/** L'API ajoutée avec cette tuile : retirer la tuile propose de la retirer aussi. */
	const linked = $derived(originalName ? sourceOfTile(sources, sourceById, originalName) : null);

	/** Ce que devient la liste complète avec cette fiche. */
	function nextGroups() {
		const edited = {
			was: originalName,
			name: form.name.trim(),
			href: form.href.trim(),
			mono: form.mono.trim() || undefined,
			icon: start.icon || undefined,
			meta: form.meta.trim() || undefined,
			ping: form.watch === 'none' ? false : form.watch === 'other' ? form.ping.trim() : undefined,
			frame: start.frame,
			metric: form.metric.trim() || undefined,
			container: form.container.trim() || undefined,
			guest: form.guest.trim() || undefined
		};
		const target = form.group.trim();
		const next = groupsWithout(groups, originalName);
		const home = next.find((group) => group.group === target);
		if (home) {
			// Il garde sa place s'il reste dans son groupe.
			const at =
				groupName === target
					? (groups
							.find((group) => group.group === target)
							?.items.findIndex((other) => other.name === originalName) ?? -1)
					: -1;
			if (at >= 0) home.items.splice(at, 0, edited);
			else home.items.push(edited);
		} else next.push({ group: target, items: [edited] });
		return next;
	}

	/** @param {{ ok: boolean, message?: string, errors?: { field: string, message: string }[] }} result */
	function showFailure(result) {
		const list = result.errors ?? [];
		errors = Object.fromEntries(
			list.map((error) => [error.field.split('.').at(-1) ?? error.field, error.message])
		);
		tone = 'bad';
		message = list.length ? t('À corriger avant de continuer.') : (result.message ?? t('Refusé.'));
	}

	/** @param {SubmitEvent} event */
	async function save(event) {
		event.preventDefault();
		errors = {};
		message = '';
		if (!form.name.trim()) errors.name = t('à renseigner');
		if (!form.group.trim()) errors.group = t('à renseigner');
		if (!form.href.trim()) errors.href = t('à renseigner');
		if (form.watch === 'other' && !form.ping.trim()) errors.ping = t('à renseigner');
		if (Object.keys(errors).length) return;
		busy = true;
		const result = await send('/api/settings/services', { revision, groups: nextGroups() });
		busy = false;
		if (result.ok) {
			onclose();
			await refresh();
		} else showFailure(result);
	}

	/** @param {boolean} [withApi] Retire aussi l'API ajoutée avec la tuile. */
	async function remove(withApi = false) {
		busy = true;
		let current = revision;
		if (withApi && linked) {
			const dropped = await send('/api/settings/source', {
				revision,
				id: linked.id,
				kind: linked.kind,
				remove: true
			});
			if (!dropped.ok) {
				busy = false;
				confirming = false;
				showFailure(dropped);
				return;
			}
			current = /** @type {any} */ (dropped).revision;
		}
		const result = await send('/api/settings/services', {
			revision: current,
			groups: groupsWithout(groups, originalName)
		});
		busy = false;
		confirming = false;
		if (result.ok) {
			onclose();
			await refresh();
		} else {
			showFailure(result);
			if (current !== revision) await refresh();
		}
	}
</script>

{#snippet field(
	/** @type {string} */ label,
	/** @type {'name' | 'group' | 'href' | 'ping' | 'mono' | 'meta' | 'metric' | 'container' | 'guest'} */ key,
	/** @type {{ required?: boolean, hint?: string, suggest?: string[], placeholder?: string }} */ options = {}
)}
	<label class="field">
		<span class="label">{label}{options.required ? ' *' : ''}</span>
		{#if options.suggest}
			<SuggestInput
				id="service-{key}"
				title={label}
				options={options.suggest}
				wrong={Boolean(errors[key])}
				placeholder={options.placeholder}
				bind:value={form[key]}
			/>
		{:else}
			<input
				class="input font-mono"
				class:wrong={errors[key]}
				type="text"
				placeholder={options.placeholder}
				aria-invalid={Boolean(errors[key])}
				bind:value={form[key]}
			/>
		{/if}
		{#if errors[key]}
			<span class="error font-mono">{errors[key]}</span>
		{:else if options.hint}
			<span class="hint">{options.hint}</span>
		{/if}
	</label>
{/snippet}

<form class="sheet" onsubmit={save} autocomplete="off">
	<div class="service-preview font-mono">
		<ServiceLogo id={previewLogo} />
		<span>{form.name.trim() || t('Aperçu de la tuile')}</span>
		{#if form.group.trim()}<span class="preview-group">· {form.group.trim()}</span>{/if}
	</div>
	{@render field(t('Nom'), 'name', { required: true })}

	{@render field(t('Groupe'), 'group', {
		required: true,
		suggest: groups.map((group) => group.group),
		hint: t('Un groupe existant, ou un nouveau nom.')
	})}
	{@render field(t('Adresse à ouvrir'), 'href', {
		required: true,
		placeholder: 'https://service.example.com'
	})}

	<label class="field">
		<span class="label">{t('Surveillance')}</span>
		<select class="input font-mono" bind:value={form.watch}>
			<option value="same">{t('À cette adresse')}</option>
			<option value="other">{t('À une autre adresse')}</option>
			<option value="none">{t('Pas de surveillance')}</option>
		</select>
	</label>
	{#if form.watch === 'other'}
		{@render field(t('Adresse à surveiller'), 'ping', {
			required: true,
			placeholder: 'http://192.0.2.10:8080'
		})}
	{/if}

	{#if apiKind && onsource}
		<!-- La tuile surveille le service ; ses données (flux, compteurs) passent par son API, onglet API. -->
		<div class="api-note">
			<p>
				{apiConnected
					? t('{name} a une API que Preemdesk sait lire : elle est connectée.', {
							name: form.name.trim()
						})
					: t('{name} a une API que Preemdesk sait lire. Connecte-la pour afficher ses données.', {
							name: form.name.trim()
						})}
			</p>
			<button
				type="button"
				class="cmd"
				onclick={() => onsource(apiKind, { href: form.href.trim(), name: form.name.trim() })}
				>{apiConnected ? t('VOIR SON API') : t('CONNECTER SON API')}</button
			>
		</div>
	{/if}

	<details class="more">
		<summary class="font-mono">{t('Options')}</summary>
		<div class="more-body">
			{@render field(t('Initiales de la tuile'), 'mono', {
				hint: t('Deux à quatre lettres, si aucun logo n’est affiché.')
			})}
			{@render field(t('Texte de la tuile'), 'meta')}
			{@render field(t('Mesure de la tuile'), 'metric', { suggest: METRICS })}
			{@render field(t('Conteneur Docker'), 'container', {
				hint: t('Quand le nom et l’adresse ne suffisent pas à le trouver.')
			})}
			{@render field(t('Invité Proxmox'), 'guest', { hint: t('Son numéro, ou son nom.') })}
		</div>
	</details>

	<p class="status font-mono" class:ok={tone === 'ok'} class:bad={tone === 'bad'} role="status">
		{message}
	</p>
	<div class="foot">
		<div class="cw-chain">
			<button
				type="button"
				class="cmd cw-chain-item"
				disabled={busy || !testTarget}
				onclick={testService}>{t('TESTER')}</button
			>
			<button type="submit" class="cmd save cw-chain-item" disabled={busy}
				>{t('ENREGISTRER')}</button
			>
		</div>
		<div class="cw-chain ml-auto">
			{#if item}
				{#if confirming && linked}
					<button
						type="button"
						class="cmd danger cw-chain-item"
						disabled={busy}
						onclick={() => remove(true)}>{t('TUILE ET API')}</button
					>
					<button type="button" class="cmd cw-chain-item" disabled={busy} onclick={() => remove()}
						>{t('TUILE SEULE')}</button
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
	.service-preview {
		--logo-size: 1.45rem;
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.45rem 0.65rem;
		border: 1px solid var(--color-line-soft);
		background: rgb(255 255 255 / 0.03);
		color: var(--color-bright);
		font-size: 0.85rem;
	}
	.preview-group {
		color: var(--color-label);
		font-size: 0.72rem;
	}
	.api-note {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.5rem;
		padding: 0.6rem 0.7rem;
		border-left: 2px solid var(--sec);
		background: color-mix(in srgb, var(--sec) 10%, transparent);
	}
	.api-note .cmd {
		padding-inline: 0.9rem;
	}
	.sheet {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding: 0.7rem 0.3rem 0.9rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.label {
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.72rem;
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
	select.input {
		height: var(--hit);
		padding-block: 0;
		line-height: normal;
	}
	.input::placeholder {
		color: var(--color-label);
	}
	.input:focus-visible {
		border-color: var(--acc);
		outline: 1px solid var(--acc);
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
	.more summary {
		display: flex;
		align-items: center;
		min-height: var(--hit);
		color: var(--color-bright);
		font-size: 0.75rem;
		cursor: pointer;
	}
	.more summary::before {
		content: '▸';
		margin-right: 0.4rem;
		color: var(--acc);
	}
	.more[open] summary::before {
		content: '▾';
	}
	.more-body {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.status {
		min-height: 1.1rem;
		margin: 0;
		color: var(--color-red);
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
