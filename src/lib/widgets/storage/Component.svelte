<script>
	import { barWidth } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Les volumes, chacun avec son nom, sa valeur et sa barre. La carte comble sa hauteur : la taille du
	 * texte et des barres suit la place de chaque volume (`cqh`), d'une forme serrée jusqu'à ×1,4, puis les
	 * lignes s'espacent. Tout en CSS : la mesure du mode édition, qui essaie des hauteurs, la voit aussitôt.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	const count = $derived(Math.max(1, data?.volumes?.length ?? 0));
</script>

<!-- La source dans le titre : la carte peut lire Proxmox comme Unraid, et un desk en montrer plusieurs. -->
<Panel tag="STORAGE" source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">{data.note}</span>
	{/snippet}

	<div class="volumes" style="--n:{count}">
		{#each data.volumes as volume (volume.name)}
			<div class="volume" data-search>
				<div class="line flex items-center justify-between gap-3">
					<span class="name text-bright">{volume.name}</span>
					<span class="value font-mono whitespace-nowrap text-label">{volume.value}</span>
				</div>
				<div class="cw-seg bar" class:cw-seg-alert={volume.alert} style="--c:{volume.color}">
					<div style="width:{barWidth(volume.pct)}"></div>
				</div>
			</div>
		{/each}
	</div>
</Panel>

<style>
	/* Sur le plateau, la liste prend la hauteur que la carte lui laisse, et chaque volume en reçoit une
	   part : `--f`, la taille de son nom, en découle, entre 0,75 et 1,33 rem, sans dépasser ce que la largeur
	   permet. Au-delà, les lignes
	   s'écartent. Son minimum, la forme serrée, est celui de la carte. */
	.volumes {
		/* Bornée aussi par la largeur : une carte étroite et haute ne fait pas passer ses noms à la ligne. */
		--f: clamp(0.75rem, min(100cqh / var(--n) / 2.5, 5.5cqw), 1.33rem);
		flex: 1 1 auto;
		min-height: calc(var(--n) * 2.5 * 0.75rem);
		display: flex;
		flex-direction: column;
		justify-content: space-evenly;
		container-type: size;
	}
	.line {
		line-height: 1.25;
	}
	.name {
		min-width: 0;
		font-size: var(--f);
		overflow-wrap: anywhere;
	}
	.value {
		font-size: calc(var(--f) * 0.8);
	}
	.bar {
		height: calc(var(--f) * 0.55);
		margin-top: calc(var(--f) * 0.25);
	}
	/* Empilée (écran étroit), la carte suit son contenu : la taille d'avant, sans conteneur. */
	@media (max-width: 1180px) {
		.volumes {
			--f: 0.95rem;
			min-height: 0;
			gap: 0.5rem;
			container-type: normal;
		}
	}
</style>
