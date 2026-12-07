<script>
	import { t } from '#lib/i18n/t.js';
	import { API_TEMPLATES, templateById } from '#lib/providers/api-templates.js';
	import { API_FORMATS, API_OPS } from '#lib/providers/api.js';

	/**
	 * Le choix des champs d'une carte API : l'arbre de la réponse, lu derrière le mot de passe admin, une case par
	 * champ, son libellé et son format. En chiffres, n'importe quel champ ; en liste, un tableau, puis les champs de
	 * ses éléments.
	 * @type {{
	 *   source: string,
	 *   options: {
	 *     view?: string,
	 *     list?: string,
	 *     fields?: { path: string, label?: string, format?: string }[],
	 *     alert?: { path: string, op: string, value: string | number | boolean, message?: string }
	 *   },
	 *   onfields: (choice: Record<string, unknown>) => Promise<string>
	 * }}
	 */
	let { source, options, onfields } = $props();

	const FORMAT_WORDS = /** @type {Record<string, string>} */ ({
		get auto() {
			return t('auto');
		},
		get number() {
			return t('nombre');
		},
		get bytes() {
			return t('octets');
		},
		percent: '%',
		get duration() {
			return t('durée (s)');
		},
		get date() {
			return t('date');
		},
		get text() {
			return t('texte');
		}
	});

	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();
	let tree = $state(
		/** @type {{ path: string, type: string, sample: string, length?: number }[] | null} */ (null)
	);
	let phase = $state(/** @type {'idle' | 'loading' | 'locked' | 'error'} */ ('idle'));
	let message = $state('');
	let password = $state('');
	let filter = $state('');
	let busy = $state(false);
	let view = $state('numbers');
	let list = $state('');
	/** @type {Map<string, { label: string, format: string }>} */
	let chosen = $state(new Map());
	/** La condition d'alerte : un champ (vide, pas d'alerte), une comparaison, une valeur, un message. */
	let alert = $state({ path: '', op: '>', value: '', message: '' });
	/** Le titre du modèle appliqué : écrit seulement si la carte n'a pas le sien. */
	let title = $state('');

	export async function open() {
		view = options.view === 'list' ? 'list' : 'numbers';
		list = options.list ?? '';
		chosen = new Map(
			(options.fields ?? []).map((field) => [
				field.path,
				{ label: field.label ?? '', format: field.format ?? 'auto' }
			])
		);
		alert = {
			path: options.alert?.path ?? '',
			op: options.alert?.op ?? '>',
			value: options.alert ? String(options.alert.value) : '',
			message: options.alert?.message ?? ''
		};
		title = '';
		filter = '';
		message = '';
		dialog?.showModal();
		await load();
	}

	async function load() {
		phase = 'loading';
		const response = await fetch(
			`/api/settings/api-fields?source=${encodeURIComponent(source)}`
		).catch(() => null);
		if (response?.status === 401) {
			phase = 'locked';
			return;
		}
		if (!response?.ok) {
			phase = 'error';
			message = (await response?.json().catch(() => null))?.message ?? t('Réponse illisible');
			return;
		}
		tree = await response.json();
		phase = 'idle';
	}

	/** @param {SubmitEvent} event */
	async function unlock(event) {
		event.preventDefault();
		busy = true;
		const response = await fetch('/api/settings/session', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ password })
		}).catch(() => null);
		busy = false;
		password = '';
		if (!response?.ok) {
			message = (await response?.json().catch(() => null))?.message ?? t('Refusé');
			return;
		}
		message = '';
		await load();
	}

	const arrays = $derived((tree ?? []).filter((node) => node.type === 'array'));
	/** Les champs qu'on peut cocher : des valeurs, à la racine en chiffres, sous l'élément de la liste sinon. */
	const leaves = $derived.by(() => {
		const prefix = view === 'list' ? `${list}.0.` : '';
		const needle = filter.trim().toLowerCase();
		return (tree ?? [])
			.filter((node) => node.type !== 'object' && node.type !== 'array')
			.filter((node) => (view === 'list' ? list && node.path.startsWith(prefix) : true))
			.map((node) => ({ ...node, path: node.path.slice(prefix.length) }))
			.filter((node) => !node.path.includes('.0.') || view === 'numbers')
			.filter((node) => !needle || node.path.toLowerCase().includes(needle));
	});

	/** Ce qu'une condition peut surveiller : toute valeur de la réponse, hors des éléments d'un tableau. */
	const watchable = $derived(
		(tree ?? []).filter(
			(node) =>
				node.type !== 'object' && node.type !== 'array' && !/(^|\.)\d+(\.|$)/.test(node.path)
		)
	);

	/** @param {string} path @param {boolean} on */
	function pick(path, on) {
		const next = new Map(chosen);
		if (on) next.set(path, next.get(path) ?? { label: '', format: 'auto' });
		else next.delete(path);
		chosen = next;
	}
	/** @param {string} path @param {'label' | 'format'} key @param {string} value */
	function set(path, key, value) {
		const next = new Map(chosen);
		const field = next.get(path);
		if (field) next.set(path, { ...field, [key]: value });
		chosen = next;
	}
	/**
	 * Un modèle coche les champs d'un service connu, sa vue et son alerte ; on peut ensuite les retoucher.
	 * @param {string} id
	 */
	function applyTemplate(id) {
		const card = templateById(id)?.card;
		if (!card) return;
		view = card.view;
		title = card.title;
		list = card.list ?? '';
		chosen = new Map(
			card.fields.map((field) => [
				field.path,
				{ label: field.label ?? '', format: field.format ?? 'auto' }
			])
		);
		alert = card.alert
			? {
					path: card.alert.path,
					op: card.alert.op,
					value: String(card.alert.value),
					message: card.alert.message ?? ''
				}
			: { path: '', op: '>', value: '', message: '' };
	}

	/** @param {string} value */
	function choose(value) {
		view = value;
		chosen = new Map();
	}

	async function save() {
		busy = true;
		const fields = [...chosen].map(([path, field]) => ({
			path,
			...(field.label.trim() ? { label: field.label.trim() } : {}),
			format: field.format
		}));
		const value = alert.value.trim();
		const condition =
			alert.path && value
				? {
						path: alert.path,
						op: alert.op,
						// Un nombre reste un nombre dans le YAML ; le reste, du texte (`ok`, `true`).
						value: /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value,
						...(alert.message.trim() ? { message: alert.message.trim() } : {})
					}
				: undefined;
		const problem = await onfields({
			view,
			...(title ? { title } : {}),
			...(view === 'list' && list ? { list } : {}),
			fields,
			...(condition ? { alert: condition } : {})
		});
		busy = false;
		if (problem) message = problem;
		else dialog?.close();
	}
