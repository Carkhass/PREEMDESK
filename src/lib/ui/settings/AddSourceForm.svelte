<script>
	import SuggestInput from './SuggestInput.svelte';
	import { tick, untrack } from 'svelte';
	import { SOURCE_NAME } from '#lib/config/instances.js';
	import { sourceById, SOURCES } from '#lib/config/sources.js';
	import { normalize } from '#lib/fx/search.js';
	import { t } from '#lib/i18n/t.js';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import SourceFields from './SourceFields.svelte';
	import { formValues, sourceValues } from './source-values.js';
	import { tileNameOf } from './linked.js';
	import { refresh, send } from './send.js';
	import { API_TEMPLATES, templateById, templateUrl } from '#lib/providers/api-templates.js';

	/**
	 * Ajoute une API : on choisit le service dans le catalogue, on remplit sa connexion, et sa tuile
	 * peut rejoindre la carte Services du même coup. Un second exemplaire d'un service déjà connecté
	 * (un second Proxmox) reçoit un nom à lui, et sa clé une variable à ce nom.
	 * @type {{
	 *   logos?: boolean,
	 *   taken: string[],
	 *   groups: { group: string, items: Record<string, any>[] }[],
	 *   revision: number,
	 *   states?: Map<string, { kind?: string, configured?: boolean, secrets: Record<string, { set: boolean, env: string | null, locked: boolean }> }>,
	 *   preset?: { kind: string, url?: string, href?: string, host?: string, name?: string } | null,
	 *   onclose: () => void
	 * }}
	 * `states` : ce que le serveur sait des clés de chaque service, dont celles qu'impose l'environnement
	 * du conteneur. Leur champ se grise, rien à saisir.
	 */
	let { logos = true, taken, groups, revision, states, preset = null, onclose } = $props();

	/** Les sources qui n'ont pas d'interface web HTTP : pas de tuile Services cochée par défaut. */
	const NO_TILE = [
		'sensors',
		'caddy',
		'cloudflare',
		'docker',
		'apcupsd',
		'nut',
		'bambulab',
		'snmp'
	];
	const catalogue = [...new Set(SOURCES.map((source) => source.group))].map((group) => ({
		group,
		sources: SOURCES.filter((source) => source.group === group).sort((a, b) =>
			a.name.localeCompare(b.name, 'fr')
		)
	}));
	/** Ce qu'on tape au-dessus du catalogue : il ne garde que les noms qui le contiennent. */
	let query = $state('');
	const found = $derived(
		catalogue
			.map(({ group, sources }) => ({
				group,
				sources: sources.filter((item) => normalize(item.name).includes(normalize(query)))
			}))
			.filter(({ sources }) => sources.length)
	);
	/** Les services déjà ajoutés : une coche dans la liste. */
	const added = $derived(
		new Set(
			[...(states?.values() ?? [])].filter((state) => state.configured).map((state) => state.kind)
		)
	);

	let kind = $state(untrack(() => preset?.kind ?? ''));
	const source = $derived(kind ? sourceById(kind) : undefined);
	/** @type {HTMLFormElement | undefined} */
	let sheet = $state();
	/** Choisit un service, ou revient au catalogue. Le bouton cliqué disparaît : le focus suit. @param {string} id */
	async function choose(id) {
		kind = id;
		query = '';
		await tick();
		/** @type {HTMLElement | null | undefined} */ (
			sheet?.querySelector(id ? '.change' : '.search')
		)?.focus();
	}
	/** Le premier nom libre : celui du service, sinon `service-2`, `service-3`… */
	const freeName = $derived.by(() => {
		if (!kind || !taken.includes(kind)) return kind;
		let n = 2;
		while (taken.includes(`${kind}-${n}`)) n += 1;
		return `${kind}-${n}`;
	});
	let name = $state('');
	let conn = $state(/** @type {Record<string, any>} */ ({}));
	let withTile = $state(false);
	let tile = $state({ name: '', group: '', href: '' });
	/** L'adresse de la tuile suit celle de l'API tant qu'on ne la change pas. */
	let tileHrefTouched = $state(false);
	let errors = $state(/** @type {Record<string, string>} */ ({}));
	let message = $state('');
	let tone = $state(/** @type {'ok' | 'bad' | ''} */ (''));
	let busy = $state(false);
	/** Le modèle choisi pour une source API : son chemin, son en-tête, son nom. */
	let template = $state('');
	const model = $derived(kind === 'api' ? templateById(template) : undefined);

	/** Sources qui possèdent une interface web (ou `site()`). */
	const hasSourceHttp = (/** @type {any} */ chosen) =>
		Boolean(
			chosen &&
			!NO_TILE.includes(chosen.id) &&
			(chosen.fields.some((/** @type {any} */ field) => field.key === 'url') ||
				typeof chosen.site === 'function')
		);
	const sourceHasHttp = $derived(hasSourceHttp(source));

	// Un autre service choisi : tout repart de ses valeurs par défaut.
	$effect(() => {
		const chosen = source;
		const fallback = freeName;
		untrack(() => {
			template = '';
			name = fallback;
			conn = chosen ? formValues(chosen, undefined) : {};
			if (
				chosen &&
				(preset?.url || preset?.href) &&
				chosen.fields.some((field) => field.key === 'url')
			) {
				conn.url = preset.url ?? preset.href;
			}
			if (
				chosen &&
				(preset?.host || preset?.href) &&
				chosen.fields.some((field) => field.key === 'host')
			) {
				conn.host = preset.host ?? preset.href;
			}
			const tileName = preset?.name ?? (chosen ? tileNameOf(chosen.name, fallback, kind) : '');
			// Une tuile de ce nom existe déjà, ou la source n'a ni URL HTTP ni site associé : décochée par défaut.
			const exists = groups.some((group) => group.items.some((item) => item.name === tileName));
			withTile = Boolean(hasSourceHttp(chosen) && !exists);
			const presetHttpHref = preset?.href && /^https?:\/\//.test(preset.href) ? preset.href : '';
			tile = { name: tileName, group: guessGroup(chosen?.group), href: presetHttpHref };
			tileHrefTouched = Boolean(presetHttpHref);
			errors = {};
			message = '';
		});
	});

	$effect(() => {
		// Avec un modèle, la tuile ouvre le service, pas sa réponse JSON.
		const site = source?.site?.(conn);
		if (site === null) withTile = false;
		const url = String(site ?? conn.url ?? '');
		if (!tileHrefTouched) tile.href = model ? url.split(model.path.split('?')[0])[0] || url : url;
	});

	/** Le groupe de Services qui ressemble à celui du catalogue (Médias → medias), sinon un groupe à son nom
	 * (Réseau → réseau), créé à l'enregistrement. @param {string | undefined} group */
	function guessGroup(group) {
		const plain = (/** @type {string} */ text) =>
			text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
		const wanted = plain(group ?? '').slice(0, 4);
		return (
			groups.find((item) => wanted && plain(item.group).startsWith(wanted))?.group ??
			(group ? group.toLowerCase() : (groups[0]?.group ?? 'services'))
		);
	}
	/** Les groupes proposés : ceux de Services, et celui que la source suggère s'il n'y est pas encore. */
	const groupChoices = $derived([
		...new Set([
			...groups.map((group) => group.group),
			...(source ? [guessGroup(source.group)] : [])
		])
	]);

	const named = $derived(Boolean(kind) && (taken.includes(kind) || Boolean(model)));

	/** Un modèle choisi : la source prend son nom, son en-tête, et son chemin au bout de l'adresse. @param {string} id */
	function applyTemplate(id) {
		template = id;
		const chosen = templateById(id);
		if (!chosen) return;
		let free = chosen.id;
		for (let n = 2; taken.includes(free); n += 1) free = `${chosen.id}-${n}`;
		name = free;
		conn.header = chosen.header ?? '';
		conn.url = templateUrl(String(conn.url ?? ''), chosen) ?? conn.url;
		tile.name = chosen.name;
	}
	/** L'adresse saisie après le modèle reçoit son chemin, à l'essai comme à l'enregistrement. */
	function withTemplatePath() {
		if (model && conn.url && !String(conn.url).includes(model.path.split('?')[0])) {
			conn.url = templateUrl(String(conn.url), model) ?? conn.url;
		}
	}

	/** @param {{ ok: boolean, message?: string, errors?: { field: string, message: string }[] }} result */
	function showFailure(result) {
		const list = result.errors ?? [];
		errors = Object.fromEntries(list.map((error) => [error.field, error.message]));
		const known = new Set(source?.fields.map((field) => field.key) ?? []);
		const general = list.find((error) => !known.has(error.field));
		message =
			general?.message ??
			(list.length ? t('À corriger avant de continuer.') : (result.message ?? t('Refusé.')));
		tone = 'bad';
	}

	async function test() {
		if (!source) return;
		withTemplatePath();
		busy = true;
		errors = {};
		message = t('Essai en cours…');
		tone = 'ok';
		const result = await send('/api/settings/test', {
			id: name,
			kind,
			values: sourceValues(source, conn)
		});
		busy = false;
		if (result.errors?.length) showFailure(result);
		else {
			message = result.message ?? (result.ok ? t('Connecté.') : t('Échec.'));
			tone = result.ok ? 'ok' : 'bad';
		}
	}

	/** La liste des services avec la nouvelle tuile, rangée dans son groupe. */
	function groupsWithTile() {
		/** @type {{ group: string, items: Record<string, any>[] }[]} */
		const next = groups.map((group) => ({
			group: group.group,
			items: group.items.map(({ severity: _severity, ...item }) => ({ ...item, was: item.name }))
		}));
		const item = { name: tile.name.trim(), href: tile.href.trim() };
		const home = next.find((group) => group.group === tile.group.trim());
		if (home) home.items.push(item);
		else next.push({ group: tile.group.trim(), items: [item] });
		return next;
	}

	/** @param {SubmitEvent} event */
	async function save(event) {
		event.preventDefault();
		if (!source) {
			// Entrée dans le champ du catalogue : le premier trouvé.
			if (query && found.length) choose(found[0].sources[0].id);
			return;
		}
		withTemplatePath();
		errors = {};
		message = '';
		if (!SOURCE_NAME.test(name)) errors.name = t('minuscules, chiffres et tirets');
		else if (taken.includes(name)) errors.name = t('ce nom est déjà pris');
		if (withTile) {
			if (!tile.name.trim()) errors.tileName = t('à renseigner');
			if (!tile.group.trim()) errors.tileGroup = t('à renseigner');
			if (!tile.href.trim()) errors.tileHref = t('à renseigner');
		}
		if (Object.keys(errors).length) return;
		busy = true;
		// La source d'abord : c'est elle qui vérifie la clé. Refusée, la tuile n'est pas écrite non plus.
		const written = await send('/api/settings/source', {
			revision,
			id: name,
			kind,
			values: sourceValues(source, conn)
		});
		if (!written.ok) {
			busy = false;
			showFailure(written);
			return;
		}
		if (withTile) {
			const placed = await send('/api/settings/services', {
				revision: /** @type {any} */ (written).revision,
				groups: groupsWithTile()
			});
			if (!placed.ok) {
				busy = false;
				message = t('API enregistrée, mais pas sa tuile : {reason}.', {
					reason: placed.message ?? placed.errors?.[0]?.message ?? t('refusée')
				});
				tone = 'bad';
				await refresh();
				return;
			}
		}
		busy = false;
		onclose();
		await refresh();
	}
