<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { DANGERS, MAX_ENTITIES, entityOf } from '#lib/providers/homeassistant.js';
	import { sparkPoints } from '#lib/format.js';
	import { normalize } from '#lib/fx/search.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * La maison, par Home Assistant, en lecture seule. En haut, le résumé de toute la maison : lumières
	 * allumées, portes et fenêtres ouvertes, mouvements, présences. Dessous, les
	 * entités que la carte nomme (`options.entities`), chacune lue selon son type.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet,
	 *   options?: { entities?: import('#lib/providers/homeassistant.js').EntitySpec[] },
	 *   onentities?: (entities: string[]) => Promise<string>,
	 *   onalerts?: (alerts: Record<string, any>) => Promise<string>
	 * }}
	 */
	let { data, status, tabs, options = {}, onentities, onalerts } = $props();

	const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

	const uid = $props.id();
	const summary = $derived(data?.summary);
	/** @param {number} n @param {string} one @param {string} many */
	const plural = (n, one, many) => (n > 1 ? many : one);
	/** Chaque ligne dit ce qu'elle compte ; un clic en donne la liste. */
	const lines = $derived(
		summary
			? [
					{
						id: 'lights',
						...summary.lights,
						label: plural(summary.lights.count, 'lumière allumée', 'lumières allumées'),
						tone: 'on'
					},
					{
						id: 'open',
						...summary.open,
						label: plural(
							summary.open.count,
							'porte ou fenêtre ouverte',
							'portes ou fenêtres ouvertes'
						),
						tone: 'warn'
					},
					{
						id: 'motion',
						...summary.motion,
						label: plural(
							summary.motion.count,
							'capteur de mouvement actif',
							'capteurs de mouvement actifs'
						),
						tone: 'on'
					},
					...(summary.people.total
						? [
								{
									id: 'people',
									...summary.people,
									label: `${plural(summary.people.count, 'présent', 'présents')} sur ${summary.people.total}`,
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

	// Le menu ENTITÉS : toutes les entités de Home Assistant, demandées à son ouverture seulement.
	const DOMAINS = /** @type {Record<string, string>} */ ({
		sensor: 'Capteurs',
		binary_sensor: 'Détecteurs',
		light: 'Lumières',
		switch: 'Interrupteurs',
		climate: 'Thermostats',
		cover: 'Volets',
		lock: 'Serrures',
		person: 'Personnes',
		device_tracker: 'Appareils suivis',
		fan: 'Ventilateurs',
		input_boolean: 'Interrupteurs virtuels',
		input_number: 'Nombres',
		number: 'Nombres'
	});
	/** Au-delà, la liste demande d'affiner la recherche plutôt que d'afficher des milliers de cases. */
	const SHOWN = 300;
	/** @type {{ id: string, name: string, domain: string }[] | null} */
	let catalog = $state(null);
	let loadProblem = $state('');
	let query = $state('');
	/** @type {string[]} */
	let picked = $state([]);
	let saving = $state(false);
	let saveProblem = $state('');
	/** @type {HTMLInputElement | undefined} */
	let search = $state();
	const chosenIds = $derived(
		/** @type {string[]} */ (
			(options.entities ?? []).map((spec) => entityOf(spec)?.entity).filter(Boolean)
		)
	);

	async function openPicker() {
		picked = [...chosenIds];
		query = '';
		saveProblem = '';
		requestAnimationFrame(() => search?.focus());
		if (catalog) return;
		loadProblem = '';
		const at = data?.source ? `?sources=${encodeURIComponent(data.source)}` : '';
		const response = await fetch(`/api/home/entities${at}`).catch(() => null);
		if (response?.ok) catalog = await response.json();
		else loadProblem = response ? await response.text() : 'Preemdesk injoignable';
	}
	/** Sans accents ni majuscules, comme la recherche de l'en-tête. */
	const matches = $derived.by(() => {
		const needle = normalize(query);
		const list = (catalog ?? []).filter(
			(e) => !needle || normalize(`${e.name} ${e.id} ${DOMAINS[e.domain] ?? ''}`).includes(needle)
		);
		return { total: list.length, shown: list.slice(0, SHOWN) };
	});
	const groups = $derived.by(() => {
		/** @type {Map<string, { id: string, name: string, domain: string }[]>} */
		const map = new Map();
		for (const e of matches.shown) map.set(e.domain, [...(map.get(e.domain) ?? []), e]);
		// Les domaines que la carte sait lire d'abord, dans l'ordre de DOMAINS ; le reste (automatisations…) ensuite.
		const known = Object.keys(DOMAINS);
		const rank = (/** @type {string} */ d) => (known.includes(d) ? known.indexOf(d) : known.length);
		return [...map]
			.sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
			.map(([domain, items]) => ({ domain, label: DOMAINS[domain] ?? domain, items }));
	});
	/** @param {string} id */
	function toggle(id) {
		picked = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
	}
	/** @param {MouseEvent} event */
	async function save(event) {
		if (!onentities || picked.length > MAX_ENTITIES) return;
		const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]');
		saving = true;
		saveProblem = await onentities(picked);
		saving = false;
		if (!saveProblem) /** @type {HTMLElement | null} */ (menu)?.hidePopover();
	}

	// Le menu ALERTES : une ligne par entité de la carte qui peut alerter, cochée si elle alerte.
	/** @typedef {{ id: string, name: string, unit: string, danger: string, numeric: boolean, on: string, checked: boolean, above: string, below: string, open: string, critical: boolean }} Rule */
	/** @type {Rule[]} */
	let rules = $state([]);
	let alertSaving = $state(false);
	let alertProblem = $state('');
	/** @param {unknown} n */
	const field = (n) => (typeof n === 'number' ? String(n).replace('.', ',') : '');
	function openAlerts() {
		alertProblem = '';
		const specs = new Map(
			(options.entities ?? []).map((spec) => [entityOf(spec)?.entity, entityOf(spec)?.alert])
		);
		rules = entities.flatMap((entity) => {
			const danger = (entity.domain === 'binary_sensor' && DANGERS[entity.kind ?? '']) || '';
			const numeric = entity.value !== null;
			const on = entity.active !== null && !danger ? (entity.on ?? 'actif') : '';
			if (!danger && !numeric && !on) return [];
			const rule = specs.get(entity.id);
			const set = rule || {};
			return [
				{
					id: entity.id,
					name: entity.name,
					unit: entity.unit,
					danger,
					numeric,
					on,
					checked: danger ? rule !== false : !!rule,
					above: field(set.above),
					below: field(set.below),
					open: field(set.open),
					critical: set.severity === 'critical'
				}
			];
		});
	}
	/** Un champ vide ne compte pas ; « 21,5 » vaut 21.5. @param {string} text */
	const parsed = (text) => {
		const n = Number(text.trim().replace(',', '.'));
		return text.trim() && Number.isFinite(n) ? n : undefined;
	};
	/** @param {MouseEvent} event */
	async function saveAlerts(event) {
		if (!onalerts) return;
		/** @type {Record<string, any>} */
		const alerts = {};
		for (const rule of rules) {
			if (rule.danger) {
				alerts[rule.id] = rule.checked ? null : false;
				continue;
			}
			const above = rule.numeric ? parsed(rule.above) : undefined;
			const below = rule.numeric ? parsed(rule.below) : undefined;
			const open = rule.on ? parsed(rule.open) : undefined;
			const set = {
				...(above !== undefined ? { above } : {}),
				...(below !== undefined ? { below } : {}),
				...(open !== undefined ? { open: Math.max(1, Math.round(open)) } : {})
			};
			alerts[rule.id] =
				rule.checked && Object.keys(set).length
					? { ...set, ...(rule.critical ? { severity: 'critical' } : {}) }
					: null;
		}
		const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]');
		alertSaving = true;
		alertProblem = await onalerts(alerts);
		alertSaving = false;
		if (!alertProblem) /** @type {HTMLElement | null} */ (menu)?.hidePopover();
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

<Panel tag="MAISON" source={data?.source} {status} hasData={!!data} {tabs}>
	{#snippet tagAction()}
		{#if onentities}
			<CardMenu
				id="{uid}-entities"
				label="ENTITÉS"
				title="Choisir les entités de la carte"
				onopen={openPicker}
			>
				<div class="picker font-mono">
					<input
						bind:this={search}
						type="search"
						placeholder="Chercher : salon, temperature, light…"
						aria-label="Chercher une entité"
						bind:value={query}
					/>
					<div class="choices">
						{#if loadProblem}
							<p class="m-0 bad">{loadProblem}</p>
						{:else if !catalog}
							<p class="m-0 text-label">Lecture de Home Assistant…</p>
						{:else}
							{#each groups as group (group.domain)}
								<p class="domain m-0">{group.label}</p>
								{#each group.items as item (item.id)}
									<label class="choice">
										<input
											type="checkbox"
											checked={picked.includes(item.id)}
											onchange={() => toggle(item.id)}
										/>
										<span class="min-w-0"
											><span class="block">{item.name}</span><span class="id block text-label"
												>{item.id}</span
											></span
										>
									</label>
								{/each}
							{:else}
								<p class="m-0 text-label">Aucune entité pour cette recherche.</p>
							{/each}
							{#if matches.total > SHOWN}
								<p class="m-0 text-label">{matches.total - SHOWN} de plus : affine la recherche.</p>
							{/if}
						{/if}
					</div>
					{#if saveProblem}<p class="m-0 bad">{saveProblem}</p>{/if}
					<div class="actions">
						<span class="text-label" class:bad={picked.length > MAX_ENTITIES}
							>{picked.length} / {MAX_ENTITIES}</span
						>
						<button
							type="button"
							class="cw-card-action"
							disabled={saving || picked.length > MAX_ENTITIES}
							onclick={save}>{saving ? '…' : 'VALIDER'}</button
						>
					</div>
				</div>
			</CardMenu>
		{/if}
		{#if onalerts && entities.length}
			<CardMenu
				id="{uid}-alerts"
				label="ALERTES"
				title="Régler les alertes des entités"
				onopen={openAlerts}
			>
				<div class="picker font-mono">
					<div class="choices">
						{#each rules as rule (rule.id)}
							<div class="rule">
								<label class="choice">
									<input type="checkbox" bind:checked={rule.checked} />
									<span class="min-w-0"
										><span class="block">{rule.name}</span>{#if rule.danger}<span
												class="id block text-label">critique : {rule.danger}</span
											>{/if}</span
									>
								</label>
								{#if rule.checked && !rule.danger}
									<div class="limits">
										{#if rule.numeric}
											<label
												>au-dessus de <input
													inputmode="decimal"
													bind:value={rule.above}
													aria-label="{rule.name} : au-dessus de"
												/>{rule.unit}</label
											>
											<label
												>en dessous de <input
													inputmode="decimal"
													bind:value={rule.below}
													aria-label="{rule.name} : en dessous de"
												/>{rule.unit}</label
											>
										{/if}
										{#if rule.on}
											<label
												>{rule.on} depuis plus de
												<input
													inputmode="numeric"
													bind:value={rule.open}
													aria-label="{rule.name} : {rule.on} depuis plus de, en minutes"
												/>min</label
											>
										{/if}
										<label
											><input type="checkbox" bind:checked={rule.critical} /> critique, orange sinon</label
										>
									</div>
								{/if}
							</div>
						{:else}
							<p class="m-0 text-label">Aucune entité de la carte ne peut alerter.</p>
						{/each}
					</div>
					{#if alertProblem}<p class="m-0 bad">{alertProblem}</p>{/if}
					<div class="actions">
						<span class="text-label">Cochée sans seuil : pas d'alerte.</span>
						<button type="button" class="cw-card-action" disabled={alertSaving} onclick={saveAlerts}
							>{alertSaving ? '…' : 'VALIDER'}</button
						>
					</div>
				</div>
			</CardMenu>
		{/if}
	{/snippet}
	{#if summary}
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
							title="{line.count} {line.label} : la liste"
							trigger={text}
						>
							<ul class="names m-0 list-none p-0 font-mono">
								{#each line.names as name, i (i)}<li>{name}</li>{/each}
								{#if line.count > line.names.length}
									<li class="text-label">et {line.count - line.names.length} de plus</li>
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
					{#if curve?.line}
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
			Des entités à suivre ? {onentities ? 'ENTITÉS, à côté du titre, ou' : ''}
			<code>options.entities</code> dans le YAML.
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
		width: min(24rem, calc(100vw - 2rem));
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
	.choice {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.2rem;
		padding: 0.15rem 0;
		border-top: 1px solid var(--color-line-soft);
		cursor: pointer;
	}
	.choice input {
		flex: none;
		accent-color: var(--acc);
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
	/* Le menu ALERTES : sous chaque entité cochée, ses seuils. */
	.limits {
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
		.choice {
			min-height: 44px;
		}
	}
	.hint code {
		color: var(--color-bright);
	}
</style>
