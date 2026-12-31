<script>
	import { untrack } from 'svelte';
	import { playFlatline, playRecovery } from '#lib/fx/alert-sound.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { ecg } from '#lib/fx/ecg.js';
	import { elapsedLabel } from '#lib/freshness.js';
	import { t } from '#lib/i18n/t.js';
	import { incidentSubject } from './alert-banner.js';

	const ZOOM_SETTLE_MS = 400;
	const TAB_LEAVES_MS = 2600;
	const LINE_FADES_MS = 5000;
	const ALL_GONE_MS = 8200;
	const WORDS = ['BREACH', '// ICE DOWN', 'ROUTE PERDUE', '0xDEAD', 'NO CARRIER', 'SIGNAL LOST'];

	/**
	 * Alerte critique : le trait plat et le tour rouge, le cycle de vie, et la liste des incidents, sous le
	 * bouton de l'en-tête (`AlertButton`) sur ordinateur, en feuille depuis le bas à 1180 px et moins.
	 * @type {{
	 *   incidents: { id: string, title: string, meta: string, href?: string, seen?: boolean, since: number, fixed?: boolean }[],
	 *   now: number,
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   onsee: (ids: string[]) => void,
	 *   ongoto?: (deskIndex: number) => void,
	 *   incidentDesks?: Map<string, { index: number, id: string, name: string, num: number | null }>,
	 *   zoomed?: boolean,
	 *   low?: boolean,
	 *   dockTop?: number,
	 *   hushed?: number,
	 *   tabless?: boolean,
	 *   pulseless?: boolean,
	 *   kiosk?: boolean,
	 *   open?: boolean,
	 *   leaving?: boolean,
	 *   phase?: 'none' | 'live' | 'seen' | 'back',
	 *   lastSubject?: string,
	 *   trigger?: HTMLButtonElement | undefined
	 * }}
	 */
	let {
		incidents,
		now,
		appearance,
		onsee,
		ongoto,
		incidentDesks = new Map(),
		zoomed = false,
		low = false,
		dockTop = 0,
		hushed = 0,
		tabless = false,
		pulseless = false,
		kiosk = false,
		open = $bindable(false),
		phase = $bindable(/** @type {'none' | 'live' | 'seen' | 'back'} */ ('none')),
		lastSubject = $bindable(''),
		leaving = $bindable(false),
		trigger
	} = $props();

	const unseen = $derived(incidents.filter((incident) => !incident.seen));
	const toSee = $derived(unseen.filter((incident) => !incident.fixed));
	const reduced =
		typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
	const still = $derived(!appearance.animations || reduced);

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
		const firstSub = count ? incidentSubject(incidents[0]) : '';
		untrack(() => {
			if (firstSub) lastSubject = firstSub;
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

	// Le tracé prend la place du trait de l'en-tête, qui s'efface le temps qu'il passe.
	// En mode kiosque (pas d'en-tête), le trait se cale tout en haut de l'écran sans toucher une carte.
	function place() {
		if (kiosk) {
			lineY = 2;
			return;
		}
		const header = document.querySelector('.head')?.getBoundingClientRect();
		lineY = header ? Math.max(16, Math.round(low ? header.top : header.bottom)) : 2;
	}
	const showLine = $derived(
		!pulseless && (phase === 'back' || (phase === 'live' && appearance.alertEcg))
	);
	const showSeenLine = $derived(!pulseless && phase === 'seen');
	// Le trait de l'en-tête cède sa place au tracé (ou au trait rouge calme quand vu).
	$effect(() => {
		const on = (showLine && !fading) || showSeenLine;
		document.documentElement.classList.toggle('ecg-on', on);
		return () => document.documentElement.classList.remove('ecg-on');
	});
	const shown = $derived(phase !== 'none');
	$effect(() => {
		if (!shown) return;
		void [zoomed, low];
		place();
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

	function closeList(restoreFocus = false) {
		open = false;
		if (restoreFocus) {
			queueMicrotask(() => trigger?.focus());
		}
	}

	/** @param {KeyboardEvent} event */
	function onkeydown(event) {
		if (event.key === 'Escape' && open) {
			event.preventDefault();
			closeList(true);
		}
	}

	// Un clic ailleurs que sur la liste ou son bouton la referme.
	/** @param {PointerEvent} event */
	function onpointerdown(event) {
		const target = /** @type {Node} */ (event.target);
		if (!open) return;
		if (root?.contains(target)) return;
		if (trigger?.contains(target)) return;
		open = false;
	}

	/** La liste s'ouvre sous le bouton (au-dessus, en-tête en bas), alignée sur son bord droit. */
	let spot = $state('');
	function placeList() {
		if (!trigger) return;
		const box = trigger.getBoundingClientRect();
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		const width = Math.min(30 * rem, innerWidth - 16);
		const left = Math.min(Math.max(8, box.right - width), innerWidth - width - 8);
		const edge = low ? innerHeight - box.top + 8 : box.bottom + 8;
		spot = `--card-x:${left}px;--card-y:${edge}px;--card-w:${width}px`;
	}
	$effect(() => {
		if (!open) return;
		void [zoomed, low];
		placeList();
		addEventListener('resize', placeList);
		addEventListener('scroll', placeList, { passive: true });
		return () => {
			removeEventListener('resize', placeList);
			removeEventListener('scroll', placeList);
		};
	});

	/** La liste est loin du bouton dans le DOM : elle prend le focus, Tab y entre aussitôt. */
	const takeFocus = (/** @type {HTMLElement} */ node) => node.focus({ preventScroll: true });

	/** @param {number} deskIndex */
	function jumpTo(deskIndex) {
		closeList(false);
		ongoto?.(deskIndex);
	}
</script>

<svelte:window {onkeydown} {onpointerdown} />

{#if phase !== 'none'}
	<div
		bind:this={root}
		class="alert-root"
		class:slow={appearance.alertSlow}
		class:back={phase === 'back'}
		class:seen={phase === 'seen'}
		class:still
		class:kiosk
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
			{#if showSeenLine}
				<div class="seen-line"></div>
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

		<!-- Liste des incidents : popover sous le bouton sur ordinateur, feuille depuis le bas sur mobile. -->
		{#if open && phase !== 'back' && !tabless}
			<!-- Fond sombre sur mobile uniquement (ferme au tap) -->
			<div
				class="mob-scrim"
				role="presentation"
				onclick={(e) => {
					if (e.target === e.currentTarget) closeList(true);
				}}
			>
				<div
					class="card"
					id="alert-card"
					style={spot}
					role="group"
					tabindex="-1"
					use:takeFocus
					aria-label={t('Incidents critiques')}
				>
					<div class="sheet-grab" aria-hidden="true"></div>
					<div class="card-head">
						<h2>
							{t(
								{ one: '{n} INCIDENT CRITIQUE', other: '{n} INCIDENTS CRITIQUES' },
								{ n: incidents.length }
							)}
						</h2>
						<div class="head-actions">
							{#if toSee.length > 1}
								<button
									class="action"
									type="button"
									onclick={() => onsee(toSee.map((incident) => incident.id))}>{t('TOUT VU')}</button
								>
							{/if}
							<button class="action mob-close" type="button" onclick={() => closeList(true)}
								>{t('FERMER')}</button
							>
						</div>
					</div>
					<div class="card-list">
						{#each incidents as incident (incident.id)}
							{@const target = incidentDesks.get(incident.id)}
							<div class="incident" class:is-seen={incident.seen}>
								<div class="inc-title-row">
									<strong>{incident.title}</strong>
									{#if target}
										<span class="inc-desk-tag font-mono"
											>{target.num !== null ? `${target.num} ${target.name}` : target.name}</span
										>
									{/if}
								</div>
								<p>
									{incident.meta} · {t('depuis {elapsed}', {
										elapsed: elapsedLabel(now - incident.since)
									})}
								</p>
								<div class="actions">
									{#if target && ongoto}
										<button
											class="action primary"
											type="button"
											onclick={() => jumpTo(target.index)}>{t('ALLER')}</button
										>
									{/if}
									{#if incident.href}
										<a
											class="action"
											class:primary={!target}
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
				</div>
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
	/* Kiosque : trait fin calé tout en haut de l'écran, dans la marge haute, sans jamais toucher une carte. */
	.kiosk .flatline {
		top: 0;
		height: 0.9rem;
		margin-top: 0;
	}
	/* Trait rouge calme quand l'alerte est marquée vue */
	.seen-line {
		position: absolute;
		top: var(--line-y);
		left: 0;
		right: 0;
		height: 2px;
		transform: translateY(-50%);
		background: linear-gradient(
			90deg,
			transparent,
			rgb(255 26 26 / 0.85) 8%,
			rgb(255 26 26 / 0.85) 92%,
			transparent
		);
		box-shadow: 0 0 8px rgb(255 26 26 / 0.45);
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

	/* =========================================================================
	   LISTE DES INCIDENTS : POPOVER (ORDINATEUR) & FEUILLE BASSE (MOBILE)
	   ========================================================================= */
	.mob-scrim {
		position: fixed;
		inset: 0;
		z-index: 35;
		pointer-events: none;
	}
	.card {
		pointer-events: auto;
		position: fixed;
		top: var(--card-y);
		left: var(--card-x);
		width: var(--card-w);
		max-height: calc(100dvh - var(--card-y) - 1rem);
		display: flex;
		flex-direction: column;
		padding: 0.9rem 1.15rem 1.05rem;
		border: 1px solid var(--color-red);
		background: #0c0303;
		box-shadow:
			0 14px 40px rgb(0 0 0 / 0.92),
			0 0 28px rgb(255 26 26 / 0.35);
		transform-origin: top;
		clip-path: polygon(
			0 0,
			calc(100% - 12px) 0,
			100% 12px,
			100% 100%,
			12px 100%,
			0 calc(100% - 12px)
		);
	}
	.card:focus {
		outline: none;
	}
	.alert-root:not(.still) .card {
		animation: card-in 0.22s ease-out both;
	}
	.low .card {
		top: auto;
		bottom: var(--card-y);
		box-shadow: 0 -0.8rem 2.5rem rgb(255 26 26 / 0.45);
		transform-origin: bottom;
	}
	.sheet-grab {
		display: none;
	}
	@keyframes card-in {
		0% {
			opacity: 0;
			transform: translateY(-6px) scaleY(0.92);
		}
		100% {
			opacity: 1;
			transform: none;
		}
	}
	.card-head {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 1rem;
		margin-bottom: 0.65rem;
	}
	.head-actions {
		display: flex;
		gap: 0.4rem;
	}
	h2 {
		margin: 0;
		color: #ff4242;
		font-family: var(--font-display);
		font-size: 1.35rem;
		font-weight: 700;
		letter-spacing: 0.12em;
	}
	.card-list {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
	}
	.incident {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.2rem 1rem;
		align-items: center;
		padding: 0.6rem 0;
		border-top: 1px solid rgb(255 26 26 / 0.28);
	}
	.inc-title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem;
	}
	.incident strong {
		color: var(--color-bright);
		font-size: 1.18rem;
		font-weight: 700;
	}
	.incident.is-seen strong {
		color: var(--color-ink);
	}
	.inc-desk-tag {
		font-size: 0.68rem;
		padding: 0.08rem 0.38rem;
		border: 1px solid rgb(255 66 66 / 0.65);
		color: #ffb8b8;
		background: rgb(255 26 26 / 0.14);
	}
	.incident p {
		grid-column: 1;
		margin: 0;
		color: #e0b0b0;
		font-family: var(--font-mono);
		font-size: 0.76rem;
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
		justify-content: center;
		min-height: max(32px, var(--hit, 2rem));
		padding: 0 0.75rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 0.74rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		text-decoration: none;
		cursor: pointer;
	}
	.action:hover:not(:disabled),
	.action:focus-visible:not(:disabled) {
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
	.action.mob-close {
		display: none;
	}

	/* Mobile / empilé (<= 1180 px) : feuille depuis le bas (Maquette C), cibles 44 px partout */
	@media (max-width: 1180px) {
		.mob-scrim {
			pointer-events: auto;
			background: rgb(0 0 0 / 0.72);
			display: flex;
			align-items: flex-end;
		}
		.card,
		.low .card {
			position: relative;
			top: auto;
			bottom: auto;
			left: auto;
			transform: none;
			width: 100%;
			max-height: 78dvh;
			padding: 0.6rem 0.95rem 1.1rem;
			border: 0;
			border-top: 2px solid var(--color-red);
			clip-path: none;
			box-shadow: 0 -14px 36px rgb(255 26 26 / 0.35);
		}
		.alert-root:not(.still) .card {
			animation: mob-sheet-up 0.24s cubic-bezier(0.16, 1, 0.3, 1) both;
		}
		.sheet-grab {
			display: block;
			width: 2.5rem;
			height: 4px;
			margin: 0 auto 0.6rem;
			background: rgb(255 66 66 / 0.55);
		}
		.action.mob-close {
			display: inline-flex;
		}
		.incident {
			grid-template-columns: minmax(0, 1fr);
		}
		.actions {
			grid-column: 1;
			grid-row: auto;
			margin-top: 0.35rem;
			flex-wrap: wrap;
		}
		.action {
			min-height: 44px;
			min-width: 44px;
		}
	}
	@keyframes mob-sheet-up {
		from {
			transform: translateY(100%);
		}
		to {
			transform: translateY(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.card {
			animation: none !important;
		}
	}
</style>
