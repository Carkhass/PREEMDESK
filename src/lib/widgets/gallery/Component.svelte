<script module>
	/** Les dernières images réduites, gardées pour qu'une carte remontée les montre aussitôt. @type {Map<string, ImageBitmap>} */
	const kept = new Map();
	const KEPT_MAX = 6;

	/**
	 * Une image réduite à la taille de sa carte, hors du fil d'affichage : entière, une photo 5K occupe
	 * 60 Mo de mémoire graphique et fige la page le temps d'y être envoyée.
	 * @param {string} src
	 * @param {number} width
	 */
	async function reduce(src, width) {
		const response = await fetch(src);
		if (!response.ok) throw new Error(String(response.status));
		const picture = await createImageBitmap(await response.blob(), {
			resizeWidth: width,
			resizeQuality: 'high'
		});
		kept.set(`${width} ${src}`, picture);
		if (kept.size > KEPT_MAX) kept.delete(/** @type {string} */ (kept.keys().next().value));
		return picture;
	}
</script>

<script>
	import { getContext, untrack } from 'svelte';
	import { locale, t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_SOURCE } from '#lib/ui/panel-context.js';
	import { fitText } from '#lib/fx/fit-text.js';
	import { glitchSection } from '#lib/fx/glitch.js';
	import { createRotation } from '#lib/fx/rotation.svelte.js';
	import { originName } from './origins.js';

	/** @typedef {{ id: string, src?: string, title: string, meta: string, date?: string, text?: string, href?: string | null }} Shown */

	/**
	 * Une image plein cadre ; à côté de son texte, si elle en a un et que la carte a la place.
	 * @type {{
	 *   data: { source: string, from: string, images: Shown[], hidden?: boolean } | null,
	 *   status: 'ok' | 'warn' | 'down' | 'loading'
	 * }}
	 */
	let { data, status } = $props();

	const ROTATE_MS = 60_000;

	/** Les images qui n'ont pas pu être chargées, sautées jusqu'au prochain relevé. @type {string[]} */
	let broken = $state([]);
	const images = $derived((data?.images ?? []).filter((image) => !broken.includes(image.id)));
	const rotation = createRotation(
		() => images.length,
		ROTATE_MS,
		() => stage
	);
	const wanted = $derived(images[rotation.at]);
	/** @param {Shown} image */
	const srcOf = (image) =>
		image.src ?? `/api/gallery/${encodeURIComponent(data?.source ?? '')}/${image.id}`;

	/** L'image à l'écran : la suivante ne la remplace qu'une fois chargée. @type {Shown | undefined} */
	let shown = $state();
	/** @type {ImageBitmap | undefined} */
	let picture = $state.raw();
	/** @type {HTMLElement | undefined} */
	let stage = $state();
	/** Taille de l'image à l'écran, en px : toute la carte, plus grande que son contenu. */
	let extent = $state({ width: 0, height: 0 });
	/** Largeur de l'image à préparer : de quoi couvrir la carte (16:9 au moins), par paliers pour ne pas la refaire à chaque pixel. */
	const pictureWidth = $derived(
		Math.min(
			2560,
			Math.ceil((Math.max(extent.width, extent.height * 1.8) * devicePixelRatio) / 320) * 320
		)
	);
	const wantedSrc = $derived(wanted ? srcOf(wanted) : '');
	$effect(() => {
		const src = wantedSrc;
		const next = untrack(() => wanted);
		if (!next) {
			shown = undefined;
			return;
		}
		if (!pictureWidth) return;
		let left = false;
		/** @param {ImageBitmap} ready */
		const show = (ready) => {
			if (left) return;
			const changed = shown && shown.id !== next.id;
			picture = ready;
			shown = next;
			if (changed && stage) glitchSection(stage);
		};
		const ready = kept.get(`${pictureWidth} ${src}`);
		if (ready) untrack(() => show(ready));
		else
			reduce(src, pictureWidth).then(show, () => {
				if (!left) broken = [...broken, next.id];
			});
		return () => {
			left = true;
		};
	});
	const listed = $derived((data?.images ?? []).map((image) => image.id).join());
	$effect(() => {
		void listed;
		broken = [];
	});

	/** @param {HTMLCanvasElement} canvas */
	function draw(canvas) {
		if (!picture) return;
		canvas.width = picture.width;
		canvas.height = picture.height;
		canvas.getContext('2d')?.drawImage(picture, 0, 0);
	}

	/** @param {string} day */
	const dayLabel = (day) =>
		new Date(`${day}T12:00:00`).toLocaleDateString(locale(), {
			day: 'numeric',
			month: 'short',
			year: 'numeric'
		});
	/** Une source sans nom à elle porte celui de son origine : « GALERIE//WALLHAVEN ». */
	const sourceName = $derived(data?.source === 'gallery' ? originName(data.from) : data?.source);

	/** Largeur de la carte, en rem : étroite, l'en-tête se raccourcit pour garder ses commandes à la suite du titre. */
	let width = $state(0);
	const rems = $derived(
		width ? width / (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) : 99
	);

	/** Le choix de la galerie et le rythme, posés par la page quand la carte peut s'écrire. */
	const card =
		/** @type {{ name?: string | null, picker: import('#lib/ui/panel-context.js').SourcePicker | null, rhythm?: import('#lib/ui/panel-context.js').CardRhythm | null } | undefined} */ (
			getContext(CARD_SOURCE)
		);
	const picker = $derived(card?.picker ?? null);
