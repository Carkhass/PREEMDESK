<script>
	import { untrack } from 'svelte';
	import { playFlatline, playRecovery } from '#lib/fx/alert-sound.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { ecg } from '#lib/fx/ecg.js';
	import { elapsedLabel } from '#lib/freshness.js';
	import { t } from '#lib/i18n/t.js';
	import { formatPulseBanner, incidentSubject } from './alert-banner.js';

	const ZOOM_SETTLE_MS = 400;
	const TAB_LEAVES_MS = 2600;
	const LINE_FADES_MS = 5000;
	const ALL_GONE_MS = 8200;
	const WORDS = ['BREACH', '// ICE DOWN', 'ROUTE PERDUE', '0xDEAD', 'NO CARRIER', 'SIGNAL LOST'];

	/**
	 * Alerte critique :
	 * - Ordinateur (>= 1181 px) : « Le pouls parle » (Maquette A), inscrit dans le trait de l'en-tête.
	 * - Mobile / empilé (<= 1180 px) : feuille depuis le bas (Maquette C), déclenchée par la puce d'en-tête.
	 * @type {{
	 *   incidents: { id: string, title: string, meta: string, href?: string, seen?: boolean, since: number, fixed?: boolean }[],
	 *   now: number,
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   onsee: (ids: string[]) => void,
	 *   ongoto?: (deskIndex: number) => void,
	 *   incidentDesks?: Map<string, { index: number, id: string, name: string, num: number | null }>,
	 *   singleOtherDesk?: { index: number, id: string, name: string, num: number | null } | null,
	 *   zoomed?: boolean,
	 *   low?: boolean,
	 *   dockTop?: number,
	 *   hushed?: number,
	 *   tabless?: boolean,
	 *   pulseless?: boolean,
	 *   kiosk?: boolean,
	 *   open?: boolean,
	 *   phase?: 'none' | 'live' | 'seen' | 'back',
	 *   lastSubject?: string,
	 *   mobileTrigger?: HTMLButtonElement | undefined
	 * }}
	 */
	let {
		incidents,
		now,
		appearance,
		onsee,
		ongoto,
		incidentDesks = new Map(),
		singleOtherDesk = null,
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
		mobileTrigger
	} = $props();

	const unseen = $derived(incidents.filter((incident) => !incident.seen));
	const toSee = $derived(unseen.filter((incident) => !incident.fixed));
	const reduced =
		typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
	const still = $derived(!appearance.animations || reduced);

	let leaving = $state(false);
	let fading = $state(false);
	/** @type {ReturnType<typeof setTimeout>[]} */
	let timers = [];
	/** Alertes déjà annoncées : le son ne joue qu'une fois par alerte. */
	const announced = new Set();

	/** @type {HTMLElement | undefined} */
	let head = $state();
	/** @type {HTMLButtonElement | undefined} */
	let desktopTrigger = $state();
	let lineY = $state(96);
	/** @type {{ id: number, text: string, x: number, y: number }[]} */
	let shards = $state([]);

	const banner = $derived(
		formatPulseBanner(incidents, now, { phase, lastSubject, singleOtherDesk })
	);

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
			queueMicrotask(() => {
				if (desktopTrigger && desktopTrigger.offsetParent !== null) desktopTrigger.focus();
				else mobileTrigger?.focus();
			});
		}
	}

	/** @param {KeyboardEvent} event */
	function onkeydown(event) {
		if (event.key === 'Escape' && open) {
			event.preventDefault();
			closeList(true);
		}
	}

	// Un clic ailleurs que sur la zone du pouls, la liste ou la puce mobile referme la liste.
	/** @param {PointerEvent} event */
	function onpointerdown(event) {
		const target = /** @type {Node} */ (event.target);
		if (!open) return;
		if (root?.contains(target)) return;
		if (mobileTrigger?.contains(target)) return;
		open = false;
	}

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

		<!-- Ordinateur (>= 1181 px) : « Le pouls parle » dans le trait de l'en-tête (Maquette A). -->
		{#if !tabless}
			<div class="pulse-anchor" class:leaving class:is-open={open}>
				<button
					bind:this={desktopTrigger}
					type="button"
					class="pulse-btn font-mono"
					aria-expanded={phase === 'back' ? undefined : open}
					aria-controls="alert-card"
					aria-label={open
						? t('Fermer la liste des alertes')
						: phase === 'seen'
							? t(
									{
										one: 'Rouvrir {n} alerte critique vue',
										other: 'Rouvrir {n} alertes critiques vues'
									},
									{ n: incidents.length }
								)
							: phase === 'back'
								? banner.text
								: banner.elapsed
									? `${banner.text} · ${banner.elapsed}`
									: banner.more
										? `${banner.text} ${banner.more}`
										: banner.text}
					onclick={() => {
						if (phase !== 'back') open = !open;
					}}
				>
					<span class="pulse-pill">
						{#if open && phase !== 'back'}
							<span class="pulse-spike" aria-hidden="true">
								<svg viewBox="0 0 22 14" fill="none" stroke="currentColor" stroke-width="1.6"
									><path d="M0 7h6l2.5-5 3 10 2.5-5h8" /></svg
								>
							</span>
							<span class="pulse-close-x" aria-hidden="true">✕</span>
							<span class="pulse-text-static">{t('FERMER')}</span>
							<span class="pulse-spike" aria-hidden="true">
								<svg viewBox="0 0 22 14" fill="none" stroke="currentColor" stroke-width="1.6"
									><path d="M0 7h6l2.5-5 3 10 2.5-5h8" /></svg
								>
							</span>
						{:else if phase === 'seen'}
							<span class="seen-pip" aria-hidden="true"></span>
						{:else}
							<span class="pulse-spike" aria-hidden="true">
								<svg viewBox="0 0 22 14" fill="none" stroke="currentColor" stroke-width="1.6"
									><path d="M0 7h6l2.5-5 3 10 2.5-5h8" /></svg
								>
							</span>
							<span class="pulse-icon" aria-hidden="true">{phase === 'back' ? '✓' : '!'}</span>
							{#if still}
								<span class="pulse-text-wrap">{banner.text}</span>
							{:else}
								<span class="pulse-text-viewport cw-clip" use:autoScroll={banner.text}>
									<span>{banner.text}</span>
								</span>
							{/if}
							{#if banner.elapsed}
								<span class="pulse-time">· {banner.elapsed}</span>
							{/if}
							{#if banner.more}
								<span class="pulse-more">{banner.more}</span>
							{/if}
							<span class="pulse-spike" aria-hidden="true">
								<svg viewBox="0 0 22 14" fill="none" stroke="currentColor" stroke-width="1.6"
									><path d="M0 7h6l2.5-5 3 10 2.5-5h8" /></svg
								>
							</span>
						{/if}
					</span>
				</button>

				{#if phase === 'live' && !open && banner.jumpDesk !== null && ongoto}
					<button
						type="button"
						class="pulse-jump font-mono"
						onclick={() => jumpTo(/** @type {number} */ (banner.jumpDesk))}
					>
						<span class="pulse-jump-pill">{banner.jumpLabel}</span>
					</button>
				{/if}
			</div>
		{/if}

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

		<!-- Liste des incidents : popover sous le trait sur ordinateur, feuille depuis le bas sur mobile. -->
		{#if open && phase !== 'back' && !tabless}
			<!-- Fond sombre sur mobile uniquement (ferme au tap) -->
			<div
				class="mob-scrim"
				role="presentation"
				onclick={(e) => {
					if (e.target === e.currentTarget) closeList(true);
				}}
			>
				<div class="card" id="alert-card" role="group" aria-label={t('Incidents critiques')}>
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
	   MAQUETTE A — ORDINATEUR (>= 1181 px) : « LE POULS PARLE »
	   ========================================================================= */
	.pulse-anchor {
		display: none;
	}
	@media (min-width: 1181px) {
		.pulse-anchor {
			position: fixed;
			top: max(calc(var(--dock-top, 0px) + 1rem), calc(var(--line-y) + 0.3rem));
			left: 50%;
			z-index: 30;
			transform: translate(-50%, -50%);
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 0.3rem;
			max-width: calc(100vw - 2.5rem);
			transition:
				opacity 0.4s ease,
				transform 0.4s ease;
		}
		.low .pulse-anchor {
			top: calc(var(--line-y) - 0.3rem);
		}
		.pulse-anchor.leaving {
			opacity: 0;
			transform: translate(-50%, -95%);
			pointer-events: none;
		}
		.low .pulse-anchor.leaving {
			transform: translate(-50%, -5%);
		}

		.pulse-btn,
		.pulse-jump {
			position: relative;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-height: max(32px, 2rem);
			padding: 0 0.25rem;
			border: 0;
			background: transparent;
			color: inherit;
			cursor: pointer;
			outline-offset: 2px;
		}
		@media (pointer: coarse) {
			.pulse-btn,
			.pulse-jump {
				min-height: max(44px, 2.75rem);
			}
		}

		.pulse-pill {
			position: relative;
			display: inline-flex;
			align-items: center;
			gap: 0.45rem;
			min-height: 1.5rem;
			max-width: min(44rem, 66vw);
			padding: 0.14rem 0.78rem;
			background: #000;
			border: 1px solid rgb(255 26 26 / 0.78);
			color: #ff4242;
			font-size: 0.76rem;
			font-weight: 700;
			letter-spacing: 0.11em;
			text-transform: uppercase;
			white-space: nowrap;
			clip-path: polygon(7px 0, 100% 0, calc(100% - 7px) 100%, 0 100%);
			box-shadow:
				0 0 14px rgb(255 26 26 / 0.35),
				0 0 0 4px #000;
			transition:
				background 0.15s,
				border-color 0.15s,
				color 0.15s;
		}
		.alert-root:not(.still):not(.seen) .pulse-pill {
			animation: pulse-arrive 0.42s cubic-bezier(0.16, 1, 0.3, 1) both;
		}
		.pulse-btn:hover .pulse-pill,
		.pulse-btn:focus-visible .pulse-pill {
			background: #1a0404;
			border-color: #ff4242;
			color: #fff;
		}
		.pulse-btn:focus-visible,
		.pulse-jump:focus-visible {
			outline: 2px solid #fff;
			outline-offset: -2px;
		}

		/* Bouton ouvert : devient FERMER au même endroit */
		.pulse-btn[aria-expanded='true'] .pulse-pill {
			background: var(--color-red);
			border-color: var(--color-red);
			color: #000;
			box-shadow:
				0 0 18px rgb(255 26 26 / 0.55),
				0 0 0 4px #000;
		}
		.pulse-btn[aria-expanded='true'] .pulse-spike {
			color: #000;
		}

		/* Retour à la normale : vert */
		.back .pulse-pill {
			border-color: var(--color-green);
			color: var(--color-green);
			box-shadow:
				0 0 16px rgb(122 212 106 / 0.45),
				0 0 0 4px #000;
		}
		.back .pulse-spike {
			color: var(--color-green);
		}
		.back .pulse-icon {
			background: var(--color-green);
			clip-path: none;
			border-radius: 999px;
		}

		/* Vue : texte effacé, petite marque losange qui rouvre la liste */
		.seen .pulse-pill {
			background: transparent;
			border-color: transparent;
			box-shadow: none;
			padding: 0.12rem 0.65rem;
			min-height: 1.1rem;
		}
		.seen .pulse-btn:hover .pulse-pill,
		.seen .pulse-btn:focus-visible .pulse-pill {
			background: #140303;
			border-color: rgb(255 66 66 / 0.75);
		}
		.seen-pip {
			width: 8px;
			height: 8px;
			background: var(--color-red);
			transform: rotate(45deg);
			box-shadow:
				0 0 0 2px #000,
				0 0 8px rgb(255 26 26 / 0.8);
		}

		.pulse-spike {
			flex: none;
			display: inline-flex;
			align-items: center;
			color: var(--color-red);
			opacity: 0.95;
		}
		.pulse-spike svg {
			width: 1.25rem;
			height: 0.82rem;
			display: block;
		}
		.pulse-icon {
			flex: none;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 0.9rem;
			height: 0.9rem;
			background: var(--color-red);
			color: #000;
			font-size: 0.66rem;
			font-weight: 700;
			line-height: 1;
			clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
		}
		.pulse-text-viewport {
			max-width: min(32ch, 42vw);
			min-width: 0;
		}
		.pulse-text-wrap {
			max-width: min(38ch, 46vw);
			white-space: normal;
			text-align: center;
			line-height: 1.15;
		}
		.pulse-time {
			flex: none;
			color: #e0b0b0;
			font-weight: 500;
			font-size: 0.72rem;
			letter-spacing: 0.06em;
		}
		.pulse-more {
			flex: none;
			padding: 0.05rem 0.36rem;
			background: var(--color-red);
			color: #000;
			font-size: 0.7rem;
			font-weight: 700;
			letter-spacing: 0.06em;
		}
		.pulse-jump-pill {
			display: inline-flex;
			align-items: center;
			min-height: 1.5rem;
			padding: 0.14rem 0.6rem;
			border: 1px solid rgb(255 66 66 / 0.75);
			background: #140303;
			color: #ffb8b8;
			font-size: 0.7rem;
			font-weight: 700;
			letter-spacing: 0.08em;
			text-transform: uppercase;
			white-space: nowrap;
			clip-path: polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%);
			box-shadow: 0 0 0 3px #000;
		}
		.pulse-jump:hover .pulse-jump-pill,
		.pulse-jump:focus-visible .pulse-jump-pill {
			background: var(--color-red);
			border-color: var(--color-red);
			color: #000;
		}
	}

	@keyframes pulse-arrive {
		0% {
			opacity: 0;
			transform: scaleX(0.2);
			filter: drop-shadow(4px 0 0 #3ad6e0);
		}
		55% {
			opacity: 1;
			transform: scaleX(1.03);
		}
		100% {
			opacity: 1;
			transform: none;
			filter: none;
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
		top: calc(max(var(--dock-top, 0px), var(--line-y)) + 1.45rem);
		left: 50%;
		width: min(44rem, calc(100vw - 2rem));
		max-height: calc(100dvh - max(var(--dock-top, 0px), var(--line-y)) - 2.6rem);
		display: flex;
		flex-direction: column;
		padding: 0.9rem 1.15rem 1.05rem;
		border: 1px solid var(--color-red);
		background: #0c0303;
		box-shadow:
			0 14px 40px rgb(0 0 0 / 0.92),
			0 0 28px rgb(255 26 26 / 0.35);
		transform: translateX(-50%);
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
	.alert-root:not(.still) .card {
		animation: card-in 0.22s ease-out both;
	}
	.low .card {
		top: auto;
		bottom: calc(100dvh - var(--line-y) + 1.45rem);
		max-height: calc(var(--line-y) - 2.6rem);
		box-shadow: 0 -0.8rem 2.5rem rgb(255 26 26 / 0.45);
		transform-origin: bottom;
	}
	.sheet-grab {
		display: none;
	}
	@keyframes card-in {
		0% {
			opacity: 0;
			transform: translateX(-50%) translateY(-6px) scaleY(0.92);
		}
		100% {
			opacity: 1;
			transform: translateX(-50%) translateY(0) scaleY(1);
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
		.pulse-pill,
		.card {
			animation: none !important;
		}
	}
</style>