</script>

<dialog
	bind:this={dialog}
	class="cw-panel picker"
	aria-label={t('Champs de la carte {source}', { source })}
>
	<div class="head flex items-center justify-between gap-3">
		<h2 class="cw-tag">{t('CHAMPS // {source}', { source: source.toUpperCase() })}</h2>
		<button type="button" class="link font-mono" onclick={() => dialog?.close()}
			>{t('FERMER')}</button
		>
	</div>

	{#if phase === 'locked'}
		<form class="unlock" onsubmit={unlock}>
			<p class="text-label">
				{t(
					'La réponse entière de l’API peut contenir ce qu’on ne montre pas : son arbre demande le mot de passe admin.'
				)}
			</p>
			<label class="field">
				<span>{t('Mot de passe admin')}</span>
				<input type="password" bind:value={password} autocomplete="current-password" required />
			</label>
			<button type="submit" class="action font-mono" disabled={busy}>{t('DÉVERROUILLER')}</button>
		</form>
	{:else if phase === 'loading'}
		<p class="text-label font-mono">{t('Lecture de l’API…')}</p>
	{:else if phase === 'error'}
		<p class="bad font-mono">{message}</p>
	{:else if tree}
		<div class="controls">
			<label class="field">
				<span>{t('Modèle')}</span>
				<select
					class="font-mono"
					value=""
					onchange={(e) => (applyTemplate(e.currentTarget.value), (e.currentTarget.value = ''))}
				>
					<option value="">{t('appliquer…')}</option>
					{#each API_TEMPLATES as item (item.id)}<option value={item.id}>{item.name}</option>{/each}
				</select>
			</label>
			<fieldset class="views">
				<legend class="sr-only">{t('Forme de la carte')}</legend>
				<label
					><input
						type="radio"
						name="view"
						checked={view === 'numbers'}
						onchange={() => choose('numbers')}
					/>
					{t('CHIFFRES')}</label
				>
				<label
					><input
						type="radio"
						name="view"
						checked={view === 'list'}
						onchange={() => choose('list')}
					/>
					{t('LISTE')}</label
				>
			</fieldset>
			{#if view === 'list'}
				<label class="field">
					<span>{t('Tableau')}</span>
					<select
						class="font-mono"
						value={list}
						onchange={(e) => ((list = e.currentTarget.value), (chosen = new Map()))}
					>
						<option value="">{t('choisir…')}</option>
						{#each arrays as node (node.path)}
							<option value={node.path}>{node.path} ({node.length})</option>
						{/each}
					</select>
				</label>
			{/if}
			<label class="field">
				<span>{t('Chercher')}</span>
				<input type="search" bind:value={filter} placeholder={t('un chemin')} />
			</label>
		</div>

		<ul class="fields font-mono">
			{#each leaves as node (node.path)}
				{@const field = chosen.get(node.path)}
				<li class:on={!!field}>
					<label class="check">
						<input
							type="checkbox"
							checked={!!field}
							onchange={(e) => pick(node.path, e.currentTarget.checked)}
						/>
						<span class="path">{node.path}</span>
						<span class="sample text-label">{node.sample}</span>
					</label>
					{#if field}
						<input
							class="label"
							aria-label={t('Libellé de {path}', { path: node.path })}
							placeholder={t('libellé')}
							maxlength="40"
							value={field.label}
							oninput={(e) => set(node.path, 'label', e.currentTarget.value)}
						/>
						<select
							aria-label={t('Format de {path}', { path: node.path })}
							value={field.format}
							onchange={(e) => set(node.path, 'format', e.currentTarget.value)}
						>
							{#each API_FORMATS as format (format)}<option value={format}
									>{FORMAT_WORDS[format]}</option
								>{/each}
						</select>
					{/if}
				</li>
			{:else}
				<li class="text-label">
					{view === 'list' && !list ? t('Choisis d’abord un tableau.') : t('Aucun champ.')}
				</li>
			{/each}
		</ul>
	{/if}

	{#if tree && phase === 'idle'}
		<fieldset class="alert">
			<legend class="cw-label">{t('ALERTE')}</legend>
			<label class="field">
				<span>{t('Champ surveillé')}</span>
				<select class="font-mono" bind:value={alert.path}>
					<option value="">{t('aucun')}</option>
					{#each watchable as node (node.path)}
						<option value={node.path}>{node.path} ({node.sample})</option>
					{/each}
				</select>
			</label>
			{#if alert.path}
				<label class="field">
					<span>{t('Alerte si')}</span>
					<select class="font-mono" bind:value={alert.op}>
						{#each API_OPS as op (op)}<option value={op}>{op}</option>{/each}
					</select>
				</label>
				<label class="field">
					<span>{t('Valeur')}</span>
					<input class="font-mono" bind:value={alert.value} maxlength="100" placeholder="0" />
				</label>
				<label class="field grow">
					<span>{t('Message (facultatif)')}</span>
					<input
						bind:value={alert.message}
						maxlength="120"
						placeholder={t('Le titre de l’alerte')}
					/>
				</label>
			{/if}
		</fieldset>
	{/if}

	<div class="foot flex items-center justify-between gap-3">
		<p class="m-0 font-mono text-label" role="status">
			{message || t({ one: '{n} champ sur 24', other: '{n} champs sur 24' }, { n: chosen.size })}
		</p>
		{#if tree && phase === 'idle'}
			<button
				type="button"
				class="action font-mono"
				disabled={busy || chosen.size > 24}
				onclick={save}>{t('ENREGISTRER')}</button
			>
		{/if}
	</div>
</dialog>

<style>
	.picker {
		width: min(46rem, calc(100vw - 2rem));
		max-height: min(42rem, calc(100vh - 2rem));
		/* Centrée : le reset de Tailwind retire la marge automatique d'une fenêtre modale. */
		margin: auto;
		padding: 1rem;
		color: var(--color-ink);
		/* Fond et liseré : ceux de `cw-panel`, découpés aux angles. */
		--card-bg: var(--color-bg, #000);
		--card-blur: none;
		background: none;
		border: 0;
		overflow: hidden;
		flex-direction: column;
		gap: 0.75rem;
	}
	/* `cw-panel` donne un `display` : sans ceci, la fenêtre fermée resterait affichée. */
	.picker:not([open]) {
		display: none;
	}
	.picker[open] {
		display: flex;
	}
	.picker::backdrop {
		background: rgb(0 0 0 / 0.7);
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: end;
	}
	.views {
		display: flex;
		gap: 1rem;
		margin: 0;
		padding: 0;
		border: none;
		font-size: 0.8rem;
	}
	.views label,
	.check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		cursor: pointer;
	}
	.field {
		display: grid;
		gap: 0.25rem;
		font-size: 0.75rem;
		color: var(--color-label);
	}
	input:not([type='checkbox'], [type='radio']),
	select {
		min-height: 2.75rem;
		padding: 0 0.5rem;
		color: var(--color-ink);
		background: transparent;
		border: 1px solid var(--color-line);
		font: inherit;
	}
	.fields {
		flex: 1;
		min-height: 0;
		margin: 0;
		padding: 0;
		list-style: none;
		overflow-y: auto;
		font-size: 0.75rem;
	}
	.fields li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 10rem 7rem;
		gap: 0.5rem;
		align-items: center;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
	}
	.fields li > .check {
		grid-column: 1;
		min-width: 0;
	}
	.fields li:not(.on) > .check {
		grid-column: 1 / -1;
	}
	.path {
		color: var(--color-bright);
		overflow-wrap: anywhere;
	}
	.sample {
		margin-left: auto;
		max-width: 40%;
		overflow-wrap: anywhere;
		text-align: right;
	}
	.alert {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 0.75rem;
		margin: 0;
		padding: 0.5rem 0 0;
		border: none;
		border-top: 1px solid var(--color-line);
	}
	.alert legend {
		padding: 0;
		font-size: 0.7rem;
	}
	.alert .field {
		min-width: 0;
	}
	.alert select {
		max-width: 100%;
	}
	.alert .grow {
		flex: 1 1 12rem;
	}
	.unlock {
		display: grid;
		gap: 0.75rem;
		max-width: 24rem;
	}
	.action,
	.link {
		min-height: 2.75rem;
		padding: 0 1rem;
		color: var(--acc);
		background: transparent;
		border: 1px solid currentColor;
		cursor: pointer;
	}
	.link {
		border-color: transparent;
	}
	.action:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.bad {
		color: var(--color-warn);
	}
	@media (max-width: 40rem) {
		.fields li {
			grid-template-columns: 1fr 1fr;
		}
		.fields li > .check {
			grid-column: 1 / -1;
		}
	}
</style>
