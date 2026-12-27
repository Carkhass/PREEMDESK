<script>
	import { onMount } from 'svelte';
	import { canFrame, normalizeAddress } from '#lib/frame.js';
	import { playUi } from '#lib/fx/ui-sound.js';
	import { t } from '#lib/i18n/t.js';

	/** Sans réponse de l'iframe après ce délai, on montre quand même ce qu'elle affiche. */
	const REVEAL_MS = 6000;
	const BOOT_MS = 650;
	/** Si l'animation d'extinction CRT ne joue pas (onglet en arrière-plan), on ferme quand même. */
	const OFF_MS = 600;
	const GAP_PX = 8;
	/** En dessous, l'en-tête tient sur deux lignes : la fenêtre prend tout l'écran. */
	const FULL_WIDTH_PX = 1180;

	/**
	 * @typedef {{ id: number, url: string, name: string, attempt: number, loaded: boolean }} FrameTab
	 */

	/**
	 * Navigateur intégré multi-onglets, posé sous l'en-tête : le logo, l'heure et le bandeau restent
	 * visibles. Réduire masque la fenêtre sans détruire les iframes : on revient exactement où on était.
	 * @type {{
	 *   tabs: FrameTab[],
	 *   activeId: number | null,
	 *   open: boolean,
	 *   refused: string[],
	 *   animated: boolean,
	 *   onselect: (id: number) => void,
	 *   onnavigate: (id: number, url: string) => void,
	 *   onrefresh: (id: number) => void,
	 *   onloaded: (id: number) => void,
	 *   onclosetab: (id: number) => void,
	 *   onminimize: () => void,
	 *   oncloseall: () => void
	 * }}
	 */
	let {
		tabs,
		activeId,
		open,
		refused,
		animated,
		onselect,
		onnavigate,
		onrefresh,
		onloaded,
		onclosetab,
		onminimize,
		oncloseall
	} = $props();

	const active = $derived(tabs.find((tab) => tab.id === activeId) ?? tabs[0] ?? null);
	let address = $state('');
	let booted = $state(false);
	let place = $state({ top: 0, bottom: 0, side: 0 });
	/** @type {HTMLElement | undefined} */
	let frameEl = $state();
	/** Reste `true` pendant l'animation de réduction vers le dock, puis passe `false`. */
	let visible = $state((() => open)());
	let prevOpen = (() => open)();
	/** @type {Animation | null} */
	let motion = null;
	/** Extinction tube cathodique en cours avant destruction complète de la fenêtre. */
	let closing = $state(false);
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let offTimer;
	/** @type {(() => void) | null} */
	let pendingClose = null;

	/** Joue l'animation CRT-off avant d'exécuter la fermeture définitive. @param {() => void} finish */
	function shutdown(finish) {
		if (closing) return;
		const reduced =
			!animated ||
			(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
		if (reduced || !open) {
			finish();
			return;
		}
		motion?.cancel();
		motion = null;
		closing = true;
		pendingClose = finish;
		offTimer = setTimeout(completeClose, OFF_MS);
	}

	function completeClose() {
		clearTimeout(offTimer);
		offTimer = undefined;
		const finish = pendingClose;
		pendingClose = null;
		closing = false;
		finish?.();
	}

	/**
	 * Calcule le décalage (dx, dy) entre le centre de la fenêtre et la pastille correspondante
	 * dans le dock en bas à droite, pour y faire « couler » (ou en sortir) la fenêtre.
	 */
	function dockDelta() {
		if (!frameEl) return { dx: 0, dy: 0 };
		const box = frameEl.getBoundingClientRect();
		const target =
			(active && document.querySelector(`[data-dock-tab="${active.id}"]`)) ||
			document.querySelector('.frame-dock');
		const dst = target?.getBoundingClientRect();
		const toX = dst ? dst.left + dst.width / 2 : innerWidth - 90;
		const toY = dst ? dst.top + dst.height / 2 : innerHeight - 20;
		return {
			dx: Math.round(toX - (box.left + box.width / 2)),
			dy: Math.round(toY - (box.top + box.height / 2))
		};
	}

	$effect(() => {
		const next = open;
		if (next === prevOpen) return;
		prevOpen = next;
		motion?.cancel();
		motion = null;
		const reduced =
			!animated ||
			(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
		if (next) {
			measure();
			visible = true;
			if (reduced || !frameEl) return;
			const { dx, dy } = dockDelta();
			motion = frameEl.animate(
				[
					{ transform: `translate(${dx}px, ${dy}px) scale(0.08, 0.05)`, opacity: 0.12 },
					{ transform: 'translate(0, 0) scale(1)', opacity: 1 }
				],
				{ duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
			);
			motion.onfinish = () => (motion = null);
		} else {
			if (reduced || !frameEl) {
				visible = false;
				return;
			}
			const { dx, dy } = dockDelta();
			motion = frameEl.animate(
				[
					{ transform: 'translate(0, 0) scale(1)', opacity: 1 },
					{ transform: `translate(${dx}px, ${dy}px) scale(0.08, 0.05)`, opacity: 0 }
				],
				{ duration: 260, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' }
			);
			motion.onfinish = () => {
				visible = false;
				motion = null;
			};
		}
	});

	/** Sync le champ d'adresse dès qu'on change d'onglet ou d'URL. */
	$effect(() => {
		if (active) address = active.url;
	});

	/** Sécurité : si une iframe ne déclenche jamais `onload`, elle se révèle quand même. */
	$effect(() => {
		const tab = active;
		if (!tab || tab.loaded) return;
		const id = tab.id;
		const timer = setTimeout(() => onloaded(id), REVEAL_MS);
		return () => clearTimeout(timer);
	});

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
		addEventListener('resize', measure);
		const boot = setTimeout(() => (booted = true), BOOT_MS);
		return () => {
			clearTimeout(boot);
			clearTimeout(offTimer);
			removeEventListener('resize', measure);
		};
	});

	$effect(() => {
		if (open) measure();
	});

	/** @param {KeyboardEvent} event */
	function onkeydown(event) {
		if (open && event.key === 'Escape') {
			event.preventDefault();
			onminimize();
		}
	}

	/** @param {SubmitEvent} event */
	function go(event) {
		event.preventDefault();
		if (!active) return;
		const target = normalizeAddress(address);
		if (!target) return;
		address = target;
		if (canFrame(target, location.protocol, refused)) {
			onnavigate(active.id, target);
			return;
		}
		// Ce que la page ne peut pas contenir part dans un onglet du navigateur.
		window.open(target, '_blank', 'noopener');
	}
</script>

<svelte:window {onkeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
	class="veil"
	class:minimized={!visible}
	class:leaving={!open && visible}
	class:closing
	style="--top:{place.top}px;--bottom:{place.bottom}px;--side:{place.side}px"
	onclick={(event) => {
		if (event.target === event.currentTarget && !closing) onminimize();
	}}
>
	<div
		bind:this={frameEl}
		class="frame"
		class:full={!place.side}
		class:closing
		role="dialog"
		aria-modal={open ? 'true' : undefined}
		aria-hidden={!open ? 'true' : undefined}
		aria-label={active ? t('Service {name}', { name: active.name }) : t('Navigateur intégré')}
		onanimationend={(event) => {
			if (event.target === frameEl && event.animationName.endsWith('frame-off')) completeClose();
		}}
	>
		<!-- Barre d'onglets : passer d'un service à l'autre sans rien recharger. -->
		<div class="tabstrip font-mono" role="tablist" aria-label={t('Onglets ouverts')}>
			<div class="tabs cw-chain">
				{#each tabs as tab (tab.id)}
					{@const isCurrent = active?.id === tab.id}
					<div class="tab cw-chain-item" class:active={isCurrent}>
						<button
							type="button"
							role="tab"
							class="tab-go"
							aria-selected={isCurrent}
							onclick={() => {
								if (!isCurrent) playUi('tab');
								onselect(tab.id);
							}}
						>
							<span class="dot" class:ready={tab.loaded} aria-hidden="true"></span>
							<span class="tab-label">{tab.name}</span>
						</button>
						<button
							type="button"
							class="tab-x"
							title={t('Fermer {name}', { name: tab.name })}
							aria-label={t('Fermer {name}', { name: tab.name })}
							onclick={() => {
								if (tabs.length <= 1) shutdown(() => onclosetab(tab.id));
								else onclosetab(tab.id);
							}}>✕</button
						>
					</div>
				{/each}
			</div>
			<div class="win-actions">
				<button
					type="button"
					class="cw-card-action"
					title={t('Réduire le navigateur (les onglets restent ouverts en bas à droite)')}
					onclick={onminimize}>— {t('frame.minimize')}</button
				>
				<button
					type="button"
					class="cw-card-action"
					title={t('Fermer tous les onglets')}
					onclick={() => shutdown(oncloseall)}>{t('FERMER')}</button
				>
			</div>
		</div>

		{#if active}
			<div class="bar">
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
						onclick={() => {
							playUi('tick');
							onrefresh(active.id);
						}}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path
								d="M20 12a8 8 0 0 1-14 5.3L4 15M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M4 20v-5h5"
							/>
						</svg>
					</button>
					<a
						class="cw-card-action"
						href={active.url}
						target="_blank"
						rel="noopener noreferrer"
						title={t(
							'Ouvrir dans un nouvel onglet (utile si le service refuse l’affichage intégré).'
						)}>{t('OUVRIR')} ↗</a
					>
				</div>
			</div>
		{/if}

		{#if animated && !booted && open}
			<div class="deploy" aria-hidden="true">
				<span class="door top"></span>
				<span class="door bottom"></span>
				<span class="corner tl"></span>
				<span class="corner tr"></span>
				<span class="corner bl"></span>
				<span class="corner br"></span>
			</div>
		{/if}

		{#if closing}
			<div class="beam" aria-hidden="true"></div>
		{/if}
		<div class="view">
			{#if active && !(active.loaded && booted)}
				<div class="waiting" class:moving={animated}>
					<p class="loading font-mono" role="status">
						{t('CONNEXION')}//{active.name}<span class="cursor" aria-hidden="true">_</span>
					</p>
				</div>
			{/if}
			{#each tabs as tab (tab.id)}
				{@const isCurrent = active?.id === tab.id}
				{#key `${tab.url}|${tab.attempt}`}
					<iframe
						class:shown={isCurrent && tab.loaded && booted}
						class:behind={!isCurrent}
						title={t('Interface de {name}', { name: tab.name })}
						src={tab.url}
						referrerpolicy="no-referrer"
						allow="fullscreen; clipboard-read; clipboard-write"
						onload={() => onloaded(tab.id)}
					></iframe>
				{/key}
			{/each}
		</div>
	</div>
</div>

<style>
	.veil {
		position: fixed;
		inset: 0;
		z-index: 35;
		background: linear-gradient(
			to bottom,
			transparent var(--top, 0),
			rgb(0 0 0 / 0.72) var(--top, 0),
			rgb(0 0 0 / 0.72) calc(100% - var(--bottom, 0px)),
			transparent calc(100% - var(--bottom, 0px))
		);
		transition: opacity 0.18s ease-out;
	}
	/* Réduit : invisible et hors interaction, mais toutes les iframes restent vivantes en mémoire. */
	.veil.minimized {
		visibility: hidden;
		opacity: 0;
		pointer-events: none;
	}
	.veil.leaving {
		background: transparent;
		pointer-events: none;
	}
	.veil.closing {
		pointer-events: none;
		animation: frame-veil 0.46s ease-in both;
	}
	.frame {
		position: fixed;
		inset: var(--top) var(--side) var(--bottom);
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
		box-shadow: 0 0 28px rgb(0 0 0 / 0.85);
		will-change: transform, opacity;
	}
	/* L'extinction d'un tube cathodique : l'image s'écrase en une ligne lumineuse, puis en un point qui s'éteint. */
	.frame.closing {
		pointer-events: none;
		animation: frame-off 0.46s both;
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
			background: transparent;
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
	.frame.full {
		border: 0;
	}
	.tabstrip {
		flex: none;
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.35rem 0.55rem;
		border-bottom: 1px solid var(--color-line);
		background: #05060a;
		min-height: 2.4rem;
	}
	.tabs {
		display: flex;
		align-items: center;
		flex: 1;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.tabs::-webkit-scrollbar {
		display: none;
	}
	.tab {
		display: inline-flex;
		align-items: center;
		max-width: 15rem;
		padding: 0 0.55rem 0 0.7rem;
		min-height: 1.85rem;
		background: rgb(255 255 255 / 0.1);
		color: var(--color-ink);
	}
	.tab:hover {
		background: rgb(255 255 255 / 0.18);
		color: var(--color-bright);
	}
	.tab.active {
		background: var(--acc-fill);
		color: #000;
	}
	.tab-go {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.28rem 0.3rem;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		cursor: pointer;
		min-width: 0;
	}
	.tab-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dot {
		flex: none;
		width: 0.42rem;
		height: 0.42rem;
		border-radius: 999px;
		background: var(--color-warn);
	}
	.dot.ready {
		background: var(--color-green);
	}
	.tab.active .dot {
		background: #000;
		opacity: 0.65;
	}
	.tab-x {
		padding: 0.2rem 0.3rem 0.2rem 0.15rem;
		border: 0;
		background: transparent;
		color: inherit;
		font-size: 0.7rem;
		opacity: 0.65;
		cursor: pointer;
	}
	.tab-x:hover {
		opacity: 1;
	}
	.win-actions {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		flex: none;
	}
	.bar {
		flex: none;
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.35rem;
		padding: 0.35rem 0.55rem;
		border-bottom: 1px solid var(--color-line);
		background: #000;
		font-size: var(--text-micro);
	}
	.address {
		flex: 1;
		display: flex;
		align-items: center;
		min-width: 0;
	}
	.address input {
		width: 100%;
		min-height: 1.7rem;
		padding: 0.2rem 0.5rem;
		border: 1px solid transparent;
		background: rgb(255 255 255 / 0.05);
		color: var(--color-bright);
		font-size: 0.75rem;
	}
	.address input:focus {
		outline: none;
		border-color: var(--sec);
		background: #000;
	}
	.actions {
		display: flex;
		gap: 0.35rem;
		flex: none;
	}
	.refresh {
		display: inline-grid;
		place-items: center;
		padding-inline: 0.45rem;
	}
	.refresh svg {
		width: 0.9rem;
		height: 0.9rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.9;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.view {
		position: relative;
		flex: 1;
		min-height: 0;
		background: #050508;
	}
	.waiting {
		position: absolute;
		inset: 0;
		z-index: 2;
		display: grid;
		place-items: center;
		background: #050508;
	}
	.loading {
		margin: 0;
		color: var(--acc);
		letter-spacing: 0.16em;
		font-size: 0.85rem;
	}
	.cursor {
		display: inline-block;
		margin-left: 0.15rem;
		animation: blink 0.8s steps(2, start) infinite;
	}
	@keyframes blink {
		to {
			opacity: 0;
		}
	}
	iframe {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		background: #050508;
		opacity: 0;
		transition: opacity 0.2s ease-out;
	}
	iframe.shown {
		opacity: 1;
		z-index: 1;
	}
	iframe.behind {
		visibility: hidden;
		opacity: 0;
		pointer-events: none;
		z-index: 0;
	}
	.deploy {
		position: absolute;
		inset: 0;
		z-index: 5;
		pointer-events: none;
		overflow: hidden;
	}
	.door {
		position: absolute;
		left: 0;
		right: 0;
		height: 50%;
		background: #050508;
		animation: frame-door 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.14s forwards;
	}
	.door.top {
		top: 0;
		border-bottom: 1px solid var(--acc);
	}
	.door.bottom {
		bottom: 0;
		border-top: 1px solid var(--acc);
		--dir: 1;
	}
	@keyframes frame-door {
		to {
			transform: translateY(calc(var(--dir, -1) * 100%));
		}
	}
	.corner {
		position: absolute;
		width: 1.2rem;
		height: 1.2rem;
		border-color: var(--sec);
		border-style: solid;
		border-width: 0;
	}
	.corner.tl {
		top: 0.6rem;
		left: 0.6rem;
		border-top-width: 2px;
		border-left-width: 2px;
	}
	.corner.tr {
		top: 0.6rem;
		right: 0.6rem;
		border-top-width: 2px;
		border-right-width: 2px;
	}
	.corner.bl {
		bottom: 0.6rem;
		left: 0.6rem;
		border-bottom-width: 2px;
		border-left-width: 2px;
	}
	.corner.br {
		bottom: 0.6rem;
		right: 0.6rem;
		border-bottom-width: 2px;
		border-right-width: 2px;
	}
</style>
