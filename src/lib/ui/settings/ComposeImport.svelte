<script>
	import { t } from '#lib/i18n/t.js';
	import { refresh, send } from './send.js';

	/**
	 * @type {{
	 *   revision: number,
	 *   onclose: () => void,
	 *   onsource?: (kind: string, from?: { url?: string, href?: string, name?: string }) => void
	 * }}
	 */
	let { revision, onclose, onsource } = $props();

	let compose = $state('');
	let hostBase = $state(
		typeof location !== 'undefined' && location.hostname ? location.hostname : '192.168.1.10'
	);
	/** @type {any} */
	let plan = $state(null);
	let selectedServices = $state(/** @type {Set<string>} */ (new Set()));
	let selectedSources = $state(/** @type {Set<string>} */ (new Set()));
	let message = $state('');
	let done = $state(false);
	let busy = $state(false);

	const count = $derived(
		plan
			? {
					services: plan.services.reduce(
						(/** @type {number} */ sum, /** @type {any} */ group) => sum + group.items.length,
						0
					),
					sources: plan.sources.length,
					hints: plan.apiHints?.length ?? 0
				}
			: null
	);
	const empty = $derived(count && !count.services && !count.sources && !count.hints);

	/** @param {Event} event */
	async function loadFile(event) {
		const file = /** @type {HTMLInputElement} */ (event.currentTarget).files?.[0];
		if (file) compose = await file.text();
		plan = null;
	}

	/** @param {string} name */
	function toggleService(name) {
		const next = new Set(selectedServices);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		selectedServices = next;
	}

	/** @param {string} id */
	function toggleSource(id) {
		const next = new Set(selectedSources);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		selectedSources = next;
	}

	/** L'API garde son adresse directe, la tuile prend celle du proxy. @param {any} hint */
	const configure = (hint) =>
		onsource?.(hint.kind, { url: hint.url, href: hint.href ?? hint.url, name: hint.name });

	/** @param {boolean} apply */
	async function run(apply) {
		busy = true;
		message = '';
		const result = await send('/api/settings/compose', {
			revision,
			compose,
			hostBase,
			apply,
			...(apply
				? {
						selectedServices: [...selectedServices],
						selectedSources: [...selectedSources]
					}
				: {})
		});
		busy = false;
		if (!('plan' in result)) {
			message = result.message ?? t('Refusé.');
			return;
		}
		plan = result.plan;
		if (!apply) {
			selectedServices = new Set(
				plan.services.flatMap((/** @type {any} */ g) =>
					g.items.map((/** @type {any} */ item) => String(item.name))
				)
			);
			selectedSources = new Set(plan.sources.map((/** @type {any} */ s) => String(s.id)));
			return;
		}
		done = true;
		const failed = /** @type {string[]} */ (/** @type {any} */ (result).failed ?? []);
		message = failed.length ? t('Importé, sauf : {list}', { list: failed.join(' ; ') }) : '';
		await refresh();
	}
</script>

