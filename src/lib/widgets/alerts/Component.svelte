<script>
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();
</script>

<Panel
	tag="ALERTES // {data?.alerts.length ?? '—'}"
	tagColor="var(--color-red)"
	{status}
	hasData={!!data}
>
	{#if data.alerts.length}
		<ul class="m-0 flex list-none flex-col gap-1 p-0">
			{#each data.alerts as alert (alert.id ?? alert.title)}
				<li data-search>
					<svelte:element this={alert.href ? 'a' : 'div'} class="alert" href={alert.href}>
						<span class="cw-alert-text font-mono text-[.8rem]" aria-hidden="true">!</span>
						<span class="min-w-0">
							<span class="block leading-tight text-bright">
								{#if alert.severity === 'critique'}<span class="cw-alert-text font-mono text-micro"
										>CRITIQUE</span
									>{/if}
								{alert.title}
							</span>
							<span class="block truncate font-mono text-micro text-label">{alert.meta}</span>
						</span>
					</svelte:element>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 font-mono text-data text-green">Rien à signaler.</p>
	{/if}
</Panel>

<style>
	.alert {
		display: flex;
		align-items: flex-start;
		gap: 0.7rem;
		min-height: var(--hit);
		padding: 0.2rem 0;
		color: var(--color-ink);
	}
	.alert:hover span {
		color: #fff;
	}
</style>
