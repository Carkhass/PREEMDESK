<script>
	import { glitchCard } from '#lib/fx/glitch.js';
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
	 *   searching?: boolean
	 * }}
	 */
	let { data, status, options = {}, tabs, searching = false } = $props();

	/** Couleur de groupe, couleur d'état. */
	const GROUPS = [
		{ id: 'medias', label: 'médias', color: 'var(--acc)' },
		{ id: 'maison', label: 'maison', color: 'var(--sec)' },
		{ id: 'infra', label: 'infra', color: 'var(--d3)' },
		{ id: 'outils', label: 'outils', color: 'var(--d4)' }
	];
	const STATES = {
		up: 'var(--color-green)',
		warn: 'var(--color-warn)',
		off: 'var(--color-red)',
		unknown: 'var(--color-line)'
	};

	/** @param {string} group */
	const groupColor = (group) => GROUPS.find((g) => g.id === group)?.color ?? 'var(--acc)';

	/** Groupe affiché, tous par défaut. @type {string | null} */
	let group = $state(null);

	/**
	 * @param {MouseEvent} event
	 * @param {string | null} next
	 */
	function chooseGroup(event, next) {
		if (next !== group) glitchCard(/** @type {Element} */ (event.currentTarget));
		group = next;
	}

	// Seuls les groupes réellement utilisés servent de filtre. Une recherche voit tous les services.
	const groups = $derived(
		GROUPS.filter(({ id }) => data?.services.some((/** @type {any} */ s) => s.group === id))
	);
	const visible = $derived(
		data
			? sortServices(
					filterServices(data.services, { group: searching ? null : group }),
					options.sort
				)
			: []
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
			<span class:cw-warn-text={counts?.warn}>{counts?.warn} warn</span> ·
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
						class:warn={service.state === 'warn'}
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

	<div class="cw-chain groups mt-auto" role="group" aria-label="Filtrer les services par groupe">
		<button
			type="button"
			class="cw-chain-item"
			aria-pressed={group === null}
			onclick={(event) => chooseGroup(event, null)}>TOUS</button
		>
		{#each groups as item (item.id)}
			<button
				type="button"
				class="cw-chain-item group"
				style="--chain-on:{item.color}"
				aria-pressed={group === item.id}
				onclick={(event) => chooseGroup(event, group === item.id ? null : item.id)}
			>
				<span class="cw-square" style="--c:{group === item.id ? '#000' : item.color}"
				></span>{item.label}
			</button>
		{/each}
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
	/* Le code couleur sert aussi de filtre : une seule rangée pour les deux rôles. */
	.groups {
		align-self: flex-start;
	}
	.group {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		text-transform: uppercase;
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
		box-shadow: var(
			--no-glow,
			0 0 calc(0.5rem * var(--glow))
				color-mix(in srgb, var(--g) min(100%, 16% * var(--glow)), transparent)
		);
		color: var(--color-ink);
	}
	/* Hors ligne en rouge, à surveiller en orange : l'état remplace le trait de groupe, pas la tuile. */
	.chip.alert {
		--state: var(--color-red);
		border-color: var(--state);
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--state) 16%, transparent),
			rgb(0 0 0 / 0.55) 60%
		);
		box-shadow: var(
			--no-glow,
			inset 0 0 calc(0.9rem * var(--glow))
				color-mix(in srgb, var(--state) min(100%, 12% * var(--glow)), transparent),
			0 0 calc(0.6rem * var(--glow))
				color-mix(in srgb, var(--state) min(100%, 28% * var(--glow)), transparent)
		);
	}
	.chip.warn {
		--state: var(--color-warn);
	}
	.chip.alert::before {
		background: var(--state);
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