</script>

{#snippet actions()}
	{#if images.length > 1}
		{#if rems >= 25}<button
				type="button"
				class="cw-card-action arrow"
				aria-label={t('Image précédente')}
				onclick={() => rotation.go(rotation.at - 1)}>◂</button
			>{/if}
		<button
			type="button"
			class="cw-card-action arrow"
			aria-label={t('Image suivante')}
			onclick={() => rotation.go(rotation.at + 1)}>▸</button
		>
	{/if}
	{#if picker || card?.rhythm?.set}
		<CardGear title={t('Galerie')}>
			{#if picker}
				<label class="field wide row pace">
					<span>{t('Source')}</span>
					<select
						class="font-mono"
						value={card?.name}
						disabled={picker.busy}
						onchange={(event) => picker.choose([event.currentTarget.value])}
					>
						{#each picker.choices as choice (choice.name)}
							<option value={choice.name} disabled={choice.taken}
								>{choice.label ?? choice.name}{choice.taken
									? ` · ${t('déjà sur ce desk')}`
									: ''}</option
							>
						{/each}
					</select>
				</label>
			{/if}
		</CardGear>
	{/if}
{/snippet}

<Panel
	tag={t('GALERIE')}
	source={rems < 20 ? undefined : sourceName}
	{status}
	hasData={!!data}
	tagAction={actions}
	class="gallery-card"
>
	<!-- svelte-ignore a11y_no_static_element_interactions (survoler ou lire la carte la retient, rien de plus) -->
	<div
		class="room"
		bind:clientWidth={width}
		class:tall={!!shown?.text}
		onpointerenter={() => rotation.hold(true)}
		onpointerleave={() => rotation.hold(false)}
		onfocusin={() => rotation.hold(true)}
		onfocusout={() => rotation.hold(false)}
	>
		<i class="extent" bind:clientWidth={extent.width} bind:clientHeight={extent.height}></i>
		{#if shown}
			<div class="stage" bind:this={stage}>
				<div class="scene" class:told={!!shown.text}>
					<div class="picture">
						<canvas role="img" aria-label={shown.title} {@attach draw}></canvas>
						<svg class="aim" viewBox="0 0 200 200" aria-hidden="true">
							<circle cx="100" cy="100" r="78" />
							<circle class="dots" cx="100" cy="100" r="94" />
							<path d="M100 2v36M100 162v36M2 100h36M162 100h36" />
						</svg>
					</div>
					<i class="corners" aria-hidden="true"></i>
					{#if shown.text}
						<div class="tale">
							{#if shown.date}<span class="cw-label">{dayLabel(shown.date)}</span>{/if}
							<div
								class="telling"
								lang={data?.from === 'nasa' ? 'en' : undefined}
								{@attach fitText(shown.id, 1.25)}
							>
								<h3>{shown.title}</h3>
								<p>{shown.text}</p>
							</div>
							<div class="foot">
								{#if shown.href}<a
										class="cw-card-action"
										href={shown.href}
										target="_blank"
										rel="noopener noreferrer">{t('LIRE')} ↗</a
									>{/if}
								{#if shown.meta}<span class="cw-label">{shown.meta}</span>{/if}
							</div>
						</div>
					{/if}
					<div class="plate">
						{#if shown.title}<span class="name">{shown.title}</span>{/if}
						<span class="cw-label meta"
							>{shown.meta || (shown.date ? dayLabel(shown.date) : '')}</span
						>
						{#if shown.href}<a
								class="cw-label origin"
								href={shown.href}
								target="_blank"
								rel="noopener noreferrer">{originName(data?.from ?? '')} ↗</a
							>{/if}
						<span class="steps" aria-hidden="true">
							{#each images as image (image.id)}<i class:on={image.id === shown.id}></i>{/each}
						</span>
					</div>
				</div>
			</div>
		{:else if data?.hidden}
			<p class="cw-label m-0">{t('Images masquées hors du réseau local.')}</p>
		{:else if images.length}
			<p class="cw-label m-0">{t('Synchronisation…')}</p>
		{:else}
			<p class="cw-label m-0">{t('Aucune image à montrer.')}</p>
		{/if}
	</div>
</Panel>

<style>
	/* L'image occupe toute la carte, sous l'étiquette et ses boutons. Sans poids (:where), et jamais sur ce qui les
	   entoure : les titres posés sur le trait se placent par rapport à la carte. */
	:global(
		:where(.gallery-card > .head :is(.title, .rhythm, .actions), .gallery-card > .head > :not(span))
	) {
		position: relative;
		z-index: 2;
	}
	.arrow,
	:global(.gallery-card .gear) {
		background-color: rgb(0 0 0 / 0.72);
		color: #fff;
	}
	.arrow {
		font-size: 1.05rem;
	}
	/* Hors du plateau, rien ne donne sa hauteur à la carte. */
	.room {
		min-height: 12rem;
	}
	.tall {
		min-height: 28rem;
	}
	:global(.plateau-cell) .room {
		min-height: 0;
	}
	.extent {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.stage {
		position: absolute;
		/* Dans le trait de la carte, qui reste visible autour de l'image. */
		--w: var(--edge-w, 1px);
		--in: calc(var(--cut) - var(--w) * 0.586);
		inset: calc(var(--line-top, 0px) + var(--w)) var(--w) calc(var(--line-bottom, 0px) + var(--w));
		z-index: 0;
		/* Ce que l'image montre dépend de sa propre place, sur le plateau comme au téléphone. */
		container: scene / size;
		overflow: hidden;
		clip-path: polygon(
			0 0,
			calc(100% - var(--in)) 0,
			100% var(--in),
			100% 100%,
			var(--in) 100%,
			0 calc(100% - var(--in))
		);
	}
	.scene {
		position: absolute;
		inset: 0;
	}
	.picture {
		position: absolute;
		inset: 0;
	}
	canvas {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.aim,
	.tale {
		display: none;
	}
	.corners {
		position: absolute;
		inset: 3.4rem 1rem;
		--mark: 2px solid rgb(255 255 255 / 0.8);
	}
	/* Titre et boutons sur le trait : le haut de l'image est libre. */
	@media (pointer: fine) {
		:global([data-card-title='tab'] .has-tab.online) .corners,
		:global([data-card-title='straddle'] .online) .corners,
		:global([data-card-title='engraved'] .online) .corners {
			top: 1.2rem;
		}
	}
	.corners::before,
	.corners::after {
		content: '';
		position: absolute;
		inset-block: 0;
		width: 1rem;
		border-block: var(--mark);
		mask: linear-gradient(#000 0 1rem, transparent 1rem calc(100% - 1rem), #000 calc(100% - 1rem));
	}
	.corners::before {
		left: 0;
		border-left: var(--mark);
	}
	.corners::after {
		right: 0;
		border-right: var(--mark);
	}
	.plate {
		position: absolute;
		inset: auto 0 0;
		display: flex;
		align-items: center;
		gap: 0.2rem 0.9rem;
		min-height: 2.6rem;
		padding: 0.3rem 1.1rem;
		background: rgb(0 0 0 / 0.82);
	}
	.name {
		flex: 0 1 auto;
		min-width: 0;
		color: #fff;
		font-size: 1.15rem;
		font-weight: 700;
		line-height: 1.1;
		text-transform: uppercase;
		overflow-wrap: break-word;
	}
	.plate .cw-label {
		white-space: nowrap;
	}
	.origin:hover {
		color: #fff;
	}
	.steps {
		display: flex;
		flex: 1 1 4rem;
		max-width: 12rem;
		gap: 4px;
		margin-left: auto;
	}
	.steps i {
		flex: 1 1 0;
		min-width: 3px;
		height: 5px;
		background: #5a5a5a;
	}
	.steps .on {
		background: var(--acc);
	}
	/* Petite : l'image seule. */
	@container scene (max-width: 30rem) {
		.meta,
		.origin {
			display: none;
		}
	}
	@container scene (max-width: 19rem) {
		.meta,
		.steps {
			display: none;
		}
	}
	@container card (max-width: 17rem) {
		.arrow {
			display: none;
		}
	}
	@container scene (max-width: 13rem) {
		.plate {
			display: none;
		}
	}
	@container scene (max-height: 11rem) {
		.plate,
		.corners {
			display: none;
		}
	}
	/* Un texte, et la place de le lire : l'image à gauche, coupée en biais, son histoire à droite ; en hauteur,
	   l'histoire passe dessous. */
	@container scene ((min-width: 30rem) and (min-height: 15rem)) or
		((min-width: 18rem) and (min-height: 22rem)) {
		.told {
			display: grid;
			grid-template-rows: minmax(0, 1fr) minmax(0, 1.7fr);
		}
		.told .picture {
			position: relative;
			clip-path: polygon(0 0, 100% 0, 100% calc(100% - 1.5rem), 0 100%);
		}
		.told canvas {
			position: absolute;
			inset: 0;
		}
		.told :is(.corners, .plate) {
			display: none;
		}
		.told .tale {
			display: flex;
			flex-direction: column;
			gap: 0.5rem;
			min-width: 0;
			min-height: 0;
			padding: 0.3rem 1.1rem 1.1rem;
		}
	}
	@container scene (min-width: 30rem) and (min-height: 15rem) {
		.told {
			grid-template-rows: minmax(0, 1fr);
			grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
		}
		.told .picture {
			clip-path: polygon(0 0, 100% 0, calc(100% - 2rem) 100%, 0 100%);
		}
		.told .tale {
			padding: 1.1rem 1.3rem 1.1rem 0.6rem;
		}
		.told .aim {
			position: absolute;
			inset: 0;
			display: block;
			width: min(70%, 14rem);
			margin: auto;
			fill: none;
			stroke: rgb(255 255 255 / 0.7);
			stroke-width: 1.5;
		}
		.aim .dots {
			stroke-width: 6;
			stroke-dasharray: 2 11;
		}
	}
	.telling {
		flex: 1 1 0;
		min-height: 0;
		overflow-y: auto;
	}
	h3 {
		margin: 0 0 0.35em;
		color: #fff;
		font-size: 1.75em;
		font-weight: 700;
		line-height: 1;
	}
	.telling p {
		margin: 0;
		color: var(--color-ink);
		line-height: 1.32;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.8rem;
	}
</style>
