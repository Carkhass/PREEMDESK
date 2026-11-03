<script>
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();
</script>

<Panel label="COMPTEURS" {status} hasData={!!data} flush class="!flex-row !flex-wrap !gap-0">
	{#each data.items as item (item.label)}
		<div class="item">
			<div class="cw-label truncate">{item.label}</div>
			<div class="font-mono text-[2rem] leading-[1.1] font-medium" style="color:{item.color}">
				{item.value}
			</div>
			<div class="truncate font-mono text-[.7rem] text-label">{item.sub}</div>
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
	.item:last-child {
		border-right: 0;
	}
</style>
