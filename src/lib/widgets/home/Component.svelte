<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { locale, t } from '#lib/i18n/t.js';
	import { MAX_ENTITIES, entityOf } from '#lib/providers/homeassistant.js';
	import { sparkPoints } from '#lib/format.js';
	import { normalize } from '#lib/fx/search.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';

	/**
	 * La maison, par Home Assistant, en lecture seule. En haut, le résumé de toute la maison : lumières
	 * allumées, portes et fenêtres ouvertes, mouvements, présences. Dessous, les
	 * entités que la carte nomme (`options.entities`), chacune lue selon son type.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet,
	 *   options?: { entities?: import('#lib/providers/homeassistant.js').EntitySpec[], hide?: string[] },
	 *   onentities?: (entities: string[], alerts: Record<string, any>) => Promise<string>,
	 *   onhide?: (hide: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, tabs, options = {}, onentities, onhide } = $props();
	const hidden = $derived(hiddenOf('home', options.hide));

	const number = $derived(new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }));

	const uid = $props.id();
	const summary = $derived(data?.summary);
	/** Chaque ligne dit ce qu'elle compte ; un clic en donne la liste. */
	const lines = $derived(
		summary
			? [
					{
						id: 'lights',
						...summary.lights,
						label: t(
							{ one: 'lumière allumée', other: 'lumières allumées' },
							{ n: summary.lights.count }
						),
						tone: 'on'
					},
					{
						id: 'open',
						...summary.open,
						label: t(
							{ one: 'porte ou fenêtre ouverte', other: 'portes ou fenêtres ouvertes' },
							{ n: summary.open.count }
						),
						tone: 'warn'
					},
					{
						id: 'motion',
						...summary.motion,
						label: t(
							{ one: 'capteur de mouvement actif', other: 'capteurs de mouvement actifs' },
							{ n: summary.motion.count }
						),
						tone: 'on'
					},
					...(summary.people.total
						? [
								{
									id: 'people',
									...summary.people,
									label: t(
										{ one: 'présent sur {total}', other: 'présents sur {total}' },
										{ n: summary.people.count, total: summary.people.total }
									),
									tone: 'on'
								}
							]
						: [])
				]
			: []
	);

	/** Les entités de cette carte, dans l'ordre du YAML, avec le nom qu'elle leur donne. */
	const entities = $derived(
		(options.entities ?? []).slice(0, MAX_ENTITIES).flatMap((spec) => {
			const { entity, name } = entityOf(spec) ?? {};
			const found = entity ? data?.entities?.[entity] : null;
			return found ? [{ ...found, name: name ?? found.name }] : [];
		})
	);

	// Le menu ENTITÉS : toutes les entités de Home Assistant, demandées à son ouverture seulement. Chaque
	// ligne se coche pour la carte et, si l'entité peut alerter, pour l'alarme, avec ses seuils dessous.
	const DOMAINS = /** @type {Record<string, string>} */ ({
		get sensor() {
			return t('Capteurs');
		},
		get binary_sensor() {
			return t('Détecteurs');
		},
		get light() {
			return t('Lumières');
		},
		get switch() {
			return t('Interrupteurs');
		},
		get climate() {
			return t('Thermostats');
		},
		get cover() {
			return t('Volets');
		},
		get lock() {
			return t('Serrures');
		},
		get person() {
			return t('Personnes');
		},
		get device_tracker() {
			return t('Appareils suivis');
		},
		get fan() {
			return t('Ventilateurs');
		},
		get input_boolean() {
			return t('Interrupteurs virtuels');
		},
		get input_number() {
			return t('Nombres');
		},
		get number() {
			return t('Nombres');
		}
	});
	/** Au-delà, la liste demande d'affiner la recherche plutôt que d'afficher des milliers de cases. */
	const SHOWN = 300;
	/** @typedef {{ id: string, name: string, domain: string, danger: string, numeric: boolean, on: string, unit: string }} Item */
	/** @typedef {{ checked: boolean | null, above: string, below: string, open: string, critical: boolean }} Rule */
	/** @type {Item[] | null} */
	let catalog = $state(null);
	let loadProblem = $state('');
	let query = $state('');
	/** @type {string[]} */
	let picked = $state([]);
	/** Les entités de la carte à l'ouverture : leur rubrique, en tête, ne bouge pas pendant qu'on coche. */
	/** @type {string[]} */
	let onCard = $state([]);
	/** L'alarme de chaque entité ; `checked: null`, celle par défaut (oui pour un détecteur de danger). */
	/** @type {Record<string, Rule>} */
	let rules = $state({});
	let saving = $state(false);
	let saveProblem = $state('');
	/** @type {HTMLInputElement | undefined} */
	let search = $state();
	const chosenIds = $derived(
		/** @type {string[]} */ (
			(options.entities ?? []).map((spec) => entityOf(spec)?.entity).filter(Boolean)
		)
	);
	/** @param {unknown} n */
	const field = (n) => (typeof n === 'number' ? String(n).replace('.', ',') : '');

	async function openPicker() {
		picked = [...chosenIds];
		onCard = [...chosenIds];
		rules = Object.fromEntries(
			(options.entities ?? []).flatMap((spec) => {
				const { entity, alert } = entityOf(spec) ?? {};
				if (!entity) return [];
				const set = alert || {};
				return [
					[
						entity,
						{
							checked: alert === false ? false : alert ? true : null,
							above: field(set.above),
							below: field(set.below),
							open: field(set.open),
							critical: set.severity === 'critical'
						}
					]
				];
			})
		);
		query = '';
		saveProblem = '';
		requestAnimationFrame(() => search?.focus());
		if (catalog) return;
		loadProblem = '';
		const at = data?.source ? `?sources=${encodeURIComponent(data.source)}` : '';
		const response = await fetch(`/api/home/entities${at}`).catch(() => null);
		if (response?.ok) catalog = await response.json();
		else loadProblem = response ? await response.text() : t('Preemdesk injoignable');
	}
	/** Sans accents ni majuscules, comme la recherche de l'en-tête. */
	const matches = $derived.by(() => {
		const needle = normalize(query);
		const list = (catalog ?? []).filter(
			(e) => !needle || normalize(`${e.name} ${e.id} ${DOMAINS[e.domain] ?? ''}`).includes(needle)
		);
		const rest = list.filter((e) => !onCard.includes(e.id));
		return {
			// Celles de la carte, dans l'ordre de la carte : de quoi régler leurs alarmes sans les chercher.
			card: list
				.filter((e) => onCard.includes(e.id))
				.sort((a, b) => onCard.indexOf(a.id) - onCard.indexOf(b.id)),
			total: rest.length,
			shown: rest.slice(0, SHOWN)
		};
	});
	const groups = $derived.by(() => {
		/** @type {Map<string, Item[]>} */
		const map = new Map();
		for (const e of matches.shown) map.set(e.domain, [...(map.get(e.domain) ?? []), e]);
		// Les domaines que la carte sait lire d'abord, dans l'ordre de DOMAINS ; le reste (automatisations…) ensuite.
		const known = Object.keys(DOMAINS);
		const rank = (/** @type {string} */ d) => (known.includes(d) ? known.indexOf(d) : known.length);
		return [
			...(matches.card.length
				? [{ domain: '', label: t('Sur la carte'), items: matches.card }]
				: []),
			...[...map]
				.sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
				.map(([domain, items]) => ({ domain, label: DOMAINS[domain] ?? domain, items }))
		];
	});
	/** @param {string} id */
	function toggle(id) {
		picked = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
	}
	/** @param {Item} item */
	const watches = (item) => Boolean(item.danger || item.numeric || item.on);
	/** Une alarme ne vaut que pour une entité de la carte. @param {Item} item */
	const alarmOn = (item) =>
		watches(item) && picked.includes(item.id) && (rules[item.id]?.checked ?? !!item.danger);
	/** Cocher l'alarme d'une entité absente de la carte l'y ajoute. @param {Item} item */
	function toggleAlarm(item) {
		const on = !alarmOn(item);
		rules[item.id] = {
			...(rules[item.id] ?? { above: '', below: '', open: '', critical: false }),
			checked: on
		};
		if (on && !picked.includes(item.id)) picked = [...picked, item.id];
	}
	/** Un champ vide ne compte pas ; « 21,5 » vaut 21.5. @param {string} text */
	const parsed = (text) => {
		const n = Number(text.trim().replace(',', '.'));
		return text.trim() && Number.isFinite(n) ? n : undefined;
	};
	/** @param {MouseEvent} event */
	async function save(event) {
		if (!onentities || !catalog || picked.length > MAX_ENTITIES) return;
		const byId = new Map(catalog.map((item) => [item.id, item]));
		// Une entité que Home Assistant ne connaît plus garde ce que le YAML dit d'elle.
		/** @type {Record<string, any>} */
		const alerts = {};
		for (const id of picked) {
			const item = byId.get(id);
			if (!item) continue;
			if (item.danger) {
				alerts[id] = alarmOn(item) ? null : false;
				continue;
			}
			const rule = rules[id];
			const above = rule && item.numeric ? parsed(rule.above) : undefined;
			const below = rule && item.numeric ? parsed(rule.below) : undefined;
			const open = rule && item.on ? parsed(rule.open) : undefined;
			const set = {
				...(above !== undefined ? { above } : {}),
				...(below !== undefined ? { below } : {}),
				...(open !== undefined ? { open: Math.max(1, Math.round(open)) } : {})
			};
			alerts[id] =
				alarmOn(item) && Object.keys(set).length
					? { ...set, ...(rule?.critical ? { severity: 'critical' } : {}) }
					: null;
		}
		const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]');
		saving = true;
		saveProblem = await onentities(picked, alerts);
		saving = false;
		if (!saveProblem) /** @type {HTMLElement | null} */ (menu)?.hidePopover();
	}

	/** @param {any} entity */
	const toneOf = (entity) =>
		entity.alarm
			? 'alarm'
			: entity.missing || entity.text === 'indisponible'
				? 'warn'
				: entity.active === true
					? 'on'
					: entity.active === false
						? 'off'
						: 'value';
