<script>
	import { untrack } from 'svelte';
	import { playFlatline, playRecovery } from '#lib/fx/alert-sound.js';
	import { ecg } from '#lib/fx/ecg.js';
	import { elapsedLabel } from '#lib/freshness.js';
	import { t } from '#lib/i18n/t.js';

	const ZOOM_SETTLE_MS = 400;
	const TAB_LEAVES_MS = 2600;
	const LINE_FADES_MS = 5000;
	const ALL_GONE_MS = 8200;
	const WORDS = ['BREACH', '// ICE DOWN', 'ROUTE PERDUE', '0xDEAD', 'NO CARRIER', 'SIGNAL LOST'];

	/**
	 * @type {{
	 *   incidents: { id: string, title: string, meta: string, href?: string, seen?: boolean, since: number, fixed?: boolean }[],
	 *   now: number,
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   onsee: (ids: string[]) => void,
	 *   zoomed?: boolean,
	 *   low?: boolean,
	 *   dockTop?: number,
	 *   hushed?: number,
	 *   tabless?: boolean,
	 *   pulseless?: boolean
	 * }}
	 * `tabless` : sans onglet ni liste (un desk en étiquettes a son tiroir d'incident) ; `pulseless` : sans tracé
	 * (il a son biomoniteur, pas un second pouls) ; les autres effets restent.
	 * `hushed` : les incidents en sourdine. Le bandeau s'en va alors sans « rétabli » : rien ne l'est.
	 */
	let {
		incidents,
		now,
		appearance,
		onsee,
		zoomed = false,
		low = false,
		dockTop = 0,
		hushed = 0,
		tabless = false,
		pulseless = false
	} = $props();

	const unseen = $derived(incidents.filter((incident) => !incident.seen));
	const toSee = $derived(unseen.filter((incident) => !incident.fixed));
	const reduced =
		typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
	const still = $derived(!appearance.animations || reduced);

	let phase = $state(/** @type {'none' | 'live' | 'seen' | 'back'} */ ('none'));
	let open = $state(false);
	let leaving = $state(false);
	let fading = $state(false);
	/** @type {ReturnType<typeof setTimeout>[]} */
	let timers = [];
	/** Alertes déjà annoncées : le son ne joue qu'une fois par alerte. */
	const announced = new Set();

	/** @type {HTMLElement | undefined} */
	let head = $state();
	let lineY = $state(96);
	/** @type {{ id: number, text: string, x: number, y: number }[]} */
	let shards = $state([]);

	const clearTimers = () => {
		timers.forEach(clearTimeout);
		timers = [];
	};

	// Le cycle de vie : apparition, vu, puis retour à la normale quand plus rien n'est en cours.
	$effect(() => {
		const count = incidents.length;
		const waiting = unseen;
		const quiet = hushed > 0;
		untrack(() => {
			const fresh = waiting.filter((incident) => !announced.has(incident.id));
			for (const incident of incidents) announced.add(incident.id);
			for (const id of announced) {
				if (!incidents.some((incident) => incident.id === id)) announced.delete(id);
			}
			if (fresh.length && appearance.alertSound) playFlatline();

			if (waiting.length) {
				clearTimers();
				phase = 'live';
				leaving = false;
				fading = false;
			} else if (count) {
				clearTimers();
				phase = 'seen';
				leaving = false;
				fading = false;
			} else if (quiet && (phase === 'live' || phase === 'seen')) {
				clearTimers();
				open = false;
				phase = 'none';
			} else if (phase === 'live' || phase === 'seen') {
				open = false;
				phase = 'back';
				if (appearance.alertSound) playRecovery();
				timers.push(setTimeout(() => (leaving = true), TAB_LEAVES_MS));
				timers.push(setTimeout(() => (fading = true), LINE_FADES_MS));
				timers.push(
					setTimeout(() => {
						phase = 'none';
						leaving = false;
						fading = false;
					}, ALL_GONE_MS)
				);
			}
		});
	});

	// Le tracé prend la place du trait de l'en-tête, qui s'efface le temps qu'il passe : ses pics montent dans
	// l'en-tête, au-dessus du navigateur intégré, qui commence juste sous ce trait. L'en-tête en bas : le
	// tracé se retourne, sur son trait du haut.
	function place() {
		const header = document.querySelector('.head')?.getBoundingClientRect();
		lineY = Math.max(16, Math.round(low ? (header?.top ?? 80) : (header?.bottom ?? 80)));
	}
	const showLine = $derived(
		!pulseless && (phase === 'back' || (phase === 'live' && appearance.alertEcg))
	);
	// Le trait de l'en-tête cède sa place au tracé, et revient pendant que le tracé s'éteint.
	$effect(() => {
		const on = showLine && !fading;
		document.documentElement.classList.toggle('ecg-on', on);
		return () => document.documentElement.classList.remove('ecg-on');
	});
	const shown = $derived(phase !== 'none');
	$effect(() => {
		if (!shown) return;
		void [zoomed, low];
		place();
		// Le desk se pose sur sa table ou la quitte : le trait se recale à l'arrivée.
		const settled = setTimeout(place, ZOOM_SETTLE_MS);
		addEventListener('resize', place);
		addEventListener('scroll', place, { passive: true });
		return () => {
			clearTimeout(settled);
			removeEventListener('resize', place);
			removeEventListener('scroll', place);
		};
	});

	// Intrusion : quelques fragments brefs, seulement si l'option est active.
	$effect(() => {
		if (phase !== 'live' || !appearance.alertBreach || still) return;
		let next = 0;
		const timer = setInterval(() => {
			const shard = {
				id: next++,
				text: WORDS[Math.floor(Math.random() * WORDS.length)],
				x: 5 + Math.random() * 80,
				y: 5 + Math.random() * 85
			};
			shards = [...shards, shard];
			setTimeout(() => (shards = shards.filter((other) => other.id !== shard.id)), 220);
		}, 650);
		return () => {
			clearInterval(timer);
			shards = [];
		};
	});

	/** @type {HTMLElement | undefined} */
	let root = $state();

	/** @param {KeyboardEvent} event */
	function onkeydown(event) {
		if (event.key === 'Escape') open = false;
	}

	// Un clic ailleurs que sur l'onglet ou la carte la referme, comme un menu.
	/** @param {PointerEvent} event */
	function onpointerdown(event) {
		if (open && !root?.contains(/** @type {Node} */ (event.target))) open = false;
	}
