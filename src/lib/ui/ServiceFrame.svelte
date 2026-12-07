<script>
	import { onMount } from 'svelte';
	import { canFrame, normalizeAddress } from '#lib/frame.js';
	import { t } from '#lib/i18n/t.js';

	/** Sans réponse de l'iframe après ce délai, on montre quand même ce qu'elle affiche. */
	const REVEAL_MS = 6000;
	const BOOT_MS = 900;
	/** Si l'animation de fermeture ne joue pas (onglet en arrière-plan), la fenêtre se ferme quand même. */
	const OFF_MS = 600;
	const GAP_PX = 8;
	/** En dessous, l'en-tête tient sur deux lignes : la fenêtre prend tout l'écran. */
	const FULL_WIDTH_PX = 1180;

	/**
	 * L'interface d'un service dans une fenêtre posée sous l'en-tête : le logo et l'heure restent visibles.
	 * @type {{ url: string, refused: string[], animated: boolean, onclose: () => void }}
	 */
	let { url, refused, animated, onclose } = $props();

	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();
	// L'adresse d'ouverture, reprise une fois : ensuite, c'est le champ qui la change.
	let current = $state((() => url)());
	let address = $state((() => url)());
	let loaded = $state(false);
	/** Change à chaque actualisation : l'iframe repart de zéro, et l'écran d'attente revient. */
	let attempt = $state(0);
	/** L'animation d'ouverture est finie : jusque-là, seul l'écran de connexion se montre. */
	let booted = $state(false);
	const shown = $derived(loaded && booted);
	let place = $state({ top: 0, bottom: 0, side: 0 });
	/** La fenêtre s'éteint comme un vieil écran, puis se ferme. */
	let closing = $state(false);
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let offTimer;

	const host = $derived(new URL(current).hostname);
	/** Le nom du service : le premier mot de son adresse, s'il en a un. */
	const name = $derived(/^[\d.]+$/.test(host) ? host : host.split('.')[0].toUpperCase());

	/** Mesure ce qu'il faut laisser visible : l'en-tête et le bandeau, en haut ou en bas selon la config. */
	function measure() {
		const head = document.querySelector('.head')?.getBoundingClientRect();
		const ticker = document.querySelector('.ticker')?.getBoundingClientRect();
		if (!head || innerWidth <= FULL_WIDTH_PX) {
			place = { top: 0, bottom: 0, side: 0 };
			return;
		}
		const low = head.top > innerHeight / 2;
		place = {
			top: Math.round((low ? (ticker?.bottom ?? 0) : head.bottom) + GAP_PX),
			bottom: Math.round(innerHeight - (low ? head.top : (ticker?.top ?? innerHeight)) + GAP_PX),
			side: Math.round(head.left)
		};
	}

	onMount(() => {
		measure();
		if (!animated || matchMedia('(prefers-reduced-motion: reduce)').matches) booted = true;
		dialog?.showModal();
		addEventListener('resize', measure);
		// Un onglet en arrière-plan ne joue pas l'animation : le service ne doit pas l'attendre indéfiniment.
		const boot = setTimeout(() => (booted = true), BOOT_MS);
		return () => {
			clearTimeout(boot);
			removeEventListener('resize', measure);
		};
	});

	$effect(() => {
		void [current, attempt];
		loaded = false;
		const timer = setTimeout(() => (loaded = true), REVEAL_MS);
		return () => clearTimeout(timer);
	});

	/** Ferme la fenêtre : extinction d'abord, si les animations sont permises. */
	function shutdown() {
		if (closing) return;
		if (!animated || matchMedia('(prefers-reduced-motion: reduce)').matches) {
			dialog?.close();
			return;
		}
		closing = true;
		offTimer = setTimeout(() => dialog?.close(), OFF_MS);
	}

	/** Le fond, autour de la fenêtre, referme aussi. @param {MouseEvent} event */
	function onclick(event) {
		if (event.target === dialog) shutdown();
	}

	/** @param {SubmitEvent} event */
	function go(event) {
		event.preventDefault();
		const target = normalizeAddress(address);
		if (!target) return;
		address = target;
		if (canFrame(target, location.protocol, refused)) {
			current = target;
			return;
		}
		// Ce que la page ne peut pas contenir part dans un onglet.
		open(target, '_blank', 'noopener');
		shutdown();
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	class="frame"
	class:full={!place.side}
	class:closing
	aria-label={t('Service {name}', { name })}
	style="--top:{place.top}px;--bottom:{place.bottom}px;--side:{place.side}px"
	{onclick}
	onclose={() => {
		clearTimeout(offTimer);
		onclose();
	}}
	oncancel={(event) => {
		// Échap : la même extinction qu'un clic sur FERMER.
		event.preventDefault();
		shutdown();
	}}
	onanimationend={(event) => {
		if (event.animationName.endsWith('frame-door')) booted = true;
		if (event.target === dialog && event.animationName.endsWith('frame-off')) dialog?.close();
	}}
>
	<div class="bar">
		<span class="cw-tag name">{name}</span>
		<form class="address" onsubmit={go}>
			<input
				class="font-mono"
				type="text"
				inputmode="url"
				autocomplete="off"
				spellcheck="false"
				aria-label={t('Adresse')}
				bind:value={address}
			/>
		</form>
		<div class="actions">
			<button
				type="button"
				class="cw-card-action refresh"
				title={t('Actualiser')}
				aria-label={t('Actualiser')}
				onclick={() => (attempt += 1)}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M20 12a8 8 0 0 1-14 5.3L4 15M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M4 20v-5h5" />
				</svg>
			</button>
			<a
				class="cw-card-action"
				href={current}
				target="_blank"
				rel="noopener noreferrer"
				title={t('Ouvrir dans un nouvel onglet (utile si le service refuse l’affichage intégré).')}
				onclick={shutdown}>{t('OUVRIR')} ↗</a
			>
			<!-- svelte-ignore a11y_autofocus -->
			<button type="button" class="cw-card-action" autofocus onclick={shutdown}
				>{t('FERMER')}</button
			>
		</div>
	</div>
	{#if animated && !booted}
		<!-- L'ouverture : quatre équerres gagnent les coins, puis deux volets s'écartent. -->
		<div class="deploy" aria-hidden="true">
			<span class="door top"></span>
			<span class="door bottom"></span>
			<span class="corner tl"></span>
			<span class="corner tr"></span>
			<span class="corner bl"></span>
			<span class="corner br"></span>
		</div>
	{/if}
	{#if closing}<span class="beam" aria-hidden="true"></span>{/if}
	<div class="view">
		{#if !shown}
			<!-- L'écran d'attente : il tient la place du service pendant l'allumage et le chargement. -->
			<div class="waiting" class:moving={animated}>
				<p class="loading font-mono" role="status">
					{t('CONNEXION')} // {name}<span class="cursor" aria-hidden="true">_</span>
				</p>
			</div>
		{/if}
		{#key `${current}|${attempt}`}
			<iframe
				class:shown
				title={t('Interface de {name}', { name })}
				src={current}
				referrerpolicy="no-referrer"
				allow="fullscreen; clipboard-read; clipboard-write"
				onload={() => (loaded = true)}
			></iframe>
		{/key}
	</div>
</dialog>

<style>
	.frame {
		position: fixed;
		inset: var(--top) var(--side) var(--bottom);
		width: auto;
		max-width: none;
		height: auto;
		max-height: none;
		margin: 0;
		padding: 0;
		overflow: hidden;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
	}
	.frame[open] {
		display: flex;
		flex-direction: column;
	}
	.frame.full {
		border: 0;
	}
	/* Le voile s'arrête à l'en-tête et au bandeau : ils restent lisibles derrière la fenêtre. */
	.frame::backdrop {
		background: linear-gradient(
			to bottom,
			transparent var(--top, 0),
			rgb(0 0 0 / 0.72) var(--top, 0),
			rgb(0 0 0 / 0.72) calc(100% - var(--bottom, 0px)),
			transparent calc(100% - var(--bottom, 0px))
		);
	}
	/* L'extinction d'un tube cathodique : l'image s'écrase en une ligne lumineuse, puis en un point
	   qui s'éteint. Transformations et opacité seules, comme l'ouverture. */
	.frame.closing {
		pointer-events: none;
		animation: frame-off 0.46s both;
	}
	.frame.closing::backdrop {
		animation: frame-veil 0.46s ease-in both;
	}
	@keyframes frame-off {
		0% {
			transform: none;
			animation-timing-function: cubic-bezier(0.7, 0, 0.84, 0);
		}
		45% {
			transform: scale(1, 0.004);
			animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
		}
		80% {
			transform: scale(0.004, 0.004);
			opacity: 1;
		}
		100% {
			transform: scale(0.004, 0.004);
			opacity: 0;
		}
	}
	@keyframes frame-veil {
		to {
			opacity: 0;
		}
	}
	/* Le faisceau : tout l'écran blanchit pendant qu'il s'écrase, comme le phosphore qui sature. */
	.beam {
		position: absolute;
		inset: 0;
		z-index: 3;
		background: color-mix(in srgb, var(--acc) 35%, #fff);
		pointer-events: none;
		animation: frame-beam 0.46s both;
	}
	@keyframes frame-beam {
		0% {
			opacity: 0;
		}
		40% {
			opacity: 1;
		}
		100% {
			opacity: 1;
		}
	}
	/* L'ouverture n'anime que des transformations et l'opacité : la carte graphique s'en charge seule. */
	.deploy {
		position: absolute;
		inset: 0;
		z-index: 2;
		overflow: hidden;
		pointer-events: none;
		animation: frame-fade 0.12s ease-out both;
	}
	@keyframes frame-fade {
		from {
			opacity: 0;
		}
	}
	.door {
		position: absolute;
		left: 0;
		right: 0;
		height: 50%;
		background: #08080c;
		will-change: transform;
		animation: frame-door 0.46s cubic-bezier(0.76, 0, 0.24, 1) 0.2s both;
	}
	.door.top {
		--to: -101%;
		top: 0;
		border-bottom: 1px solid var(--acc);
		box-shadow: var(--no-glow, 0 0 calc(1rem * var(--glow)) var(--acc));
	}
	.door.bottom {
		--to: 101%;
		bottom: 0;
		border-top: 1px solid var(--acc);
		box-shadow: var(--no-glow, 0 0 calc(1rem * var(--glow)) var(--acc));
	}
	@keyframes frame-door {
		to {
			transform: translateY(var(--to));
		}
	}
	.corner {
		position: absolute;
		z-index: 1;
		width: 1.6rem;
		height: 1.6rem;
		border: 0 solid var(--acc);
		will-change: transform, opacity;
		animation: frame-corner 0.62s cubic-bezier(0.16, 1, 0.3, 1) both;
	}
	.corner.tl {
		--x: 34vw;
		--y: 30vh;
		top: 0.4rem;
		left: 0.4rem;
		border-width: 2px 0 0 2px;
	}
	.corner.tr {
		--x: -34vw;
		--y: 30vh;
		top: 0.4rem;
		right: 0.4rem;
		border-width: 2px 2px 0 0;
	}
	.corner.bl {
		--x: 34vw;
		--y: -30vh;
		bottom: 0.4rem;
		left: 0.4rem;
		border-width: 0 0 2px 2px;
	}
	.corner.br {
		--x: -34vw;
		--y: -30vh;
		bottom: 0.4rem;
		right: 0.4rem;
		border-width: 0 2px 2px 0;
	}
	@keyframes frame-corner {
		0% {
			opacity: 0;
			transform: translate(var(--x), var(--y));
		}
		20% {
			opacity: 1;
		}
		80% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: none;
		}
	}
	.bar {
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 3rem;
		padding: 0.4rem 0.6rem;
	}
	.name {
		flex: none;
	}
	.address {
		flex: 1;
		min-width: 0;
	}
	input {
		display: block;
		width: 100%;
		min-height: var(--tag-h);
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.75rem;
	}
	input:focus-visible {
		outline: 1px solid var(--acc);
		outline-offset: -1px;
	}
	.actions {
		flex: none;
		display: flex;
		gap: 0.3rem;
	}
	.actions a {
		text-decoration: none;
	}
	.refresh {
		padding-inline: 0.75rem;
	}
	.refresh svg {
		width: 0.9rem;
		height: 0.9rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.2;
		stroke-linecap: square;
	}
	.view {
		position: relative;
		flex: 1;
		min-height: 0;
		background: #000;
	}
	.waiting {
		position: absolute;
		inset: 0;
		overflow: hidden;
		background:
			linear-gradient(color-mix(in srgb, var(--acc) 7%, transparent) 1px, transparent 1px) 0 0 /
				100% 2rem,
			linear-gradient(90deg, color-mix(in srgb, var(--acc) 7%, transparent) 1px, transparent 1px) 0
				0 / 2rem 100%;
	}
	.loading {
		position: absolute;
		inset: 50% 0 auto;
		margin: 0;
		color: var(--acc);
		font-size: 0.85rem;
		letter-spacing: 0.2em;
		text-align: center;
	}
	.moving .cursor {
		animation: frame-cursor 0.8s steps(1) infinite;
	}
	@keyframes frame-cursor {
		50% {
			opacity: 0;
		}
	}
	iframe {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		border: 0;
		opacity: 0;
		transition: opacity 0.2s;
	}
	iframe.shown {
		opacity: 1;
	}
	/* Sur téléphone, le nom laisse la place à l'adresse et aux commandes. */
	@media (max-width: 640px) {
		.name {
			display: none;
		}
	}
	@media (pointer: coarse) {
		.refresh {
			min-width: 44px;
		}
		input {
			min-height: 44px;
			font-size: 1rem;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.moving .cursor {
			animation: none;
		}
		iframe {
			transition: none;
		}
	}
</style>
