<script>
	import BrandBadge from './BrandBadge.svelte';
	import { onMount } from 'svelte';
	import { decode } from '#lib/fx/decode.js';

	/**
	 * @type {{
	 *   title: string,
	 *   brand: string | null,
	 *   host: string,
	 *   version: string,
	 *   demoLabel: string | null,
	 *   artifacts: number,
	 *   logoGlitch: number,
	 *   titleSeconds?: number,
	 *   badgeSeconds?: number,
	 *   decodeMs?: number,
	 *   animations: boolean,
	 *   query: string,
	 *   searchCount: number | null,
	 *   onsearch: () => void,
	 *   onedit?: () => void,
	 *   editing?: boolean,
	 *   nav?: import('svelte').Snippet,
	 *   identityWidth?: number,
	 *   places?: { desks?: number | null, tools?: number | null } | null,
	 *   snapLines?: () => number[],
	 *   onplace?: (chain: 'desks' | 'tools', value: number | null) => void
	 * }}
	 */
	let {
		title,
		brand,
		host,
		version,
		demoLabel,
		artifacts,
		logoGlitch,
		titleSeconds = 12,
		badgeSeconds = 4,
		decodeMs = 900,
		animations,
		query = $bindable(),
		searchCount,
		onsearch,
		onedit,
		editing = false,
		nav,
		identityWidth = 0,
		places = null,
		snapLines = () => [],
		onplace
	} = $props();

	/** Un levier aimanté se colle à un repère à moins de 12 px. */
	const SNAP_PX = 12;
	/** Au clavier, sans repère de ce côté, un levier avance de 16 px. */
	const STEP_PX = 16;

	/** @type {HTMLElement | undefined} */
	let head = $state();
	/** @type {HTMLElement | undefined} */
	let identityBox = $state();
	/** @type {HTMLElement | undefined} */
	let desksSlot = $state();
	/** @type {HTMLElement | undefined} */
	let toolsSlot = $state();
	/** @type {HTMLElement | undefined} */
	let clockBox = $state();
	/** @type {HTMLElement | undefined} */
	let demoBox = $state();
	let wideScreen = $state(false);
	/** Marges qui posent les chaînes à leur place ; `null` pour les outils : à droite, comme avant. */
	let margins = $state({ desks: 0, tools: /** @type {number | null} */ (null) });

	/**
	 * Pose les deux chaînes là où elles ont été réglées, sans qu'elles passent sur le logo, l'une sur
	 * l'autre, ni sur l'horloge.
	 */
	function place() {
		if (!head || !identityBox || !desksSlot || !toolsSlot || !clockBox || !wideScreen) {
			margins = { desks: 0, tools: null };
			return;
		}
		const box = head.getBoundingClientRect();
		const scale = box.width / head.offsetWidth || 1;
		const width = head.offsetWidth;
		const gap = parseFloat(getComputedStyle(head).columnGap) || 0;
		const identityRight = (identityBox.getBoundingClientRect().right - box.left) / scale;
		const desksNatural = identityRight + gap;
		const demo = demoBox ? demoBox.offsetWidth + gap : 0;
		const toolsMax = width - clockBox.offsetWidth - gap - toolsSlot.offsetWidth - 1;
		const desksMax = Math.max(desksNatural, toolsMax - gap - demo - desksSlot.offsetWidth);
		const wantedDesks = typeof places?.desks === 'number' ? places.desks * width : desksNatural;
		const desksLeft = Math.min(desksMax, Math.max(desksNatural, wantedDesks));
		const cursor = desksLeft + desksSlot.offsetWidth + gap + demo;
		const toolsLeft =
			typeof places?.tools === 'number'
				? Math.min(Math.max(cursor, toolsMax), Math.max(cursor, places.tools * width))
				: null;
		margins = {
			desks: Math.round(desksLeft - desksNatural),
			tools: toolsLeft === null ? null : Math.round(toolsLeft - cursor)
		};
	}

	$effect(() => {
		// Ce qui déplace les chaînes : leur place réglée, la largeur du logo, le mode édition.
		void [places?.desks, places?.tools, identityWidth, editing, wideScreen];
		place();
	});

	onMount(() => {
		const query = matchMedia('(min-width: 1181px)');
		const sync = () => {
			wideScreen = query.matches;
			place();
		};
		sync();
		query.addEventListener('change', sync);
		const observer = new ResizeObserver(() => place());
		if (head) observer.observe(head);
		return () => {
			query.removeEventListener('change', sync);
			observer.disconnect();
		};
	});

	/**
	 * Les repères où un levier s'aimante, en pixels depuis le bord gauche de l'en-tête.
	 */
	function snapsInHead() {
		if (!head) return [];
		const box = head.getBoundingClientRect();
		const scale = box.width / head.offsetWidth || 1;
		return snapLines().map((x) => (x - box.left) / scale);
	}

	/**
	 * Le bord gauche ou droit d'une chaîne qui tombe près d'un repère s'y colle.
	 * @param {number} left
	 * @param {number} width
	 * @param {number[]} snaps
	 */
	function snapLeft(left, width, snaps) {
		for (const line of snaps) {
			if (Math.abs(left - line) <= SNAP_PX) return line;
			if (Math.abs(left + width - line) <= SNAP_PX) return line - width;
		}
		return left;
	}

	/**
	 * Tire une chaîne par son levier, de gauche à droite.
	 * @param {PointerEvent} event
	 * @param {'desks' | 'tools'} chain
	 */
	function dragChain(event, chain) {
		const slot = chain === 'desks' ? desksSlot : toolsSlot;
		if (!head || !slot || !onplace) return;
		event.preventDefault();
		const box = head.getBoundingClientRect();
		const scale = box.width / head.offsetWidth || 1;
		const grab = (event.clientX - slot.getBoundingClientRect().left) / scale;
		const width = head.offsetWidth;
		const snaps = snapsInHead();
		const chainWidth = slot.offsetWidth;
		const move = (/** @type {PointerEvent} */ moved) => {
			const left = snapLeft((moved.clientX - box.left) / scale - grab, chainWidth, snaps);
			onplace?.(chain, Math.round((Math.max(0, left) / width) * 1000) / 1000);
		};
		const stop = () => {
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', stop);
			removeEventListener('pointercancel', stop);
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', stop);
		addEventListener('pointercancel', stop);
	}

	/**
	 * Au clavier : d'un repère au suivant, Suppr pour la place automatique.
	 * @param {KeyboardEvent} event
	 * @param {'desks' | 'tools'} chain
	 */
	function keyChain(event, chain) {
		const slot = chain === 'desks' ? desksSlot : toolsSlot;
		if (!head || !slot || !onplace) return;
		if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			onplace(chain, null);
			return;
		}
		const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
		if (!step) return;
		event.preventDefault();
		const box = head.getBoundingClientRect();
		const scale = box.width / head.offsetWidth || 1;
		const left = (slot.getBoundingClientRect().left - box.left) / scale;
		const snaps = snapsInHead().sort((a, b) => a - b);
		const next =
			step > 0
				? (snaps.find((line) => line > left + 1) ?? left + STEP_PX)
				: ([...snaps].reverse().find((line) => line < left - 1) ?? left - STEP_PX);
		onplace(chain, Math.round((Math.max(0, next) / head.offsetWidth) * 1000) / 1000);
	}

	// Le logo et le titre occupent la première colonne : les desks démarrent au bord de la deuxième.
	const identityStyle = $derived(identityWidth ? `flex:none;width:${identityWidth}px` : undefined);

	const GLYPHS = '!<>-_/[]{}=+*^?#01ABCDEFXYZ';
	const COLORS = ['var(--acc)', 'var(--sec)', 'var(--color-pink)', 'var(--color-cyan)'];
	const BIT_MS = 170;

	/** @type {{ id: number, x: number, y: number, color: string, text: string, width: number }[]} */
	let bits = $state([]);

	// Quelques traits et symboles au hasard, à un rythme imprévisible, autour du logo.
	$effect(() => {
		const level = artifacts;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!animations || reduced || level <= 0) return;

		let next = 0;
		/** @type {ReturnType<typeof setTimeout>} */
		let timer;
		const pause = () => (Math.random() + 0.25) * (6000 * (1 - level / 100) + 300);

		function burst() {
			const count = 1 + Math.floor(Math.random() * 3);
			const fresh = Array.from({ length: count }, () => {
				const isBar = Math.random() < 0.4;
				return {
					id: next++,
					x: Math.random() * 100,
					y: Math.random() * 3.6 - 0.6,
					color: COLORS[Math.floor(Math.random() * COLORS.length)],
					text: isBar ? '' : GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
					width: isBar ? 1 + Math.random() * 3 : 0
				};
			});
			bits = [...bits, ...fresh];
			setTimeout(() => {
				bits = bits.filter((bit) => !fresh.some((f) => f.id === bit.id));
			}, BIT_MS);
			timer = setTimeout(burst, pause());
		}
		timer = setTimeout(burst, pause());
		return () => {
			clearTimeout(timer);
			bits = [];
		};
	});

	const GLITCH_MS = 420;
	/** @type {HTMLElement | undefined} */
	let logoBlock = $state();

	// Rafales à intervalles irréguliers : environ toutes les 4,6 s au niveau 50.
	$effect(() => {
		const level = logoGlitch;
		const block = logoBlock;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!block || !animations || reduced || level <= 0) return;

		/** @type {ReturnType<typeof setTimeout>} */
		let timer;
		function schedule() {
			timer = setTimeout(
				() => {
					block?.classList.add('burst');
					setTimeout(() => block?.classList.remove('burst'), GLITCH_MS);
					schedule();
				},
				(230000 / level) * (0.6 + Math.random() * 0.8)
			);
		}
		schedule();
		return () => clearTimeout(timer);
	});

	/** @type {string | null} */
	let decoded = $state(null);
	const logo = $derived(decoded ?? title);
	/** @type {string | null} */
	let clock = $state(null);
	let date = $state('');

	/** La face affichée : le titre de l'utilisateur ou le logo, à la même place. */
	let face = $state(/** @type {'title' | 'logo'} */ ('title'));
	/** Le changement de face tombe au cœur de la coupure, quand le bloc est le plus déchiré. */
	const SWAP_AT_MS = 190;

	// Le titre et le logo se relaient : le titre reste plus longtemps, c'est le nom de l'utilisateur.
	// Une coupure de signal fait le relais (sans glitchs, un simple changement), et le titre se
	// décode à chaque retour. Sans animation, ou sans durée pour le badge, le titre reste seul.
	$effect(() => {
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const block = logoBlock;
		if (!animations || reduced || !block) return;
		const text = title;
		const tear = logoGlitch > 0;
		const titleMs = titleSeconds * 1000;
		const logoMs = badgeSeconds * 1000;
		// Les retours du titre se décodent un peu plus vite que sa première apparition.
		const decodeFor = (/** @type {number} */ ms) =>
			ms > 0 ? decode(text, ms, (value) => (decoded = value)) : () => {};
		let stop = decodeFor(decodeMs);
		// Chaque minuteur quitte l'ensemble en se déclenchant : la boucle tourne des jours sans rien accumuler.
		/** @type {Set<ReturnType<typeof setTimeout>>} */
		const timers = new Set();
		const later = (/** @type {() => void} */ fn, /** @type {number} */ ms) => {
			const id = setTimeout(() => {
				timers.delete(id);
				fn();
			}, ms);
			timers.add(id);
		};

		/** @param {'title' | 'logo'} next */
		function swap(next) {
			const show = () => {
				face = next;
				if (next === 'title') {
					stop();
					stop = decodeFor(Math.round(decodeMs * 0.78));
				}
			};
			if (tear) {
				block?.classList.add('burst');
				later(show, SWAP_AT_MS);
				later(() => block?.classList.remove('burst'), GLITCH_MS);
			} else {
				show();
			}
			later(() => swap(next === 'title' ? 'logo' : 'title'), next === 'title' ? titleMs : logoMs);
		}
		if (logoMs > 0) later(() => swap('logo'), titleMs);

		return () => {
			timers.forEach(clearTimeout);
			timers.clear();
			stop();
			decoded = null;
			face = 'title';
			block.classList.remove('burst');
		};
	});

	/** @type {HTMLInputElement | undefined} */
	let searchInput = $state();

	/**
	 * `/` ou Ctrl+K ouvrent la recherche, comme dans un terminal ou un éditeur. `/` ne compte pas quand
	 * on écrit déjà ailleurs : ce serait voler un caractère.
	 * @param {KeyboardEvent} event
	 */
	function jackIn(event) {
		const target = /** @type {HTMLElement | null} */ (event.target);
		const typing =
			!!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
		const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;
		const commandK = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey);
		if ((slash && !typing) || commandK) {
			event.preventDefault();
			searchInput?.focus();
		}
	}

	onMount(() => {
		const tick = () => {
			const now = new Date();
			clock = now.toLocaleTimeString('fr-FR');
			const offset = -now.getTimezoneOffset() / 60;
			const day = now.toLocaleDateString('fr-FR', {
				weekday: 'short',
				day: '2-digit',
				month: 'short',
				year: 'numeric'
			});
			date = `${day} · UTC${offset >= 0 ? '+' : ''}${offset}`;
		};
		tick();
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	});
</script>