</script>

<svelte:window {onkeydown} {onpointerdown} />

{#if phase !== 'none'}
	<div
		bind:this={root}
		class="alert-root"
		class:slow={appearance.alertSlow}
		class:back={phase === 'back'}
		class:low
		style="--line-y:{lineY}px;--dock-top:{dockTop}px"
	>
		<div class="fx" aria-hidden="true">
			{#if phase === 'live' && appearance.alertBeacon && !still}
				<div class="beams"></div>
			{/if}
			{#if showLine}
				<div class="flatline" class:fading>
					<canvas use:ecg={{ head, mode: phase === 'back' ? 'back' : 'alert', still }}></canvas>
					{#if !still}<div class="ecg-head" bind:this={head}></div>{/if}
				</div>
			{/if}
			{#if phase === 'live' && appearance.alertBreach}
				<span class="corner tl"></span><span class="corner tr"></span>
				<span class="corner bl"></span><span class="corner br"></span>
				{#if !still}<div class="sweep"></div>{/if}
				{#each shards as shard (shard.id)}
					<span class="shard" style="left:{shard.x}%;top:{shard.y}%">{shard.text}</span>
				{/each}
			{/if}
			{#if phase === 'live' && appearance.alertEdges}
				<div class="edges"></div>
			{/if}
		</div>

		<!-- `alert-dock` : l'en-tête mobile lui réserve sa place (voir Header.svelte). -->
		<div class="tab-wrap alert-dock" class:seen={phase === 'seen'} class:leaving hidden={tabless}>
			<button
				class="tab"
				type="button"
				aria-expanded={open}
				aria-controls="alert-card"
				onclick={() => {
					if (phase !== 'back') open = !open;
				}}
			>
				{#if phase === 'back'}
					{t('RÉTABLI')}
				{:else}
					{t('ALERTE')} <span class="count">{incidents.length}</span>
				{/if}
			</button>
		</div>

		<!-- Annonce pour les lecteurs d'écran, indépendante de l'animation. -->
		<p class="sr-only" role="alert">
			{#if phase === 'back'}
				{t('Incidents critiques résolus.')}
			{:else if unseen.length}
				{t(
					{
						one: '{n} incident critique : {title}.',
						other: '{n} incidents critiques : {title}.'
					},
					{ n: unseen.length, title: unseen[0].title }
				)}
			{/if}
		</p>

		{#if open && phase !== 'back' && !tabless}
			<div class="card" id="alert-card" role="group" aria-label={t('Incidents critiques')}>
				<div class="card-head">
					<h2>
						{t(
							{ one: '{n} INCIDENT CRITIQUE', other: '{n} INCIDENTS CRITIQUES' },
							{ n: incidents.length }
						)}
					</h2>
					{#if toSee.length > 1}
						<button
							class="action"
							type="button"
							onclick={() => onsee(toSee.map((incident) => incident.id))}>{t('TOUT VU')}</button
						>
					{/if}
				</div>
				{#each incidents as incident (incident.id)}
					<div class="incident" class:is-seen={incident.seen}>
						<strong>{incident.title}</strong>
						<p>
							{incident.meta} · {t('depuis {elapsed}', {
								elapsed: elapsedLabel(now - incident.since)
							})}
						</p>
						<div class="actions">
							{#if incident.href}
								<a
									class="action primary"
									href={incident.href}
									target="_blank"
									rel="noopener noreferrer">{t('OUVRIR')}</a
								>
							{/if}
							{#if !incident.fixed}
								<button
									class="action"
									type="button"
									disabled={incident.seen}
									onclick={() => onsee([incident.id])}
									>{incident.seen ? `${t('VU')} ✓` : t('VU')}</button
								>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</div>
{/if}

<style>
	.alert-root {
		--period: 2.4s;
		--trace: var(--color-red);
	}
	.alert-root.slow {
		--period: 4.8s;
	}
	.alert-root.back {
		--trace: var(--color-green);
	}
	:global(body:has(.fs-backdrop)) .alert-root {
		opacity: 0;
		pointer-events: none;
	}
	.fx {
		position: fixed;
		inset: 0;
		z-index: 10;
		overflow: hidden;
		pointer-events: none;
	}

	/* Trait du moniteur */
	.flatline {
		position: absolute;
		top: var(--line-y);
		left: 0;
		right: 0;
		height: 4.4rem;
		margin-top: -2.2rem;
		transition: opacity 3s ease-out;
	}
	.flatline.fading {
		opacity: 0;
	}
	/* L'en-tête en bas : les pics descendent dans l'en-tête, du côté opposé aux cartes. */
	.low .flatline {
		transform: scaleY(-1);
	}
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.ecg-head {
		position: absolute;
		top: 0;
		left: 0;
		width: 1.9rem;
		height: 1.9rem;
		margin: -0.95rem 0 0 -0.95rem;
		/* Le spot d'un vieux moniteur : un cœur presque blanc, un halo court et serré. */
		background: radial-gradient(
			circle closest-side,
			color-mix(in srgb, var(--trace) 45%, #fff) 0 14%,
			var(--trace) 24%,
			color-mix(in srgb, var(--trace) 35%, transparent) 48%,
			transparent
		);
		mix-blend-mode: screen;
	}

	/* Gyrophare, en option */
	.beams {
		position: absolute;
		top: 0;
		left: 50%;
		width: 240vmax;
		height: 240vmax;
		margin: -120vmax 0 0 -120vmax;
		background: conic-gradient(
			from 0deg,
			transparent 0 52deg,
			rgb(255 26 26 / 0.42) 78deg,
			transparent 104deg 232deg,
			rgb(255 26 26 / 0.42) 258deg,
			transparent 284deg
		);
		mask-image: radial-gradient(circle, #000 0, rgb(0 0 0 / 0.55) 22%, transparent 42%);
		mix-blend-mode: screen;
		animation: spin var(--period) linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	/* Intrusion, en option */
	.corner {
		position: absolute;
		width: 5rem;
		height: 5rem;
		border: 3px solid var(--color-red);
		filter: drop-shadow(0 0 0.5rem var(--color-red));
		animation: breathe var(--period) ease-in-out infinite;
	}
	.corner.tl {
		top: 0.6rem;
		left: 0.6rem;
		border-right: 0;
		border-bottom: 0;
	}
	.corner.tr {
		top: 0.6rem;
		right: 0.6rem;
		border-left: 0;
		border-bottom: 0;
	}
	.corner.bl {
		bottom: 0.6rem;
		left: 0.6rem;
		border-right: 0;
		border-top: 0;
	}
	.corner.br {
		bottom: 0.6rem;
		right: 0.6rem;
		border-left: 0;
		border-top: 0;
	}
	.sweep {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		height: 22vh;
		background: linear-gradient(
			to bottom,
			transparent,
			rgb(255 26 26 / 0.22) 92%,
			var(--color-red)
		);
		animation: sweep calc(var(--period) * 1.8) linear infinite;
	}
	@keyframes sweep {
		from {
			transform: translateY(-25vh);
		}
		to {
			transform: translateY(105vh);
		}
	}
	.shard {
		position: absolute;
		padding: 0 0.3rem;
		background: var(--color-red);
		color: #000;
		font-family: var(--font-mono);
		font-size: 0.72rem;
		font-weight: 700;
		line-height: 1.4;
		white-space: nowrap;
	}

	/* Bords rouges */
	.edges {
		position: absolute;
		inset: 0;
		box-shadow: inset 0 0 12vmin rgb(255 26 26 / 0.55);
		animation: breathe var(--period) ease-in-out infinite;
	}
	@keyframes breathe {
		50% {
			opacity: 0.45;
		}
	}

	/* L'onglet ne bouge pas : seul son halo respire, au rythme des bords. */
	/* En édition, l'onglet pend sous la barre au lieu de la couvrir (`--dock-top`). */
	.tab-wrap {
		position: fixed;
		top: var(--dock-top, 0px);
		left: 50%;
		z-index: 30;
		translate: -50% 0;
		transform-origin: top;
		filter: drop-shadow(0 0.3rem 1.2rem var(--trace));
		transition:
			translate 0.45s cubic-bezier(0.7, 0, 0.84, 0),
			scale 0.28s cubic-bezier(0.16, 1, 0.3, 1);
		animation: tab-glow var(--period) ease-in-out infinite;
	}
	@keyframes tab-glow {
		0%,
		100% {
			filter: drop-shadow(0 0.3rem 1.8rem var(--trace));
		}
		50% {
			filter: drop-shadow(0 0.2rem 0.5rem var(--trace));
		}
	}
	.tab-wrap.seen {
		scale: 0.62;
		filter: none;
		animation: none;
	}
	.tab-wrap.leaving {
		translate: -50% -130%;
	}
	.back .tab-wrap {
		animation: none;
	}
	.tab {
		display: flex;
		align-items: center;
		gap: 1rem;
		min-height: 4rem;
		padding: 0 2.8rem;
		background: linear-gradient(to bottom, #d40000, var(--color-red));
		color: #000;
		font-family: var(--font-display);
		font-size: 1.7rem;
		font-weight: 700;
		letter-spacing: 0.28em;
		clip-path: polygon(0 0, 100% 0, calc(100% - 1.2rem) 100%, 1.2rem 100%);
		animation: tab-in 0.42s steps(1) 1;
		transition: background 0.6s;
	}
	.back .tab {
		background: linear-gradient(to bottom, #3f8f33, var(--color-green));
	}
	.tab:focus-visible {
		outline: 2px solid #fff;
		outline-offset: -6px;
	}
	.count {
		padding: 0 0.55rem;
		background: #000;
		color: var(--color-red);
		font-family: var(--font-mono);
		font-size: 1.1rem;
		letter-spacing: 0;
	}
	@keyframes tab-in {
		0% {
			transform: translateY(-110%);
		}
		25% {
			transform: translate(-7px, -30%);
			filter: drop-shadow(4px 0 0 #3ad6e0);
		}
		50% {
			transform: translate(5px, 0);
			clip-path: inset(30% 0 20% 0);
		}
		75% {
			transform: translate(-2px, 0);
		}
	}

	/* Grande carte */
	.card {
		position: fixed;
		top: calc(var(--dock-top, 0px) + 4rem);
		left: 50%;
		z-index: 29;
		width: min(46rem, calc(100vw - 1.5rem));
		max-height: calc(100dvh - var(--dock-top, 0px) - 5rem);
		overflow-y: auto;
		padding: 1rem 1.2rem 1.2rem;
		border: 1px solid var(--color-red);
		border-top: 0;
		background: #0c0303;
		box-shadow: 0 0.8rem 2.5rem rgb(255 26 26 / 0.45);
		transform: translateX(-50%);
		transform-origin: top;
		animation: card-in 0.34s linear both;
	}
	.seen ~ .card {
		top: calc(var(--dock-top, 0px) + 2.6rem);
	}
	@keyframes card-in {
		0% {
			opacity: 0;
			transform: translateX(-50%) scaleY(0.02);
		}
		45% {
			opacity: 1;
			transform: translateX(calc(-50% - 6px)) scaleY(1);
			clip-path: inset(25% 0 30% 0);
		}
		70% {
			transform: translateX(calc(-50% + 4px));
			clip-path: inset(60% 0 5% 0);
		}
		100% {
			transform: translateX(-50%);
			clip-path: none;
		}
	}
	.card-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 1rem;
		margin-bottom: 0.8rem;
	}
	h2 {
		margin: 0;
		color: var(--color-red);
		font-family: var(--font-display);
		font-size: 1.5rem;
		font-weight: 700;
		letter-spacing: 0.12em;
	}
	.incident {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.2rem 1rem;
		align-items: center;
		padding: 0.7rem 0;
		border-top: 1px solid rgb(255 26 26 / 0.3);
	}
	.incident strong {
		color: var(--color-bright);
		font-size: 1.3rem;
		font-weight: 700;
	}
	.incident.is-seen strong {
		color: var(--color-ink);
	}
	.incident p {
		grid-column: 1;
		margin: 0;
		color: #d9a8a8;
		font-family: var(--font-mono);
		font-size: 0.78rem;
	}
	.actions {
		grid-column: 2;
		grid-row: 1 / 3;
		display: flex;
		gap: 0.4rem;
	}
	.action {
		display: inline-flex;
		align-items: center;
		min-height: var(--hit);
		padding: 0 0.8rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.action:hover:not(:disabled) {
		border-color: #fff;
		color: #fff;
	}
	.action:disabled {
		color: var(--color-label);
		cursor: default;
	}
	.action.primary {
		border-color: var(--color-red);
		background: var(--color-red);
		color: #000;
	}
	@media (max-width: 640px) {
		.tab {
			min-height: 3.2rem;
			padding: 0 1.8rem;
			font-size: 1.25rem;
		}
		.card {
			top: calc(var(--dock-top, 0px) + 3.2rem);
		}
		.incident {
			grid-template-columns: minmax(0, 1fr);
		}
		.actions {
			grid-column: 1;
			grid-row: auto;
			margin-top: 0.4rem;
		}
	}

	/* L'en-tête en bas : l'onglet monte du bord du bas, dans son centre, et sa carte s'ouvre au-dessus. */
	.low .tab-wrap {
		top: auto;
		bottom: 0;
		transform-origin: bottom;
	}
	.low .tab-wrap.leaving {
		translate: -50% 130%;
	}
	.low .tab {
		background: linear-gradient(to top, #d40000, var(--color-red));
		clip-path: polygon(1.2rem 0, calc(100% - 1.2rem) 0, 100% 100%, 0 100%);
		animation-name: tab-up;
	}
	.low.back .tab {
		background: linear-gradient(to top, #3f8f33, var(--color-green));
	}
	@keyframes tab-up {
		0% {
			transform: translateY(110%);
		}
		25% {
			transform: translate(-7px, 30%);
			filter: drop-shadow(4px 0 0 #3ad6e0);
		}
		50% {
			transform: translate(5px, 0);
			clip-path: inset(20% 0 30% 0);
		}
		75% {
			transform: translate(-2px, 0);
		}
	}
	.low .card {
		top: auto;
		bottom: 4rem;
		border-top: 1px solid var(--color-red);
		border-bottom: 0;
		box-shadow: 0 -0.8rem 2.5rem rgb(255 26 26 / 0.45);
		transform-origin: bottom;
	}
	.low .seen ~ .card {
		top: auto;
		bottom: 2.6rem;
	}
	@media (min-width: 1181px) {
		/* Sur desktop, l'onglet se tient à cheval sur la ligne d'en-tête (`--line-y`), compact, entre les onglets de
		   desks et la 1re carte centrée, sans toucher ni les uns ni l'autre. Vu, il rétrécit et pend sous la ligne. */
		.alert-root:not(.low) .tab-wrap {
			top: max(var(--dock-top, 0px), calc(var(--line-y) - 0.9rem));
		}
		.alert-root:not(.low) .tab-wrap.seen {
			top: max(var(--dock-top, 0px), calc(var(--line-y) - 0.3rem));
		}
		.tab {
			min-height: 1.65rem;
			padding: 0 1.45rem;
			font-size: 0.85rem;
			letter-spacing: 0.18em;
		}
		.alert-root:not(.low) .card {
			top: calc(max(var(--dock-top, 0px), var(--line-y)) + 1.25rem);
			max-height: calc(100dvh - max(var(--dock-top, 0px), var(--line-y)) - 2.8rem);
		}
		.low .tab-wrap {
			bottom: calc(100dvh - var(--line-y));
		}
		.low .card {
			bottom: calc(100dvh - var(--line-y) + 2.4rem);
		}
		.low .seen ~ .card {
			bottom: calc(100dvh - var(--line-y) + 1.6rem);
		}
	}
	@media (max-width: 640px) {
		.alert-root:not(.low) .tab-wrap {
			position: absolute;
			top: 0;
		}
		.alert-root:not(.low) .card {
			top: 3.2rem;
		}
		.low .card {
			top: auto;
			bottom: 3.2rem;
		}
	}
</style>
