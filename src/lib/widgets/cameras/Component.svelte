<script>
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();
</script>

<Panel
	tag="FRIGATE // {data?.cams.length ?? '—'} CAM"
	{status}
	hasData={!!data}
	glitch={data?.event ?? false}
>
	{#snippet aside()}
		<a class="live font-mono text-[.7rem]" href={data.href}>LIVE →</a>
	{/snippet}

	<div class="grid min-h-32 flex-1 grid-cols-2 gap-2">
		{#each data.cams as cam (cam.name)}
			<div class="cam cw-halo font-mono" style="--halo:var(--sec)" data-search>
				<span class="absolute top-1.5 left-2 text-micro text-sec">{cam.name}</span>
				<span class="absolute top-1.5 right-2 flex items-center gap-1 text-micro text-[#ff5a5a]">
					<span class="cw-dot" style="--dot:var(--color-red)"></span>REC
				</span>
				{#if cam.id}
					<img
						class="shot"
						src="/api/cameras/{encodeURIComponent(cam.id)}?t={data.updated}"
						alt="Dernière image de {cam.name}"
					/>
				{/if}
				<span class="caption absolute bottom-1.5 left-2 text-micro text-bright"
					>{cam.caption ?? '[snapshot live]'}</span
				>
				<svg viewBox="0 0 40 40" class="corners" aria-hidden="true">
					<path
						d="M2 12V2h10M28 2h10v10M38 28v10H28M12 38H2V28"
						fill="none"
						stroke="var(--sec)"
						stroke-width="1.5"
					/>
				</svg>
			</div>
		{/each}
	</div>
</Panel>

<style>
	.live {
		display: inline-flex;
		align-items: center;
		min-height: var(--hit);
		margin-block: calc((var(--hit) - 1.2rem) / -2);
	}
	.shot {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	/* Fond plein : le texte reste lisible quelle que soit l'image. */
	.cam > span {
		z-index: 1;
		padding: 0 0.25rem;
		background: rgb(0 0 0 / 0.72);
	}
	.cam {
		position: relative;
		overflow: hidden;
		border: 1px solid color-mix(in srgb, var(--sec) 35%, transparent);
		background:
			repeating-linear-gradient(
				0deg,
				color-mix(in srgb, var(--sec) 6%, transparent) 0 2px,
				transparent 2px 4px
			),
			#000;
	}
	.corners {
		position: absolute;
		inset: 0;
		width: 2.2rem;
		height: 2.2rem;
		margin: auto;
		opacity: 0.5;
	}
</style>
