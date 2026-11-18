<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { MAX_ENTITIES, entityOf } from '#lib/providers/homeassistant.js';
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
	 *   options?: { entities?: import('#lib/providers/homeassistant.js').EntitySpec[] }
	 * }}
	 */
	let { data, status, tabs, options = {} } = $props();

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

	/** @param {any} entity */
	const toneOf = (entity) =>
		entity.missing || entity.text === 'indisponible'
			? 'warn'
			: entity.active === true
				? 'on'
				: entity.active === false
					? 'off'
					: 'value';
</script>

<Panel tag="MAISON" source={data?.source} {status} hasData={!!data} {tabs}>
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
				<li class="entity" data-tone={tone} data-search>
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
			Des entités à suivre ? <code>options.entities</code> sur la carte, dans le YAML.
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
	.entity[data-tone='warn'] {
		--c: var(--color-warn);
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
	.hint code {
		color: var(--color-bright);
	}
</style>
