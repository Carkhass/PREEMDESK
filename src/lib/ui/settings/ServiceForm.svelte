<script>
	import { untrack } from 'svelte';
	import { SOURCES, sourceById } from '#lib/config/sources.js';
	import { refresh, send } from './send.js';
	import { groupsWithout, sourceOfTile } from './linked.js';

	/** Mesures qu'un service peut afficher sur sa tuile. */
	const METRICS = [
		'adguard.blocked',
		'adguard.queries',
		'audiobookshelf.books',
		'cloudflare.routes',
		'dns.blocked',
		'dns.queries',
		'frigate.cameras',
		'lidarr.albums',
		'lidarr.wanted',
		'overseerr.pending',
		'overseerr.total',
		'pihole.blocked',
		'pihole.queries',
		'plex.streams',
		'portainer.containers',
		'proxmox.guests',
		'qbittorrent.torrents',
		'radarr.movies',
		'radarr.wanted',
		'sonarr.series',
		'sonarr.wanted'
	];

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
	let busy = $state(false);
	let confirming = $state(false);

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
			meta: form.meta.trim() || undefined,
			ping: form.watch === 'none' ? false : form.watch === 'other' ? form.ping.trim() : undefined,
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
		message = list.length ? 'À corriger avant de continuer.' : (result.message ?? 'Refusé.');
	}

	/** @param {SubmitEvent} event */
	async function save(event) {
		event.preventDefault();
		errors = {};
		message = '';
		if (!form.name.trim()) errors.name = 'à renseigner';
		if (!form.group.trim()) errors.group = 'à renseigner';
		if (!form.href.trim()) errors.href = 'à renseigner';
		if (form.watch === 'other' && !form.ping.trim()) errors.ping = 'à renseigner';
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
	/** @type {{ required?: boolean, hint?: string, list?: string, placeholder?: string }} */ options = {}
)}
	<label class="field">
		<span class="label">{label}{options.required ? ' *' : ''}</span>
		<input
			class="input font-mono"
			class:wrong={errors[key]}
			type="text"
			list={options.list}
			placeholder={options.placeholder}
			aria-invalid={Boolean(errors[key])}
			bind:value={form[key]}
		/>
		{#if errors[key]}
			<span class="error font-mono">{errors[key]}</span>
		{:else if options.hint}
			<span class="hint">{options.hint}</span>
		{/if}
	</label>
{/snippet}

<form class="sheet" onsubmit={save} autocomplete="off">
	{@render field('Nom', 'name', { required: true })}

	{@render field('Groupe', 'group', {
		required: true,
		list: 'service-groups',
		hint: 'Un groupe existant, ou un nouveau nom.'
	})}
	<datalist id="service-groups">
		{#each groups as group (group.group)}<option value={group.group}></option>{/each}
	</datalist>
	{@render field('Adresse à ouvrir', 'href', {
		required: true,
		placeholder: 'https://service.example.com'
	})}

	<label class="field">
		<span class="label">Surveillance</span>
		<select class="input font-mono" bind:value={form.watch}>
			<option value="same">À cette adresse</option>
			<option value="other">À une autre adresse</option>
			<option value="none">Pas de surveillance</option>
		</select>
	</label>
	{#if form.watch === 'other'}
		{@render field('Adresse à surveiller', 'ping', {
			required: true,
			placeholder: 'http://192.168.1.10:8080'
		})}
	{/if}

	{#if apiKind && onsource}
		<!-- La tuile surveille le service ; ses données (flux, compteurs) passent par son API, onglet API. -->
		<div class="api-note">
			<p>
				{form.name.trim()} a une API que Preemdesk sait lire{apiConnected
					? ' : elle est connectée.'
					: '. Connecte-la pour afficher ses données.'}
			</p>
			<button
				type="button"
				class="cmd"
				onclick={() => onsource(apiKind, { href: form.href.trim(), name: form.name.trim() })}
				>{apiConnected ? 'VOIR SON API' : 'CONNECTER SON API'}</button
			>
		</div>
	{/if}

	<details class="more">
		<summary class="font-mono">Options</summary>
		<div class="more-body">
			{@render field('Initiales de la tuile', 'mono', {
				hint: 'Deux lettres, en attendant les logos.'
			})}
			{@render field('Texte de la tuile', 'meta')}
			{@render field('Mesure de la tuile', 'metric', { list: 'service-metrics' })}
			<datalist id="service-metrics">
				{#each METRICS as metric (metric)}<option value={metric}></option>{/each}
			</datalist>
			{@render field('Conteneur Docker', 'container', {
				hint: 'Quand le nom et l’adresse ne suffisent pas à le trouver.'
			})}
			{@render field('Invité Proxmox', 'guest', { hint: 'Son numéro, ou son nom.' })}
		</div>
	</details>

	<p class="status font-mono" role="status">{message}</p>
	<div class="foot">
		<div class="cw-chain">
			<button type="submit" class="cmd save cw-chain-item" disabled={busy}>ENREGISTRER</button>
		</div>
		<div class="cw-chain ml-auto">
			{#if item}
				{#if confirming && linked}
					<button
						type="button"
						class="cmd danger cw-chain-item"
						disabled={busy}
						onclick={() => remove(true)}>TUILE ET API</button
					>
					<button type="button" class="cmd cw-chain-item" disabled={busy} onclick={() => remove()}
						>TUILE SEULE</button
					>
					<button type="button" class="cmd cw-chain-item" onclick={() => (confirming = false)}
						>GARDER</button
					>
				{:else if confirming}
					<button
						type="button"
						class="cmd danger cw-chain-item"
						disabled={busy}
						onclick={() => remove()}>CONFIRMER</button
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
	.api-note {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.5rem;
		padding: 0.6rem 0.7rem;
		border-left: 2px solid var(--sec);
		background: color-mix(in srgb, var(--sec) 10%, transparent);
	}
	.api-note p {
		margin: 0;
		color: var(--color-ink);
		font-size: 0.85rem;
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
