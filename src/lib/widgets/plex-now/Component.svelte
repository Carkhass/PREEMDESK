<script>
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();
</script>

<Panel tag="PLEX // NOW" {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">{data.source}</span>
	{/snippet}

	<div class="flex min-h-32 items-center gap-4">
		<div class="poster cw-halo font-mono text-micro text-acc">NO<br />SIGNAL</div>
		<div class="flex min-w-0 flex-col gap-1">
			<p class="m-0 text-xl font-bold tracking-[.06em] text-bright">AUCUN STREAM</p>
			<p class="m-0 font-mono text-[.72rem] text-label">{data.idle}</p>
			<p class="cw-label m-0 mt-2">à l'affiche · {data.upcoming.source}</p>
			<p class="m-0 text-bright">
				{data.upcoming.title}
				<span class="font-mono text-[.68rem] text-acc">· {data.upcoming.when}</span>
			</p>
		</div>
	</div>
</Panel>

<style>
	.poster {
		flex: none;
		display: grid;
		place-items: center;
		width: 5.2rem;
		height: 7.6rem;
		border: 1px dashed color-mix(in srgb, var(--acc) 60%, transparent);
		text-align: center;
	}
</style>
