<script>
	import { tick } from 'svelte';
	import { barWidth } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Les volumes, chacun avec son nom, sa valeur et sa barre. La carte comble sa hauteur : étirée, ses
	 * volumes grandissent (texte, barre, écarts) jusqu'à `MAX_SCALE`, puis s'espacent ; trop courte, elle se
	 * resserre (texte plus petit, barre en trait) plutôt que de défiler.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	/** La forme serrée, en rem : une ligne de texte et un trait, et l'écart entre deux volumes. */
	const TIGHT_ROW_REM = 1.25;
	const TIGHT_GAP_REM = 0.3;
	const GAP_REM = 0.5;
	/** Au-delà, un volume ne grandit plus : la place qui reste écarte les lignes. */
	const MAX_SCALE = 1.4;

	/** @type {HTMLElement | undefined} */
	let list = $state();
	/** La hauteur dont la liste dispose : sur le plateau, celle que la carte lui laisse. */
	let room = $state(0);
	/** La hauteur des volumes à l'échelle 1, sans les écarts, mesurée dans la forme pleine. */
	let natural = $state(0);
	let rem = $state(16);
	/** Sur le plateau seulement : ailleurs (pile d'un écran étroit), la carte suit son contenu. */
	let boxed = $state(false);
	const count = $derived(data?.volumes?.length ?? 0);
	const gaps = $derived(Math.max(0, count - 1) * GAP_REM * rem);
	const tight = $derived(natural > 0 && room + 1 < natural + gaps);
	const scale = $derived(
		!boxed || tight || !natural
			? 1
			: Math.min(MAX_SCALE, Math.max(1, (room - gaps * MAX_SCALE) / natural))
	);

	$effect(() => {
		rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		boxed = Boolean(list?.closest('.plateau-cell'));
	});
	/** La largeur de la liste : un nom passe à la ligne ou non selon elle. */
	let width = $state(0);
	// Mesurée une fois, dans la forme pleine à l'échelle 1 (`natural` à 0 l'impose), puis gardée : la
	// mesurer à une autre échelle, où un nom peut passer à la ligne, ferait boucler échelle et mesure. Elle
	// se refait quand les volumes changent, ou la largeur de plus qu'une barre de défilement : sans cette
	// marge, la barre qui apparaît pendant la mesure la relancerait sans fin.
	const signature = $derived(
		(data?.volumes ?? []).map((/** @type {any} */ v) => `${v.name}:${v.value}`).join('|')
	);
	let measuredAt = 0;
	$effect(() => {
		void signature;
		natural = 0;
	});
	$effect(() => {
		if (natural && Math.abs(width - measuredAt) > 24) natural = 0;
	});
	$effect(() => {
		if (natural || !list || !count) return;
		const at = width;
		// Après le rendu : la remise à zéro vient de repasser la carte à l'échelle 1, la mesurer avant
		// prendrait l'ancienne taille.
		tick().then(() => {
			if (natural || !list) return;
			measuredAt = at;
			natural = [...list.children].reduce(
				(sum, row) => sum + /** @type {HTMLElement} */ (row).offsetHeight,
				0
			);
		});
	});
</script>

<!-- La source dans le titre : la carte peut lire Proxmox comme Unraid, et un desk en montrer plusieurs. -->
<Panel tag="STORAGE" source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">{data.note}</span>
	{/snippet}

	<!-- `data-stretch` : en mode édition, la place au-delà de la forme serrée compte comme libre. -->
	<div
		class="volumes"
		class:tight
		bind:this={list}
		bind:clientHeight={room}
		bind:clientWidth={width}
		data-stretch
		style="--k:{scale};min-height:{count * TIGHT_ROW_REM +
			Math.max(0, count - 1) * TIGHT_GAP_REM}rem"
	>
		{#each data.volumes as volume (volume.name)}
			<div data-search>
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
	/* Sa hauteur de contenu au départ, toute la place libre ensuite, et jusqu'à sa forme serrée s'il le
	   faut. Plus grande que ses volumes à leur taille maximale, elle les écarte. */
	.volumes {
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
		justify-content: space-evenly;
		gap: calc(0.5rem * var(--k));
	}
	.name {
		min-width: 0;
		font-size: calc(0.95rem * var(--k));
		overflow-wrap: anywhere;
	}
	.value {
		font-size: calc(var(--text-data) * var(--k));
	}
	.bar {
		height: calc(0.55rem * var(--k));
		margin-top: calc(0.25rem * var(--k));
	}
	/* Serrée : le texte rétrécit, la barre devient un trait, les volumes se rapprochent. */
	.tight {
		gap: 0.3rem;
	}
	.tight .line {
		line-height: 1.15;
	}
	.tight .name {
		font-size: 0.8rem;
	}
	.tight .bar {
		height: 0.2rem;
		margin-top: 0.15rem;
	}
</style>
