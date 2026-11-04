<script>
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { compact?: boolean }
	 * }}
	 */
	let { data, status, options = {} } = $props();
</script>

<Panel label="COMPTEURS" {status} hasData={!!data} flush class="!flex-row !flex-wrap !gap-0">
	{#each data.items as item (item.label)}
		<div class="item" class:compact={options.compact} data-search>
			<div class="cw-label truncate">{item.label}</div>
			<div class="value font-mono leading-[1.1] font-medium" style="color:{item.color}">
				{item.value}
			</div>
			{#if !options.compact}
				<div class="sub truncate font-mono text-[.7rem] text-label">{item.sub}</div>
			{/if}
		</div>
	{/each}
</Panel>

<style>
	.item {
		flex: 1 1 8rem;
		min-width: 0;
		padding: 0.9rem 1.1rem;
		border-right: 1px solid var(--color-line-soft);
	}
	/* Les chiffres ne sont pas encadrés : le halo passe par le texte. */
	.value {
		font-size: 2rem;
		text-shadow: var(
			--no-glow,
			0 0 calc(0.7rem * var(--glow))
				color-mix(in srgb, currentColor min(100%, 40% * var(--glow)), transparent)
		);
	}
	.compact {
		padding-block: 0.5rem;
	}
	.compact .value {
		font-size: 1.4rem;
	}
	.item:last-child {
		border-right: 0;
	}
	/* Les chiffres suivent la hauteur imposée ; sur une carte basse, le détail cède sa place. */
	@container card (min-height: 1px) {
		.item {
			align-self: center;
			padding-block: 0.3rem;
		}
		.value {
			font-size: clamp(1.1rem, 34cqh, 3.6rem);
		}
	}
	@container card (max-height: 6.5rem) {
		.sub {
			display: none;
		}
	}
</style>