</script>

<form class="sheet" onsubmit={save} autocomplete="off" bind:this={sheet}>
	{#if !source}
		<label class="field">
			<span class="label">{t('Service')} *</span>
			<input
				class="input search font-mono"
				type="search"
				placeholder={t('Chercher un service…')}
				bind:value={query}
			/>
		</label>
		{#each found as { group, sources } (group)}
			<div role="group" aria-label={group}>
				<p class="cw-label group">{group}</p>
				<div class="catalogue">
					{#each sources as item (item.id)}
						<button type="button" class="pick" onclick={() => choose(item.id)}>
							{#if logos}<ServiceLogo id={item.id} />{/if}
							<span
								>{item.name}{#if added.has(item.id)}<span class="added font-mono"
										>✓ {t('ajouté')}</span
									>{/if}</span
							>
						</button>
					{/each}
				</div>
			</div>
		{:else}
			<p class="help">
				{t('Aucun service à ce nom. Pour une API JSON quelconque, choisis « API ».')}
			</p>
		{/each}
	{:else}
		<div class="chosen">
			{#if logos}<ServiceLogo id={source.id} />{/if}
			<b>{source.name}</b>
			<div class="cw-chain ml-auto">
				<button type="button" class="cmd change cw-chain-item" onclick={() => choose('')}
					>{t('← RETOUR')}</button
				>
			</div>
		</div>
		<p class="help">{source.help}</p>
		{#if kind === 'api'}
			<label class="field">
				<span class="label">{t('Modèle')}</span>
				<select
					class="input font-mono"
					value={template}
					onchange={(event) => applyTemplate(event.currentTarget.value)}
				>
					<option value="">{t('aucun : API JSON personnalisée')}</option>
					{#each API_TEMPLATES as item (item.id)}<option value={item.id}>{item.name}</option>{/each}
				</select>
				{#if model}
					<span class="hint"
						>{model.help}
						{t('Adresse : celle du service, suivie de {path}.', { path: model.path })}{model.key
							? ` ${t('Valeur de l’en-tête : {key}.', { key: model.key })}`
							: ''}
						{t('La carte API prend ses champs dans sa roue crantée, CHAMPS › MODÈLE.')}</span
					>
				{/if}
			</label>
		{/if}
		{#if named}
			<label class="field">
				<span class="label">{t('Nom de la source')} *</span>
				<input
					class="input font-mono"
					class:wrong={errors.name}
					type="text"
					bind:value={name}
					aria-invalid={Boolean(errors.name)}
				/>
				{#if errors.name}
					<span class="error font-mono">{errors.name}</span>
				{:else}
					<span class="hint"
						>{t('{name} est déjà connecté : donne un autre nom à cette instance pour ses cartes.', {
							name: source.name
						})}</span
					>
				{/if}
			</label>
		{/if}

		<SourceFields {source} stored={states?.get(name)} bind:form={conn} {errors} />

		<label class="check">
			<input type="checkbox" bind:checked={withTile} />
			<span>{t('Ajouter sa tuile dans Services')}</span>
		</label>
		{#if withTile}
			<div class="tile">
				{#if !sourceHasHttp && !tile.href.trim()}
					<p class="tile-warn font-mono" role="alert">
						{t(
							'Cette source n’a pas d’interface web HTTP : sans adresse web valide ci-dessous, la tuile Services ne pourra pas être enregistrée ni s’ouvrir.'
						)}
					</p>
				{/if}
				<label class="field">
					<span class="label">{t('Nom de la tuile')} *</span>
					<input class="input font-mono" class:wrong={errors.tileName} bind:value={tile.name} />
					{#if errors.tileName}<span class="error font-mono">{errors.tileName}</span>{/if}
				</label>
				<label class="field">
					<span class="label">{t('Groupe')} *</span>
					<SuggestInput
						id="add-source-groups"
						title={t('Groupes de Services')}
						options={groupChoices}
						wrong={Boolean(errors.tileGroup)}
						bind:value={tile.group}
					/>
					{#if errors.tileGroup}<span class="error font-mono">{errors.tileGroup}</span>{/if}
				</label>
				<label class="field">
					<span class="label">{t('Adresse de la tuile Services')} *</span>
					<input
						class="input font-mono"
						class:wrong={errors.tileHref}
						bind:value={tile.href}
						oninput={() => (tileHrefTouched = true)}
					/>
					{#if errors.tileHref}
						<span class="error font-mono">{errors.tileHref}</span>
					{:else}
						<span class="hint"
							>{sourceHasHttp
								? t('Celle de l’API par défaut. La tuile est surveillée à cette adresse.')
								: t('Saisis l’adresse web (http:// ou https://) à ouvrir et surveiller.')}</span
						>
					{/if}
				</label>
			</div>
		{/if}
	{/if}

	<p class="status font-mono" class:ok={tone === 'ok'} class:bad={tone === 'bad'} role="status">
		{message}
	</p>
	<div class="foot">
		<div class="cw-chain">
			<button type="button" class="cmd cw-chain-item" disabled={busy || !source} onclick={test}
				>{t('TESTER')}</button
			>
			<button type="submit" class="cmd save cw-chain-item" disabled={busy || !source}
				>{t('ENREGISTRER')}</button
			>
		</div>
		<div class="cw-chain ml-auto">
			<button type="button" class="cmd cw-chain-item" onclick={onclose}>{t('ANNULER')}</button>
		</div>
	</div>
</form>

<style>
	.group {
		margin: 0 0 0.25rem;
	}
	.catalogue {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
		gap: 0.25rem;
	}
	.pick,
	.chosen {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: var(--hit);
		color: var(--color-bright);
		text-align: left;
	}
	.pick {
		padding: 0.2rem 0.6rem;
		background: rgb(255 255 255 / 0.05);
		line-height: 1.15;
	}
	.pick:hover,
	.pick:focus-visible {
		background: rgb(255 255 255 / 0.14);
		color: #fff;
	}
	.pick:focus-visible {
		outline: 1px solid var(--acc);
	}
	.chosen {
		--logo-size: 1.6rem;
		font-size: 1.1rem;
	}
	/* Sous le nom : à côté, il débordait des cases étroites. */
	.added {
		display: block;
		color: var(--color-green);
		font-size: 0.66rem;
	}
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
	.tile-warn {
		margin: 0;
		padding: 0.45rem 0.65rem;
		border-left: 2px solid var(--color-warn);
		background: rgb(255 170 0 / 0.08);
		color: var(--color-warn);
		font-size: 0.74rem;
		line-height: 1.35;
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
	/* La tuile se lit comme une suite de la connexion, en retrait. */
	.tile {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding-left: 0.8rem;
		border-left: 2px solid var(--sec);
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
	@media (pointer: coarse) {
		.cmd {
			min-height: 44px;
		}
	}
</style>
