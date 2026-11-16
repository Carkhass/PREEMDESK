<script>
	import { fitDay } from '#lib/fx/fit-day.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet
	 * }}
	 */
	let { data, status, tabs } = $props();

	const KINDS = [
		{ id: 'movie', label: 'films', color: 'var(--acc)' },
		{ id: 'series', label: 'séries', color: 'var(--sec)' },
		{ id: 'anime', label: 'animés', color: 'var(--d3)' },
		{ id: 'album', label: 'albums', color: 'var(--color-bright)' }
	];
	/** @param {string} kind */
	const colorOf = (kind) => KINDS.find((k) => k.id === kind)?.color ?? 'var(--acc)';
</script>

<Panel tag="SORTIES // 14 J" {status} hasData={!!data} {tabs}>
	{#snippet aside()}
		<span class="flex gap-3 font-mono text-micro text-label">
			{#each KINDS as kind (kind.id)}
				<span class="inline-flex items-center gap-1.5">
					<span class="cw-square" style="--c:{kind.color}"></span>{kind.label}
				</span>
			{/each}
		</span>
	{/snippet}

	<ol class="days m-0 list-none p-0">
		{#each data.days as day (day.key)}
			<li class="day" class:today={day.today}>
				<div class="flex items-baseline justify-between gap-1 font-mono text-micro text-label">
					<span>{day.weekday}</span>
					<span class:text-acc={day.today} class="font-bold">{day.day}</span>
				</div>
				<div class="entries" use:fitDay={day}>
					<ul class="track m-0 list-none p-0">
						{#each day.items as item, i (i)}
							<li
								class="entry"
								class:ready={item.ready}
								style="--k:{colorOf(item.kind)}"
								data-search
							>
								<span class="cw-clip"><span>{item.title}</span></span>
							</li>
						{/each}
					</ul>
				</div>
			</li>
		{/each}
	</ol>
</Panel>

<style>
	/* Deux semaines glissantes : assez de place pour lire les titres, quelle que soit la carte. */
	.days {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		grid-auto-rows: minmax(0, 1fr);
		gap: 0.3rem;
	}
	.day {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-height: 3.2rem;
		padding: 0.2rem 0.35rem;
		overflow: hidden;
		border: 1px solid var(--color-line-soft);
		background: rgb(0 0 0 / 0.45);
	}
	.today {
		border-color: var(--acc);
		box-shadow: var(
			--no-glow,
			0 0 calc(0.5rem * var(--glow))
				color-mix(in srgb, var(--acc) min(100%, 25% * var(--glow)), transparent)
		);
	}
	/* La liste sort du flux : une case pleine ne doit pas agrandir la carte. */
	.entries {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	.track {
		position: absolute;
		inset: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
	.track:global(.roll) {
		animation: cw-roll var(--roll-time, 6s) ease-in-out infinite alternate;
	}
	.entry {
		padding-left: 0.3rem;
		border-left: 2px solid var(--k);
		color: var(--color-bright);
		font-size: 0.72rem;
		line-height: 1.25;
	}
	/* Tant qu'il y a de la place, le titre va à la ligne au lieu d'être coupé. */
	.entries:not(:global(.full)) .cw-clip {
		overflow: visible;
		white-space: normal;
		mask-image: none;
	}
	.entries:not(:global(.full)) .cw-clip > :global(span) {
		display: inline;
		padding-right: 0;
	}
	/* Déjà récupéré : plus discret que ce qui reste à venir. */
	.entry.ready {
		color: var(--color-label);
	}
	/* Sur téléphone, sept colonnes seraient illisibles. */
	@media (max-width: 1180px) {
		.days {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.day {
			min-height: 6rem;
		}
	}
</style>
