<script>
	import { barWidth } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();
</script>

<!-- La source dans le titre : la carte peut lire Proxmox comme Unraid, et un desk en montrer plusieurs. -->
<Panel
	tag={data?.source ? `STORAGE // ${data.source.toUpperCase()}` : 'STORAGE'}
	{status}
	hasData={!!data}
>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">{data.note}</span>
	{/snippet}

	{#each data.volumes as volume (volume.name)}
		<div data-search>
			<div class="flex items-center justify-between gap-3">
				<span class="text-[.95rem] text-bright">{volume.name}</span>
				<span class="font-mono text-data whitespace-nowrap text-label">{volume.value}</span>
			</div>
			<div class="cw-seg mt-1" class:cw-seg-alert={volume.alert} style="--c:{volume.color}">
				<div style="width:{barWidth(volume.pct)}"></div>
			</div>
		</div>
	{/each}
</Panel>