<svelte:window onkeydown={jackIn} />

{#snippet lever(/** @type {'desks' | 'tools'} */ chain, /** @type {string} */ what)}
	{#if editing && onplace}
		<button
			type="button"
			class="lever cw-chain-item"
			title="Tirer pour déplacer {what}"
			aria-label="Déplacer {what}. Flèches : d'un repère de colonne à l'autre ; Suppr : place automatique."
			onpointerdown={(event) => dragChain(event, chain)}
			onkeydown={(event) => keyChain(event, chain)}>⇔</button
		>
	{/if}
{/snippet}

<header class="head flex flex-wrap items-center gap-x-4 gap-y-3" bind:this={head}>
	<div class="identity relative" style={identityStyle} bind:this={identityBox}>
		<!-- Les deux faces occupent la même case : la plus large donne sa taille, rien ne bouge au relais. -->
		<div class="logo-glitch slot" bind:this={logoBlock}>
			<div class="face logo-face" class:off={face !== 'logo'} aria-hidden="true">
				{#if brand}
					<img class="brand" src={brand} alt="" />
				{:else}
					<BrandBadge />
				{/if}
			</div>
			<div class="face title-face min-w-0" class:off={face !== 'title'}>
				<h1
					class="cw-fill-text title m-0 text-[2.2rem] leading-none font-bold tracking-[.16em]"
					aria-label={title}
				>
					{logo}
				</h1>
				<p class="version cw-label m-0 mt-1">
					v{version} · <span class="text-acc">{host}</span> · netrunner: choom
				</p>
			</div>
		</div>
		<span class="bits" aria-hidden="true">
			{#each bits as bit (bit.id)}
				<span
					class="bit font-mono"
					style="left:{bit.x}%;top:{bit.y}rem;color:{bit.color};{bit.width
						? `width:${bit.width}rem;height:3px;background:${bit.color}`
						: ''}">{bit.text}</span
				>
			{/each}
		</span>
	</div>

	<!-- Chaque chaîne a son levier en mode édition : on la tire de gauche à droite, elle s'aimante aux colonnes. -->
	<div class="chain-slot" bind:this={desksSlot} style="margin-left:{margins.desks}px">
		{@render lever('desks', 'les desks')}
		{@render nav?.()}
	</div>

	{#if demoLabel}<span class="demo font-mono text-micro" bind:this={demoBox}>{demoLabel}</span>{/if}

	<div
		class="chain-slot tools-slot"
		bind:this={toolsSlot}
		style={margins.tools === null ? undefined : `margin-left:${margins.tools}px`}
	>
		{@render lever('tools', 'la recherche et les réglages')}
		<div class="search-chain cw-chain" class:filled={!!query}>
			<div class="search cw-chain-item" title="Rechercher ( / )">
				<label class="contents">
					<span class="prompt font-mono text-[.8rem] text-acc" aria-hidden="true">&gt;_</span>
					<span class="sr-only">Rechercher dans le tableau de bord</span>
					<input
						bind:this={searchInput}
						type="search"
						placeholder="jack in // recherche…"
						class="font-mono"
						aria-keyshortcuts="/ Control+K"
						bind:value={query}
						onkeydown={(e) => {
							if (e.key === 'Enter') onsearch();
							if (e.key === 'Escape') {
								// Un premier Échap vide le champ, le second le replie.
								if (query) query = '';
								else e.currentTarget.blur();
							}
						}}
					/>
				</label>
				<span class="count font-mono text-micro whitespace-nowrap text-label" role="status">
					{#if searchCount !== null}{searchCount || 'aucun'} résultat{searchCount > 1
							? 's'
							: ''}{/if}
				</span>
			</div>
		</div>

		<div class="actions cw-chain">
			{#if onedit}
				<button
					type="button"
					class="gear edit cw-chain-item"
					aria-label="Modifier la disposition"
					aria-pressed={editing}
					disabled={editing}
					onclick={onedit}
				>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						aria-hidden="true"
					>
						<path d="M4 4h7v9H4zM14 4h6v5h-6zM14 12h6v8h-6zM4 16h7v4H4z" />
					</svg>
				</button>
			{/if}
			<button
				type="button"
				class="gear cw-chain-item"
				popovertarget="appearance"
				aria-label="Réglages d'apparence"
			>
				<svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					aria-hidden="true"
				>
					<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" />
					<circle cx="16" cy="6" r="2" />
					<circle cx="10" cy="12" r="2" />
					<circle cx="18" cy="18" r="2" />
				</svg>
			</button>
		</div>
	</div>

	<div class="clock-block min-w-36 text-right" bind:this={clockBox}>
		<!-- Le reflet du bloc titre : même grande ligne, même petite ligne, centrées sur la même hauteur. -->
		<div class="time cw-fill-text font-mono text-[2.2rem] leading-none font-medium">
			{clock ?? '--:--:--'}
		</div>
		<div class="cw-label mt-1 min-h-[1em]">{date}</div>
	</div>
</header>

<style>
	.brand {
		flex: none;
		width: auto;
		max-width: 18rem;
		height: var(--badge-height);
		object-fit: contain;
		object-position: left bottom;
	}
	/* Une seule case pour deux faces, centrées l'une sur l'autre : seule l'une se voit à la fois. */
	.slot {
		display: grid;
		align-items: center;
		min-width: 0;
	}
	.face {
		grid-area: 1 / 1;
		min-width: 0;
	}
	.logo-face {
		display: flex;
		align-items: flex-end;
	}
	.logo-face.off {
		visibility: hidden;
	}
	/* Le titre caché reste lisible pour un lecteur d'écran : c'est le h1 de la page. */
	.title-face.off {
		opacity: 0;
		pointer-events: none;
	}
	.title {
		/* Aberration rouge/cyan du logo, derrière le texte : une ombre de texte couvrirait le dégradé du thème. */
		filter: drop-shadow(2px 0 0 rgb(255 26 26 / 0.7)) drop-shadow(-2px 0 0 rgb(58 214 224 / 0.7));
	}
	/* Le badge prend la hauteur du titre et de sa ligne de version réunis : le relais ne fait rien bouger. */
	.identity {
		--badge-height: 3.5rem;
		max-width: 100%;
		min-width: 0;
	}
	/* Elle ne pousse pas la recherche hors de l'alignement : au pire, sa fin s'efface. */
	.version {
		overflow: hidden;
		letter-spacing: 0.08em;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.logo-glitch:global(.burst) {
		animation: tag-glitch 0.42s steps(1) 1;
	}
	@keyframes tag-glitch {
		0% {
			transform: none;
			filter: none;
			clip-path: none;
		}
		10% {
			transform: translate(-6px, 1px);
			filter: drop-shadow(3px 0 0 #ff1a1a) drop-shadow(-3px 0 0 #3ad6e0);
			clip-path: inset(10% 0 55% 0);
		}
		20% {
			transform: translate(5px, -2px);
			clip-path: inset(48% 0 20% 0);
		}
		30% {
			transform: translate(-3px, 0);
			clip-path: none;
			filter: drop-shadow(-2px 0 0 #ff1a1a) drop-shadow(2px 0 0 #3ad6e0);
		}
		45% {
			transform: translate(4px, 1px);
			clip-path: inset(70% 0 5% 0);
		}
		60% {
			transform: none;
			clip-path: none;
			filter: none;
		}
		75% {
			transform: translate(-2px, 0);
			filter: drop-shadow(2px 0 0 #ff1a1a);
		}
		100% {
			transform: none;
			filter: none;
			clip-path: none;
		}
	}
	.bits {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.bit {
		position: absolute;
		font-size: 0.8rem;
		font-weight: 700;
		line-height: 1;
	}
	.demo {
		padding: 0.2rem 0.5rem;
		border: 1px dashed var(--color-yellow);
		color: var(--color-yellow);
		letter-spacing: 0.14em;
		background: rgb(0 0 0 / 0.7);
	}
	/* Sur le fond de la page, plus sombre qu'une carte : il leur faut plus de présence. */
	.gear,
	.search {
		background: rgb(255 255 255 / 0.13);
	}
	.gear {
		justify-content: center;
		min-height: 2.2rem;
		min-width: 3.2rem;
		color: var(--acc);
	}
	.gear:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.2);
	}
	.gear[aria-pressed='true'] {
		background: var(--acc-fill);
		color: #000;
	}
	.gear svg {
		width: var(--icon);
		height: var(--icon);
	}
	.gear:hover:not(:disabled) {
		color: #fff;
	}
	.gear:disabled {
		cursor: default;
	}
	.actions {
		flex-wrap: nowrap;
	}
	/* Une chaîne et son levier se tiennent ; sur grand écran, la chaîne des outils se range à droite
	   tant qu'on ne l'a pas placée. */
	.chain-slot {
		position: relative;
		display: flex;
		align-items: center;
		min-width: 0;
	}
	.tools-slot {
		margin-left: auto;
	}
	/* Dans sa chaîne, la recherche touche les boutons sans l'écart de l'en-tête à rattraper. */
	@media (min-width: 1181px) {
		.head {
			flex-wrap: nowrap;
		}
		.tools-slot .search-chain {
			margin-right: 0;
		}
	}
	/* Le levier se tient au-dessus de sa chaîne, contre son bord gauche : il ne prend aucune place,
	   et c'est la chaîne elle-même qui s'aligne sur les repères, en édition comme ensuite. */
	.lever {
		position: absolute;
		bottom: calc(100% + 0.3rem);
		left: 0;
		justify-content: center;
		min-width: 2.2rem;
		min-height: 1.3rem;
		margin: 0;
		padding: 0 0.6rem;
		background: color-mix(in srgb, var(--sec) 30%, transparent);
		color: var(--sec);
		font-size: 0.95rem;
		cursor: ew-resize;
		touch-action: none;
	}
	.lever:hover,
	.lever:focus-visible {
		background: var(--sec);
		color: #000;
		outline: none;
	}
	/* Tout l'en-tête se pose sur une même ligne, du badge à la date ; un trait fin le souligne, un
	   peu plus bas, pour le séparer des cartes sans coller au logo ni aux boutons. */
	.head {
		position: relative;
		padding-bottom: 0.75rem;
	}
	.head::after {
		content: '';
		position: absolute;
		right: 0;
		bottom: -1px;
		left: 0;
		height: 1px;
		background: linear-gradient(
			90deg,
			transparent,
			color-mix(in srgb, var(--acc) 50%, transparent) 10%,
			color-mix(in srgb, var(--acc) 50%, transparent) 90%,
			transparent
		);
		pointer-events: none;
	}

	/* La recherche se range à droite, repliée en `>_` ; elle s'ouvre au clic, au focus, avec `/` ou
	   Ctrl+K, et reste ouverte tant qu'elle contient quelque chose. Base nulle : ouverte, elle
	   rétrécit avant que l'horloge passe à la ligne. */
	.search-chain {
		flex: 1 1 0;
		min-width: 10rem;
		max-width: 19rem;
		margin-left: auto;
		transition:
			min-width 0.25s ease-out,
			max-width 0.25s ease-out;
	}
	.search {
		position: relative;
	}
	/* La recherche et les boutons ne font qu'une chaîne : même espacement, même biseau entre eux. */
	.search-chain {
		margin-right: -1rem;
	}
	.actions > :first-child {
		margin-left: -0.28rem;
		padding-left: 1.05rem;
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
	}
	.search-chain:not(.filled, :focus-within) {
		flex: none;
		min-width: 3.2rem;
		max-width: 3.2rem;
	}
	.search-chain:not(.filled, :focus-within) .search {
		justify-content: center;
		color: var(--acc);
	}
	/* Replié, le champ couvre tout le bouton : un clic n'importe où l'ouvre. */
	.search-chain:not(.filled, :focus-within) input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.search-chain:not(.filled, :focus-within) .count {
		display: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.search-chain {
			transition: none;
		}
	}
	.search {
		flex: 1;
		min-height: 2.2rem;
		color: var(--color-label);
		font-size: 0.8rem;
		letter-spacing: normal;
		cursor: text;
	}
	.search:hover,
	.search:focus-within {
		background: color-mix(in srgb, var(--acc) 14%, transparent);
	}
	.search input {
		flex: 1;
		min-width: 0;
		width: 100%;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--color-bright);
		font-size: 0.8rem;
	}
	.search input::placeholder {
		color: var(--color-label);
	}
	@media (pointer: coarse) {
		.gear,
		.search {
			min-height: 44px;
		}
		.gear,
		.gear:hover:not(:disabled),
		.gear[aria-pressed='true'],
		.search,
		.search:hover,
		.search:focus-within {
			background-clip: padding-box;
		}
		.search input {
			align-self: stretch;
			min-height: 44px;
		}
	}
	/* Écran bas : l'en-tête reprend sa taille d'avant, chaque pixel va aux cartes. */
	@media (min-width: 1181px) and (max-height: 820px) {
		.identity {
			--badge-height: 3rem;
		}
		.title,
		.time {
			font-size: 1.75rem;
		}
	}
	@media (max-width: 1180px) {
		/* Sous cette largeur, les colonnes s'empilent : la disposition se règle depuis un écran large. */
		.edit {
			display: none;
		}
		/* Le soleil rétro passe derrière l'en-tête : plaque sombre pour garder le contraste. */
		.head {
			margin: -1rem -1.25rem 0;
			padding: 1rem 1.25rem;
			background: rgb(0 0 0 / 0.88);
		}
		/* Deux lignes : le titre et l'horloge, puis les desks, la recherche et les réglages. Le
		   pseudo-élément force le passage à la ligne ; sa marge négative annule l'écart qu'il ajoute. */
		.head::before {
			content: '';
			order: 1;
			flex-basis: 100%;
			margin-top: -0.75rem;
		}
		/* Sur deux lignes, chaque chaîne reprend sa place d'avant : elles se rangent elles-mêmes. */
		.chain-slot {
			display: contents;
		}
		.head :global(.desks),
		.search-chain,
		.actions {
			order: 2;
		}
		.demo {
			order: 3;
		}
		.search-chain {
			flex: 1 1 60%;
			max-width: none;
			margin-left: auto;
		}
		.search input {
			font-size: 1rem;
		}
		.clock-block {
			margin-left: auto;
		}
		.title,
		.time {
			font-size: 1.6rem;
			letter-spacing: 0.14em;
		}
		/* L'onglet ALERTE est fixé en haut : l'en-tête descend d'autant pour que le titre reste lisible. */
		:global(body:has(.alert-dock)) .head {
			padding-top: 5rem;
		}
	}
	/* Téléphone : ni horloge (celle du téléphone suffit) ni recherche (trop peu de place pour mettre
	   quoi que ce soit en évidence). Le titre a sa ligne ; les desks et, à droite, le bouton des
	   réglages, celle du dessous. */
	@media (max-width: 640px) {
		.clock-block,
		.search-chain {
			display: none;
		}
		.identity {
			flex-basis: 100%;
		}
		.actions {
			margin-left: auto;
		}
		.actions > :first-child {
			margin-left: 0;
		}
		:global(body:has(.alert-dock)) .head {
			padding-top: 4.2rem;
		}
	}
</style>