</script>

{#snippet row(/** @type {Item} */ item)}
	{@const alarm = alarmOn(item)}
	{@const rule = rules[item.id]}
	<div class="row">
		<label class="choice">
			<input type="checkbox" checked={picked.includes(item.id)} onchange={() => toggle(item.id)} />
			<span class="min-w-0"
				><span class="block">{item.name}</span><span class="id block text-label"
					>{item.id}{#if item.danger}
						{t(' · critique : {danger}', { danger: item.danger })}{/if}</span
				></span
			>
		</label>
		{#if watches(item)}
			<label class="alarm" title={t('Alarme : {name}', { name: item.name })}>
				<input
					type="checkbox"
					checked={alarm}
					onchange={() => toggleAlarm(item)}
					aria-label={t('Alarme : {name}', { name: item.name })}
				/>
			</label>
		{/if}
		{#if alarm && !item.danger && rule}
			<div class="limits">
				{#if item.numeric}
					<label
						>{t('au-dessus de')}
						<input
							inputmode="decimal"
							bind:value={rule.above}
							aria-label={t('{name} : au-dessus de', { name: item.name })}
						/>{item.unit}</label
					>
					<label
						>{t('en dessous de')}
						<input
							inputmode="decimal"
							bind:value={rule.below}
							aria-label={t('{name} : en dessous de', { name: item.name })}
						/>{item.unit}</label
					>
				{/if}
				{#if item.on}
					<label
						>{t('{state} depuis plus de', { state: item.on })}
						<input
							inputmode="numeric"
							bind:value={rule.open}
							aria-label={t('{name} : {state} depuis plus de, en minutes', {
								name: item.name,
								state: item.on
							})}
						/>min</label
					>
				{/if}
				<label
					><input type="checkbox" bind:checked={rule.critical} />
					{t('critique, orange sinon')}</label
				>
			</div>
		{/if}
	</div>
{/snippet}

<Panel tag={t('MAISON')} source={data?.source} {status} hasData={!!data} {tabs}>
	{#snippet tagAction()}
		{#if onentities}
			<CardMenu
				id="{uid}-entities"
				label={t('ENTITÉS')}
				title={t('Choisir les entités de la carte et leurs alarmes')}
				onopen={openPicker}
			>
				<div class="picker font-mono">
					<input
						bind:this={search}
						type="search"
						placeholder={t('Chercher : salon, temperature, light…')}
						aria-label={t('Chercher une entité')}
						bind:value={query}
					/>
					<p class="cols m-0 text-label" aria-hidden="true">
						<span>{t('CARTE')}</span><span>{t('ALARME')}</span>
					</p>
					<div class="choices">
						{#if loadProblem}
							<p class="m-0 bad">{loadProblem}</p>
						{:else if !catalog}
							<p class="m-0 text-label">{t('Lecture de Home Assistant…')}</p>
						{:else}
							{#each groups as group (group.domain)}
								<p class="domain m-0">{group.label}</p>
								{#each group.items as item (item.id)}
									{@render row(item)}
								{/each}
							{:else}
								<p class="m-0 text-label">{t('Aucune entité pour cette recherche.')}</p>
							{/each}
							{#if matches.total > SHOWN}
								<p class="m-0 text-label">
									{t('{n} de plus : affine la recherche.', { n: matches.total - SHOWN })}
								</p>
							{/if}
						{/if}
					</div>
					{#if saveProblem}<p class="m-0 bad">{saveProblem}</p>{/if}
					<div class="actions">
						<span class="text-label"
							><span class:bad={picked.length > MAX_ENTITIES}>{picked.length} / {MAX_ENTITIES}</span
							>
							{t('· alarme sans seuil : rien')}</span
						>
						<button
							type="button"
							class="cw-card-action"
							disabled={saving || !catalog || picked.length > MAX_ENTITIES}
							onclick={save}>{saving ? '…' : t('VALIDER')}</button
						>
					</div>
				</div>
			</CardMenu>
		{/if}
		{#if onhide}<CardGear title={t('Maison')} fields={CARD_FIELDS.home} {hidden} {onhide} />{/if}
	{/snippet}
	{#if summary && !hidden.has('summary')}
		<ul class="summary m-0 list-none p-0 font-mono">
			{#each lines as line (line.id)}
				<li class="line" class:hot={line.count > 0} data-tone={line.tone} data-search>
					{#snippet text()}
						<b>{line.count}</b>
						<span class="text-label">{line.label}</span>
					{/snippet}
					{#if line.names?.length}
						<CardMenu
							id="{uid}-{line.id}"
							label={line.label}
							title={t('{count} {label} : la liste', { count: line.count, label: line.label })}
							trigger={text}
						>
							<ul class="names m-0 list-none p-0 font-mono">
								{#each line.names as name, i (i)}<li>{name}</li>{/each}
								{#if line.count > line.names.length}
									<li class="text-label">
										{t('et {n} de plus', { n: line.count - line.names.length })}
									</li>
								{/if}
							</ul>
						</CardMenu>
					{:else}
						{@render text()}
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if entities.length}
		<ul class="entities m-0 list-none p-0">
			{#each entities as entity (entity.id)}
				{@const tone = toneOf(entity)}
				{@const curve = entity.curve ? sparkPoints(entity.curve, 100) : null}
				<li class="entity" data-tone={tone} data-search>
					{#if curve?.line && !hidden.has('curves')}
						<svg class="curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
							<polygon points={curve.area} />
							<polyline points={curve.line} />
						</svg>
					{/if}
					<span class="name cw-clip text-label" use:autoScroll={entity.name}
						><span>{entity.name}</span></span
					>
					<span class="state font-mono">
						{#if entity.value !== null && tone !== 'warn'}
							<b>{number.format(entity.value)}</b><small>{entity.unit}</small>
							{#if entity.target !== null}
								<small class="text-label">→ {number.format(entity.target)}{entity.unit}</small>
							{/if}
						{:else}
							<b class="word">{entity.text}</b>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	{:else if summary && !options.entities?.length}
		<p class="hint m-0 font-mono text-micro text-label">
			{onentities
				? t('Des entités à suivre ? ENTITÉS, à côté du titre, ou')
				: t('Des entités à suivre ?')}
			<code>options.entities</code>
			{t('dans le YAML.')}
		</p>
	{/if}
</Panel>

<style>
	/* Le résumé : une ligne de chiffres, chacun avec son mot ; allumé quand il y a quelque chose. */
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 1rem;
		padding-bottom: 0.5rem;
		margin-bottom: 0.5rem;
		border-bottom: 1px solid var(--color-line);
	}
	.line,
	.line :global(.trigger) {
		display: inline-flex;
		align-items: baseline;
		gap: 0.35rem;
		font-size: 0.7rem;
	}
	.line :global(.trigger:hover .text-label) {
		color: var(--color-bright);
		text-decoration: underline dotted;
	}
	.names {
		max-height: 16rem;
		min-width: 12rem;
		padding: 0.2rem 0.4rem;
		overflow-y: auto;
		font-size: 0.72rem;
		line-height: 1.6;
	}
	.line b {
		color: var(--color-label);
		font-size: 1.1rem;
		font-weight: 600;
		line-height: 1;
	}
	.line.hot[data-tone='on'] b {
		color: var(--acc);
	}
	.line.hot[data-tone='warn'] b {
		color: var(--color-warn);
	}
	/* Les entités : des tuiles qui se rangent selon la largeur de la carte ; la liste défile si besoin. */
	.entities {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
		align-content: start;
		gap: 0.4rem;
		overflow-y: auto;
	}
	.entity {
		--c: var(--color-bright);
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
		padding: 0.3rem 0.5rem;
		border-left: 2px solid var(--c);
		background: rgb(0 0 0 / 0.35);
	}
	.entity[data-tone='on'] {
		--c: var(--acc);
	}
	.entity[data-tone='off'] {
		--c: var(--color-line);
	}
	.entity[data-tone='alarm'] {
		--c: var(--color-red);
	}
	.entity[data-tone='warn'] {
		--c: var(--color-warn);
	}
	/* Les dernières 24 h en filigrane, sous la valeur. */
	.curve {
		position: absolute;
		inset: 35% 0 0 0;
		z-index: -1;
		width: 100%;
		height: 65%;
		opacity: 0.45;
	}
	.curve polygon {
		fill: var(--c);
		fill-opacity: 0.12;
	}
	.curve polyline {
		fill: none;
		stroke: var(--c);
		stroke-width: 1.25;
		vector-effect: non-scaling-stroke;
	}
	.name {
		font-size: 0.7rem;
	}
	.state {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.25rem;
		color: var(--c);
	}
	.entity[data-tone='off'] .state {
		color: var(--color-label);
	}
	.state b {
		font-size: 1.15rem;
		font-weight: 600;
		line-height: 1.1;
	}
	.state b.word {
		font-size: 0.85rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.state small {
		font-size: 0.7rem;
	}
	/* Le menu ENTITÉS : la recherche, la liste par domaine qui défile, le compte et VALIDER. */
	.picker {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		width: min(28rem, calc(100vw - 2rem));
		font-size: 0.75rem;
	}
	.picker input[type='search'] {
		min-height: var(--hit);
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
	}
	.picker input[type='search']:focus-visible {
		outline-offset: -2px;
	}
	.choices {
		max-height: min(22rem, 60dvh);
		overflow-y: auto;
	}
	.domain {
		margin-top: 0.5rem;
		color: var(--acc);
		font-size: 0.68rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}
	/* Deux colonnes : la carte à gauche, avec le nom ; l'alarme à droite, sous son en-tête. */
	.cols {
		display: flex;
		justify-content: space-between;
		font-size: 0.62rem;
		letter-spacing: 0.14em;
	}
	.cols span:last-child,
	.alarm {
		width: 3.75rem;
		text-align: center;
	}
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		border-top: 1px solid var(--color-line-soft);
	}
	.choice,
	.alarm {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.2rem;
		padding: 0.15rem 0;
		cursor: pointer;
	}
	.alarm {
		justify-content: center;
		align-self: stretch;
	}
	.choice input {
		flex: none;
		accent-color: var(--acc);
	}
	.alarm input {
		accent-color: var(--color-red);
	}
	.id {
		font-size: 0.65rem;
		overflow-wrap: anywhere;
	}
	.actions {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.bad {
		color: var(--color-red);
	}
	/* Sous une alarme cochée, ses seuils, sur toute la largeur de la ligne. */
	.limits {
		grid-column: 1 / -1;
		display: grid;
		justify-items: start;
		gap: 0.3rem;
		padding: 0 0 0.5rem 1.6rem;
		color: var(--color-label);
	}
	.limits label {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.limits input:not([type='checkbox']) {
		width: 4.5rem;
		min-height: 2rem;
		padding: 0 0.4rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
		text-align: right;
	}
	.limits input[type='checkbox'] {
		accent-color: var(--color-red);
	}
	@media (pointer: coarse) {
		.limits input:not([type='checkbox']) {
			min-height: 44px;
		}
	}
	@media (pointer: coarse) {
		.choice,
		.alarm {
			min-height: 44px;
		}
	}
	.hint code {
		color: var(--color-bright);
	}
</style>
