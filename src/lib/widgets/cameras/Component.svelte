<script>
	import Panel from '#lib/ui/Panel.svelte';
	import CheckMenu from '#lib/ui/CheckMenu.svelte';
	import { cameraHeight } from '#lib/providers/frigate.js';

	/**
	 * `options.cams` : les caméras de la carte. Sans elles, `rest` dit si elle montre celles que les autres
	 * cartes du desk ne nomment pas (`taken`) ; une carte à onglets n'en sait rien et les montre toutes.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { cams?: string[], taken?: string[], rest?: boolean },
	 *   oncams?: (cams: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, options = {}, oncams } = $props();

	/** L'heure d'une détection, dans le fuseau de ce navigateur. @param {number} at */
	const clock = (at) =>
		new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

	const menuId = $props.id();
	/** @type {HTMLElement | undefined} */
	let trigger = $state();
	let busy = $state(false);
	let problem = $state('');

	/** @param {any} cam */
	const idOf = (cam) => String(cam.id ?? cam.name);
	const chosen = $derived(options.cams ?? []);
	const taken = $derived(options.taken ?? []);
	const shown = $derived(
		/** @type {any[]} */ (data?.cams ?? []).filter((cam) =>
			chosen.length
				? chosen.includes(idOf(cam))
				: options.rest !== false && !taken.includes(idOf(cam))
		)
	);
	/** Une détection fraîche sur une de ses caméras : la carte s'anime, pas ses voisines. */
	const glitch = $derived(
		shown.some((cam) => cam.recent) ||
			(data?.event === true && !shown.some((cam) => 'recent' in cam))
	);

	/** @param {string[]} cams */
	async function choose(cams) {
		if (!oncams) return;
		busy = true;
		problem = (await oncams(cams)) ?? '';
		busy = false;
	}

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
	let gridHeight = $state(0);
	/** Une image à la hauteur de la vignette, en pixels réels, plutôt que l'image entière de la caméra. */
	const imageHeight = $derived(
		cameraHeight(
			(gridHeight / Math.max(1, Math.ceil(shown.length / 2))) *
				(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)
		)
	);
	/** @type {unknown} */
	let lastShot;
	/** Hors écran, l'image garde son adresse : le navigateur ne la retélécharge pas. */
	const shot = $derived.by(() => {
		if (onScreen) lastShot = data?.updated;
		return lastShot;
	});
</script>

<Panel tag="FRIGATE // {data ? shown.length : '—'} CAM" {status} hasData={!!data} {glitch}>
	{#snippet aside()}
		{#if oncams && data?.cams?.length > 1}
			<button
				bind:this={trigger}
				type="button"
				class="pick font-mono"
				popovertarget="{menuId}-cams"
				aria-label="Choisir les caméras de cette carte : {shown.length} sur {data.cams.length}"
				>CAMÉRAS<span aria-hidden="true">▾</span></button
			>
			<!-- Une caméra qu'une autre carte du desk nomme reste visible mais grisée : jamais deux fois la
			     même. Tout décocher rend la carte aux caméras que personne ne nomme. -->
			<CheckMenu
				id="{menuId}-cams"
				anchor={trigger}
				title="Caméras de la carte"
				items={data.cams.map((/** @type {any} */ cam) => {
					const elsewhere = taken.includes(idOf(cam));
					return {
						id: idOf(cam),
						name: cam.name,
						note: elsewhere ? 'autre carte' : undefined,
						disabled: elsewhere ? 'Déjà sur une autre carte de ce desk' : undefined
					};
				})}
				{chosen}
				hint={chosen.length
					? 'La carte montre les caméras cochées.'
					: 'Rien de coché : la carte montre celles qu’aucune autre carte ne montre.'}
				{busy}
				error={problem}
				onchange={choose}
			/>
		{/if}
	{/snippet}

	{#if shown.length}
		<div
			bind:this={grid}
			bind:clientHeight={gridHeight}
			class="grid min-h-32 flex-1 grid-cols-2 gap-2"
		>
			{#each shown as cam (cam.name)}
				<div class="cam cw-halo font-mono" style="--halo:var(--sec)" data-search>
					<span class="absolute top-1.5 left-2 text-micro text-sec">{cam.name}</span>
					<span class="absolute top-1.5 right-2 flex items-center gap-1 text-micro text-sec">
						<span class="cw-dot" style="--dot:var(--sec)"></span>REC
					</span>
					<!-- Une fois la vignette mesurée : sinon l'image partirait deux fois, à deux tailles. -->
					{#if cam.id && !cam.hidden && gridHeight}
						<img
							class="shot"
							src="/api/cameras/{encodeURIComponent(cam.id)}?t={shot}&h={imageHeight}"
							alt="Dernière image de {cam.name}"
							loading="lazy"
						/>
					{/if}
					<span class="caption absolute bottom-1.5 left-2 text-micro text-bright"
						>{cam.caption ?? '[snapshot live]'}{cam.seen ? ` · ${clock(cam.seen)}` : ''}</span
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
	{:else}
		<p class="cw-label none">
			{oncams
				? 'Aucune caméra sur cette carte : choisis-les avec CAMÉRAS ▾.'
				: 'Aucune caméra sur cette carte : choisis-les hors du mode édition.'}
		</p>
	{/if}
</Panel>

<style>
	.pick {
		display: inline-flex;
		gap: 0.25rem;
		align-items: baseline;
		padding: 0;
		border: 0;
		background: none;
		color: var(--sec);
		font-size: 0.7rem;
		letter-spacing: 0.12em;
		cursor: pointer;
	}
	.pick:focus-visible {
		outline: 1px solid var(--sec);
		outline-offset: 2px;
	}
	@media (pointer: coarse) {
		.pick {
			min-height: 44px;
		}
	}
	.none {
		margin: 0;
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
