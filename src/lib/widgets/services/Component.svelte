<script>
	import { polylinePoints } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';
	import { filterServices } from './filter.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { xl?: boolean },
	 *   tabs?: import('svelte').Snippet,
	 *   filter?: { section: string, query: string }
	 * }}
	 */
	let { data, status, options = {}, tabs, filter = { section: 'system', query: '' } } = $props();

	/** Couleur de groupe, couleur d'état. */
	const GROUPS = [
		{ id: 'medias', label: 'médias', color: 'var(--acc)' },
		{ id: 'maison', label: 'maison', color: 'var(--sec)' },
		{ id: 'infra', label: 'infra', color: 'var(--color-violet)' },
		{ id: 'outils', label: 'outils', color: 'var(--color-green)' }
	];
	const STATES = {
		up: 'var(--color-green)',
		warn: 'var(--color-yellow)',
		off: 'var(--color-label)'
	};

	/** @param {string} group */
	const groupColor = (group) => GROUPS.find((g) => g.id === group)?.color ?? 'var(--acc)';

	const visible = $derived(data ? filterServices(data.services, filter) : []);
	const counts = $derived(
		data
			? {
					up: data.services.filter((/** @type {any} */ s) => s.state === 'up').length,
					warn: data.services.filter((/** @type {any} */ s) => s.state === 'warn').length,
					off: data.services.filter((/** @type {any} */ s) => s.state === 'off').length
				}
			: null
	);
</script>

<Panel tag="SERVICES // {data?.services.length ?? '—'}" {status} hasData={!!data} {tabs}>
	{#snippet aside()}
		<span class="font-mono text-[.72rem] text-label">
			<span class="text-green">{counts?.up} up</span> ·
			<span class="text-yellow">{counts?.warn} warn</span> ·
			{counts?.off} off
		</span>
	{/snippet}

	{#if visible.length}
		<ul class="grid-list m-0 list-none p-0" class:xl={options.xl}>
			{#each visible as service (service.name)}
				<li class="min-w-0">
					<a class="chip" href={service.href} style="--g:{groupColor(service.group)}">
						<span class="mono-tile">{service.mono}</span>
						<span class="min-w-0 flex-1">
							<span class="block truncate leading-tight font-semibold text-bright"
								>{service.name}</span
							>
							<span class="block truncate font-mono text-micro text-label">{service.meta}</span>
							{#if options.xl}
								<svg
									class="spark"
									viewBox="0 0 100 100"
									preserveAspectRatio="none"
									aria-hidden="true"
								>
									<polyline
										fill="none"
										stroke={groupColor(service.group)}
										stroke-width="1.2"
										vector-effect="non-scaling-stroke"
										points={polylinePoints(service.spark, 100)}
									/>
								</svg>
							{/if}
						</span>
						<span
							class="cw-dot"
							style="--dot:{STATES[/** @type {'up' | 'warn' | 'off'} */ (service.state)]}"
							title={service.state}
						></span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 py-2 font-mono text-data text-label">
			Aucun service ne correspond. Videz la recherche ou changez de rubrique.
		</p>
	{/if}

	<div class="mt-auto flex items-center justify-between gap-3 font-mono text-micro text-label">
		<span class="flex flex-wrap gap-x-3">
			{#each GROUPS as group (group.id)}
				<span class="inline-flex items-center gap-1.5">
					<span class="cw-square" style="--c:{group.color}"></span>{group.label}
				</span>
			{/each}
		</span>
		<span class="whitespace-nowrap">clic = ouvrir</span>
	</div>
</Panel>

<style>
	/* Tous les services restent visibles : la grille ne défile jamais. */
	.grid-list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11.2rem, 1fr));
		gap: 0.5rem;
		align-content: start;
		--chip-h: max(2.9rem, 44px);
	}
	.grid-list.xl {
		grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
		--chip-h: 4.6rem;
	}
	.chip {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		min-height: var(--chip-h);
		padding: 0.3rem 0.6rem;
		background: rgb(0 0 0 / 0.55);
		border: 1px solid var(--color-line);
		color: var(--color-ink);
	}
	.chip:hover {
		border-color: var(--acc);
		color: #fff;
	}
	.chip::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 2px;
		background: var(--g);
	}
	.mono-tile {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.9rem;
		height: 1.9rem;
		border: 1px solid var(--g);
		color: var(--g);
		font-family: var(--font-mono);
		font-size: 0.7rem;
		font-weight: 700;
	}
	.spark {
		display: block;
		width: 100%;
		height: 1.4rem;
		margin-top: 0.25rem;
	}
</style>
