<script>
	import { barWidth } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();

	// Au-delà, la carte déborderait : le reste est résumé par « +N ».
	const MAX_ROWS = 3;

	const streams = $derived(data?.streams ?? []);
	const shown = $derived(streams.slice(0, MAX_ROWS));
	const hidden = $derived(streams.length - shown.length);
	const single = $derived(streams.length === 1 ? streams[0] : null);

	/** Sans image, le texte prend toute la largeur. @param {Event} event */
	function hide(event) {
		/** @type {HTMLElement} */ (event.currentTarget).style.display = 'none';
	}
</script>

<Panel tag="PLEX // {streams.length ? `${streams.length} FLUX` : 'NOW'}" {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">{data.source}</span>
	{/snippet}

	{#if single}
		<div class="flex fit min-h-32 items-center gap-4" data-search>
			{#if single.poster}
				<img
					class="cover cw-halo"
					src="/api/plex/poster/{encodeURIComponent(single.id)}"
					alt=""
					onerror={hide}
				/>
			{/if}
			<div class="flex min-w-0 flex-1 flex-col gap-2">
				<p class="m-0 truncate text-xl font-bold tracking-[.06em] text-bright">{single.title}</p>
				<p class="m-0 truncate font-mono text-[.72rem] text-label">
					{single.user} · {single.player} · {single.decision} · {single.state}
				</p>
				<div class="cw-seg" style="--c:var(--acc)" role="img" aria-label="{single.progress} % lus">
					<div style="width:{barWidth(single.progress)}"></div>
				</div>
			</div>
		</div>
	{:else if streams.length}
		<ul class="m-0 flex fit min-h-32 list-none flex-col justify-center gap-1.5 p-0">
			{#each shown as stream (stream.id)}
				<li class="flex items-center gap-2" data-search>
					{#if stream.poster}
						<img
							class="thumb"
							src="/api/plex/poster/{encodeURIComponent(stream.id)}"
							alt=""
							onerror={hide}
						/>
					{/if}
					<div class="min-w-0 flex-1">
						<div class="flex items-baseline justify-between gap-3">
							<span class="min-w-0 truncate leading-tight font-semibold text-bright"
								>{stream.title}</span
							>
							<span class="font-mono text-micro whitespace-nowrap text-label"
								>{stream.user} · {stream.decision}</span
							>
						</div>
						<div
							class="cw-seg mt-0.5"
							style="--c:var(--acc)"
							role="img"
							aria-label="{stream.progress} % lus"
						>
							<div style="width:{barWidth(stream.progress)}"></div>
						</div>
					</div>
				</li>
			{/each}
			{#if hidden}
				<li class="font-mono text-micro text-acc">+{hidden} autre{hidden > 1 ? 's' : ''}</li>
			{/if}
		</ul>
	{:else}
		<div class="flex fit min-h-32 items-center gap-4" data-search>
			<div class="poster cw-halo font-mono text-micro text-acc">NO<br />SIGNAL</div>
			<div class="flex min-w-0 flex-col gap-1">
				<p class="m-0 text-xl font-bold tracking-[.06em] text-bright">AUCUN STREAM</p>
				<p class="m-0 font-mono text-[.72rem] text-label">{data.idle}</p>
				{#if data.upcoming}
					<p class="cw-label m-0 mt-2">à venir · {data.upcoming.source}</p>
					<p class="m-0 text-bright">
						{data.upcoming.title}
						<span class="font-mono text-[.68rem] text-acc">· {data.upcoming.when}</span>
					</p>
				{/if}
			</div>
		</div>
	{/if}
</Panel>

<style>
	.cover {
		flex: none;
		width: 5.2rem;
		height: 7.6rem;
		object-fit: cover;
	}
	.thumb {
		flex: none;
		width: 1.4rem;
		height: 2.1rem;
		object-fit: cover;
	}
	.poster {
		flex: none;
		display: grid;
		place-items: center;
		width: 5.2rem;
		height: 7.6rem;
		border: 1px dashed color-mix(in srgb, var(--acc) 60%, transparent);
		text-align: center;
	}
	/* L'affiche suit la hauteur imposée à la carte. */
	@container card (min-height: 1px) {
		.fit {
			flex: 1;
			min-height: 0;
		}
		.cover,
		.poster {
			width: auto;
			height: clamp(3.5rem, calc(100cqh - 4.6rem), 26rem);
			aspect-ratio: 2 / 3;
		}
	}
</style>
