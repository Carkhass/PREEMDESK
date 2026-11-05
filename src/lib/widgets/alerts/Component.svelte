<script>
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();

	// Neutre à zéro, orange pour ce qui se dégrade, rouge dès que quelque chose est tombé.
	const tagColor = $derived.by(() => {
		const alerts = data?.alerts ?? [];
		if (!alerts.length) return undefined;
		return alerts.some((/** @type {any} */ alert) => !alert.warn)
			? 'var(--color-red)'
			: 'var(--color-warn)';
	});
</script>

<Panel tag="ALERTES // {data?.alerts.length ?? '—'}" {tagColor} {status} hasData={!!data}>
	{#if data.alerts.length}
		<ul class="m-0 flex list-none flex-col gap-1 p-0">
			{#each data.alerts as alert (alert.id ?? alert.title)}
				<li data-search>
					<svelte:element
						this={alert.href ? 'a' : 'div'}
						class="alert"
						href={alert.href}
						target={alert.href ? '_blank' : undefined}
						rel={alert.href ? 'noopener noreferrer' : undefined}
					>
						<span
							class="font-mono text-[.8rem] {alert.warn ? 'cw-warn-text' : 'cw-alert-text'}"
							aria-hidden="true">!</span
						>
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
