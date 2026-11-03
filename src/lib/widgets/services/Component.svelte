<script>
	import { marquee } from '#lib/fx/marquee.js';
	import { fitRange, polylinePoints } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';
	import { filterServices, sortServices } from './filter.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { xl?: boolean, sort?: string },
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
		warn: 'var(--color-red)',
		off: 'var(--color-red)',
		unknown: 'var(--color-line)'
	};

	/** @param {string} group */
	const groupColor = (group) => GROUPS.find((g) => g.id === group)?.color ?? 'var(--acc)';

	const visible = $derived(
		data ? sortServices(filterServices(data.services, filter), options.sort) : []
	);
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
			<span class:cw-alert-text={counts?.warn}>{counts?.warn} warn</span> ·
			<span class:cw-alert-text={counts?.off}>{counts?.off} off</span>
		</span>
	{/snippet}

	{#if visible.length}
		<ul class="grid-list m-0 list-none p-0" class:xl={options.xl}>
			{#each visible as service (service.name)}
				<li class="min-w-0" data-search>
					<a
						class="chip"
						class:alert={service.state === 'off' || service.state === 'warn'}
						href={service.href}
						style="--g:{groupColor(service.group)}"
						use:marquee={`${service.name} · ${service.meta}`}
					>
						<span class="mono-tile">{service.mono}</span>
						<span class="min-w-0 flex-1">
							<span class="cw-clip leading-tight font-semibold text-bright"
								><span>{service.name}</span></span
							>
							<span class="cw-clip font-mono text-micro text-label"
								><span>{service.meta}</span></span
							>
							{#if service.state === 'off' || service.state === 'warn'}
								<span class="sr-only">{service.state === 'off' ? 'hors ligne' : 'en alerte'}</span>
							{/if}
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
										points={polylinePoints(fitRange(service.spark), 100)}
									/>
								</svg>
							{/if}
						</span>
						<span
							class="cw-dot"
							style="--dot:{STATES[
								/** @type {'up' | 'warn' | 'off' | 'unknown'} */ (service.state)
							]}"
							title={service.state}
						></span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 py-2 font-mono text-data text-label">Aucun service dans cette rubrique.</p>
	{/if}

	<div
		class="mt-auto flex items-center justify-between gap-3 font-mono text-micro text-label"
		data-search
	>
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
		grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
		gap: 0.4rem;
		--chip-h: 3.6rem;
	}
	.chip {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		min-height: var(--chip-h);
		padding: 0.3rem 0.6rem;
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--g) 10%, transparent),
			rgb(0 0 0 / 0.55) 60%
		);
		border: 1px solid color-mix(in srgb, var(--g) 30%, var(--color-line));
		box-shadow: 0 0 0.5rem color-mix(in srgb, var(--g) 16%, transparent);
		color: var(--color-ink);
	}
	/* Hors ligne ou en alerte : le rouge remplace le trait de groupe, la tuile garde sa couleur. */
	.chip.alert {
		border-color: var(--color-red);
		background: linear-gradient(90deg, rgb(255 26 26 / 0.16), rgb(0 0 0 / 0.55) 60%);
		box-shadow:
			inset 0 0 0.9rem rgb(255 26 26 / 0.12),
			0 0 0.6rem rgb(255 26 26 / 0.28);
	}
	.chip.alert::before {
		background: var(--color-red);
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
		height: 0.7rem;
		margin-top: 0.1rem;
	}
</style>
