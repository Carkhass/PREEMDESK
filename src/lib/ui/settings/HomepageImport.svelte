<script>
	import { t } from '#lib/i18n/t.js';
	import { refresh, send } from './send.js';

	/** @type {{ revision: number, onclose: () => void }} */
	let { revision, onclose } = $props();

	const FILES = /** @type {const} */ ([
		[
			'services',
			'services.yaml',
			t('Groupes, services et leurs cartes (sonarr, proxmox, qbittorrent…).')
		],
		['bookmarks', 'bookmarks.yaml', t('Facultatif : tes favoris, pour la carte LIENS.')]
	]);

	let files = $state({ services: '', bookmarks: '' });
	/** @type {any} */
	let plan = $state(null);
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
					bookmarks: plan.bookmarks.reduce(
						(/** @type {number} */ sum, /** @type {any} */ group) => sum + group.items.length,
						0
					)
				}
			: null
	);
	const empty = $derived(count && !count.services && !count.bookmarks && !plan.sources.length);

	/**
	 * @param {'services' | 'bookmarks'} key
	 * @param {Event} event
	 */
	async function load(key, event) {
		const file = /** @type {HTMLInputElement} */ (event.currentTarget).files?.[0];
		if (file) files[key] = await file.text();
		plan = null;
	}

	/** @param {boolean} apply */
	async function run(apply) {
		busy = true;
		message = '';
		const result = await send('/api/settings/import', { revision, ...files, apply });
		busy = false;
		if (!('plan' in result)) {
			message = result.message ?? t('Refusé.');
			return;
		}
		plan = result.plan;
		if (!apply) return;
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
				'Import terminé : {services}, {apis}, {bookmarks}. Une sauvegarde de la configuration précédente est disponible dans l’onglet YAML.',
				{
					services: t(
						{ one: '{n} service', other: '{n} services' },
						{ n: count?.services ?? 0 }
					),
					apis: t({ one: '{n} API', other: '{n} API' }, { n: plan.sources.length }),
					bookmarks: t(
						{ one: '{n} favori', other: '{n} favoris' },
						{ n: count?.bookmarks ?? 0 }
					)
				}
			)}
		</p>
	{:else}
		<p class="hint">{t('settings.homepage.intro')}</p>
		{#each FILES as [key, name, hint] (key)}
			<div class="field">
				<label class="label" for="import-{key}">{name}</label>
				<textarea
					id="import-{key}"
					class="input font-mono"
					rows="6"
					spellcheck="false"
					bind:value={files[key]}
					oninput={() => (plan = null)}></textarea>
				<span class="row">
					<span class="hint">{hint}</span>
					<label class="file font-mono">
						{t('CHARGER LE FICHIER')}
						<input
							type="file"
							accept=".yaml,.yml,text/yaml"
							onchange={(event) => load(key, event)}
						/>
					</label>
				</span>
			</div>
		{/each}
	{/if}

	{#if plan && !done}
		<div class="plan" aria-live="polite">
			{#if empty}
				<p class="hint">
					{t('Rien à importer : ces éléments existent déjà ou les fichiers sont vides.')}
				</p>
			{:else}
				<p class="sum font-mono">
					{t({ one: '{n} service', other: '{n} services' }, { n: count?.services ?? 0 })} · {t(
						{ one: '{n} API', other: '{n} API' },
						{ n: plan.sources.length }
					)} · {t({ one: '{n} favori', other: '{n} favoris' }, { n: count?.bookmarks ?? 0 })}
				</p>
				{#each plan.services as group (group.group)}
					<p class="line">
						<span class="what">{group.group}</span>
						{group.items.map((/** @type {any} */ item) => item.name).join(', ')}
					</p>
				{/each}
				{#each plan.sources as source (source.id)}
					<p class="line">
						<span class="what">API {source.id}</span>
						{source.from}{source.url ? ` · ${source.url}` : ''}
					</p>
				{/each}
				{#each plan.bookmarks as group (group.group)}
					<p class="line">
						<span class="what">{t('Favoris')} {group.group}</span>
						{group.items.map((/** @type {any} */ item) => item.name).join(', ')}
					</p>
				{/each}
			{/if}
			{#if plan.notes.length}
				<p class="label">{t('À FAIRE À LA MAIN')}</p>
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
				{#if plan && !empty}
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
						disabled={busy || !(files.services.trim() || files.bookmarks.trim())}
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
	.hint {
		margin: 0;
		color: var(--color-label);
		font-size: 0.8rem;
	}
	.file {
		position: relative;
		display: inline-flex;
		align-items: center;
		min-height: var(--hit);
		padding: 0 0.6rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.72rem;
		cursor: pointer;
	}
	.file:hover {
		background: rgb(255 255 255 / 0.2);
	}
	.file:focus-within {
		outline: 1px solid var(--acc);
	}
	.file input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.plan {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: 0.6rem 0.7rem;
		border-left: 2px solid var(--acc);
		background: color-mix(in srgb, var(--acc) 8%, transparent);
	}
	.sum {
		margin: 0 0 0.2rem;
		color: var(--color-bright);
		font-size: 0.8rem;
	}
	.line {
		margin: 0;
		color: var(--color-ink);
		font-size: 0.82rem;
		overflow-wrap: anywhere;
	}
	.what {
		margin-right: 0.4rem;
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.72rem;
		text-transform: uppercase;
	}
	.notes {
		margin: 0;
		padding-left: 1.1rem;
		color: var(--color-ink);
		font-size: 0.8rem;
	}
	.ok {
		margin: 0;
		color: var(--color-bright);
		font-size: 0.8rem;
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
	@media (pointer: coarse) {
		.cmd {
			min-height: 44px;
		}
	}
</style>
