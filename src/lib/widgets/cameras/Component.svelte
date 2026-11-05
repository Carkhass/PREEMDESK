<script>
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();

	/** Charger l'image un peu avant qu'elle n'arrive à l'écran, pour ne pas la voir vieillie. */
	const NEAR_SCREEN = '200px';
	/** @type {HTMLElement | undefined} */
	let grid = $state();
	let onScreen = $state(true);
	$effect(() => {
		if (!grid) return;
		const observer = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting), {
			rootMargin: NEAR_SCREEN
		});
		observer.observe(grid);
		return () => observer.disconnect();
	});
	/** @type {unknown} */
	let lastShot;
	/** Hors écran, l'image garde son adresse : le navigateur ne la retélécharge pas. */
	const shot = $derived.by(() => {
		if (onScreen) lastShot = data?.updated;
		return lastShot;
	});
</script>

<Panel
	tag="FRIGATE // {data?.cams.length ?? '—'} CAM"
	{status}
	hasData={!!data}
	glitch={data?.event ?? false}
>
	{#snippet aside()}
		<a
			class="live font-mono text-[.7rem]"
			href={data.href}
			target="_blank"
			rel="noopener noreferrer">LIVE →</a
		>
	{/snippet}

	<div bind:this={grid} class="grid min-h-32 flex-1 grid-cols-2 gap-2">
		{#each data.cams as cam (cam.name)}
			<div class="cam cw-halo font-mono" style="--halo:var(--sec)" data-search>
				<span class="absolute top-1.5 left-2 text-micro text-sec">{cam.name}</span>
				<span class="absolute top-1.5 right-2 flex items-center gap-1 text-micro text-sec">
					<span class="cw-dot" style="--dot:var(--sec)"></span>REC
				</span>
				{#if cam.id}
					<img
						class="shot"
						src="/api/cameras/{encodeURIComponent(cam.id)}?t={shot}"
						alt="Dernière image de {cam.name}"
						loading="lazy"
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
		justify-content: center;
		min-width: var(--hit);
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
