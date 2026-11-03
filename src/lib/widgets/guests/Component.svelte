<script>
	import { barWidth, percent } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();
</script>

<Panel tag="GUESTS // {data?.guests.length ?? '—'}" {status} hasData={!!data} class="!gap-0">
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-green">{data.guests.length} running</span>
	{/snippet}

	<ul class="m-0 mt-1 min-h-0 list-none overflow-y-auto p-0">
		{#each data.guests as guest (guest.id)}
			<li data-search>
				<a href={data.href} class="row">
					<span class="font-mono text-[.72rem] text-acc">{guest.id}</span>
					<span class="min-w-0">
						<span class="block truncate leading-tight font-semibold text-bright">{guest.name}</span>
						<span class="cw-label !text-micro !tracking-[.12em]"
							>{guest.kind} · {guest.cores}c · {guest.mem}</span
						>
					</span>
					<span class="cw-seg" style="--c:var(--sec)" title="Mémoire {guest.memPct} %">
						<span style="width:{barWidth(guest.memPct)}"></span>
					</span>
					<span class="text-right font-mono text-data text-bright">{percent(guest.cpu)}</span>
				</a>
			</li>
		{/each}
	</ul>
</Panel>

<style>
	.row {
		display: grid;
		grid-template-columns: 2.2rem minmax(0, 1fr) 5.5rem 2.6rem;
		align-items: center;
		gap: 0.6rem;
		min-height: var(--hit);
		border-bottom: 1px solid var(--color-line-soft);
		color: var(--color-ink);
	}
	li:last-child .row {
		border-bottom: 0;
	}
	.row:hover {
		background: rgb(255 255 255 / 0.04);
	}
</style>