<div class="sheet">
	{#if done}
		<p class="ok font-mono" role="status">
			{t(
				'Import Compose terminé : {services}, {apis}. Une sauvegarde de la configuration précédente est disponible dans l’onglet YAML.',
				{
					services: t({ one: '{n} service', other: '{n} services' }, { n: selectedServices.size }),
					apis: t({ one: '{n} API', other: '{n} API' }, { n: selectedSources.size })
				}
			)}
		</p>
		{#if plan?.apiHints?.length && onsource}
			<div class="plan">
				<p class="label">{t('API DÉTECTÉES À CONFIGURER (CLÉ REQUISE)')}</p>
				{#each plan.apiHints as hint (hint.container + hint.kind)}
					<div class="hint-row">
						<span class="hint-name">{hint.name}</span>
						<span class="hint-url font-mono">{hint.url}</span>
						{#if hint.configured}
							<span class="tag font-mono">{t('déjà connectée')}</span>
						{:else}
							<button type="button" class="cmd cw-chain-item" onclick={() => configure(hint)}
								>{t('CONFIGURER →')}</button
							>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	{:else}
		<p class="hint">
			{t(
				'Colle ou charge un docker-compose.yml : Preemdesk repère les ports publiés, les étiquettes preemdesk.*, Traefik et gluetun, et propose les tuiles Services et les API associées.'
			)}
		</p>
		<label class="field">
			<span class="label">{t('IP ou hôte par défaut de la machine Docker')}</span>
			<input
				class="input font-mono"
				type="text"
				placeholder="192.168.1.10"
				bind:value={hostBase}
				oninput={() => (plan = null)}
			/>
		</label>
		<div class="field">
			<label class="label" for="import-compose">docker-compose.yml</label>
			<textarea
				id="import-compose"
				class="input font-mono"
				rows="8"
				spellcheck="false"
				placeholder={'services:\n  sonarr:\n    image: lscr.io/linuxserver/sonarr\n    ports:\n      - "8989:8989"'}
				bind:value={compose}
				oninput={() => (plan = null)}></textarea>
			<span class="row">
				<span class="hint">{t('Aucun secret n’est jamais lu ni écrit depuis ce fichier.')}</span>
				<label class="file font-mono">
					{t('CHARGER LE FICHIER')}
					<input type="file" accept=".yaml,.yml,text/yaml" onchange={loadFile} />
				</label>
			</span>
		</div>
	{/if}

	{#if plan && !done}
		<div class="plan" aria-live="polite">
			{#if empty}
				<p class="hint">
					{t(
						'Rien de nouveau à importer : ces services existent déjà ou aucun port HTTP n’est publié.'
					)}
				</p>
			{:else}
				<p class="sum font-mono">
					{t({ one: '{n} service', other: '{n} services' }, { n: count?.services ?? 0 })} · {t(
						{ one: '{n} API prête', other: '{n} API prêtes' },
						{ n: plan.sources.length }
					)} · {t(
						{ one: '{n} API avec clé', other: '{n} API avec clé' },
						{ n: plan.apiHints?.length ?? 0 }
					)}
				</p>
				{#each plan.services as group (group.group)}
					<div class="group-box">
						<span class="what">{group.group}</span>
						<div class="checks">
							{#each group.items as item (item.name)}
								<label class="check-item">
									<input
										type="checkbox"
										checked={selectedServices.has(item.name)}
										onchange={() => toggleService(item.name)}
									/>
									<span>{item.name}</span>
									<span class="muted font-mono">{item.href}</span>
								</label>
							{/each}
						</div>
					</div>
				{/each}
				{#each plan.sources as source (source.id)}
					<label class="check-item">
						<input
							type="checkbox"
							checked={selectedSources.has(source.id)}
							onchange={() => toggleSource(source.id)}
						/>
						<span class="what">API {source.id}</span>
						<span class="muted font-mono">{source.url ?? ''}</span>
					</label>
				{/each}
				{#if plan.apiHints?.length}
					<p class="label">{t('API DÉTECTÉES (CLÉ À AJOUTER APRÈS IMPORT)')}</p>
					{#each plan.apiHints as hint (hint.container + hint.kind)}
						<div class="hint-row">
							<span class="hint-name">{hint.name}</span>
							<span class="hint-url font-mono">{hint.url}</span>
							{#if hint.configured}
								<span class="tag font-mono">{t('déjà connectée')}</span>
							{:else if onsource}
								<button type="button" class="cmd cw-chain-item" onclick={() => configure(hint)}
									>{t('CONFIGURER →')}</button
								>
							{/if}
						</div>
					{/each}
				{/if}
			{/if}
			{#if plan.notes.length}
				<p class="label">{t('REMARQUES')}</p>
				<ul class="notes">
					{#each plan.notes as note, index (index)}<li>{note}</li>{/each}
				</ul>
			{/if}
		</div>
	{/if}

	<p class="status font-mono" role="status">{message}</p>
	<div class="foot">
		{#if !done}
			<div class="cw-chain">
				{#if plan && (selectedServices.size || selectedSources.size)}
					<button
						type="button"
						class="cmd cw-chain-item"
						disabled={busy || !compose.trim()}
						onclick={() => run(false)}>{t('RÉANALYSER')}</button
					>
					<button
						type="button"
						class="cmd save cw-chain-item"
						disabled={busy}
						onclick={() => run(true)}>{t('IMPORTER')}</button
					>
				{:else}
					<button
						type="button"
						class="cmd save cw-chain-item"
						disabled={busy || !compose.trim()}
						onclick={() => run(false)}>{t('ANALYSER')}</button
					>
				{/if}
			</div>
		{/if}
		<div class="cw-chain ml-auto">
			<button type="button" class="cmd cw-chain-item" onclick={onclose}>{t('FERMER')}</button>
		</div>
	</div>
</div>

<style>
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
		margin: 0.25rem 0 0;
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.72rem;
	}
	.input {
		min-width: 0;
		padding: 0.5rem 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.78rem;
		resize: vertical;
	}
	.input:focus-visible {
		border-color: var(--acc);
		outline: 1px solid var(--acc);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.file {
		position: relative;
		padding: 0.28rem 0.55rem;
		border: 1px solid var(--color-line);
		color: var(--color-ink);
		font-size: 0.72rem;
		cursor: pointer;
	}
	.file:hover {
		border-color: var(--acc);
		color: var(--acc);
	}
	.file input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.hint {
		margin: 0;
		color: var(--color-muted);
		font-size: 0.78rem;
	}
	.plan {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.6rem 0.75rem;
		border: 1px solid var(--color-line);
		background: color-mix(in srgb, var(--acc) 4%, #000);
	}
	.sum {
		margin: 0;
		color: var(--acc);
		font-size: 0.76rem;
	}
	.group-box {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.what {
		color: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 0.72rem;
	}
	.checks {
		display: flex;
		flex-direction: column;
		gap: 0.22rem;
	}
	.check-item {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem;
		color: var(--color-ink);
		font-size: 0.82rem;
		cursor: pointer;
	}
	.check-item input[type='checkbox'] {
		flex: none;
		width: 1rem;
		height: 1rem;
		accent-color: var(--acc);
		cursor: pointer;
	}
	.muted,
	.hint-url {
		color: var(--color-muted);
		font-size: 0.72rem;
		overflow-wrap: anywhere;
	}
	.hint-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem 0.7rem;
		font-size: 0.82rem;
	}
	.hint-name {
		color: var(--color-bright);
	}
	.tag {
		color: var(--color-green);
		font-size: 0.72rem;
	}
	.notes {
		margin: 0;
		padding-left: 1.1rem;
		color: var(--color-muted);
		font-size: 0.76rem;
	}
	.ok {
		margin: 0;
		color: var(--color-green);
		font-size: 0.8rem;
	}
	.status {
		min-height: 1.1em;
		margin: 0;
		color: var(--color-red);
		font-size: 0.74rem;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		align-items: center;
	}
	.ml-auto {
		margin-left: auto;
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
