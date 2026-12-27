<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import { untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { nextEntry, startRotation } from './rotation.js';

	/**
	 * Le bandeau NET//FEED : une info à la fois, « SOURCE : titre », celles des flux d'actualité ou, sans flux,
	 * celles du homelab, et de temps en temps une phrase maison (`feeds: - { file }`). Chacune reste le temps de la lire, puis glisse vers le bas et la suivante arrive par le
	 * haut. Entre deux relèves, rien ne bouge : le bandeau ne coûte plus rien au navigateur.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', dock?: import('svelte').Snippet }}
	 */
	let { data, status, dock } = $props();

	/** @type {import('./rotation.js').Entry[]} */
	const items = $derived(data?.items ?? []);
	/** @type {import('./rotation.js').Phrases[]} */
	const phrases = $derived(data?.phrases ?? []);
	const rotation = startRotation();
	/** @type {import('./rotation.js').Entry | null} */
	let item = $state(null);
	/** Le numéro de la relève : chaque info est un nouvel élément, qui glisse en arrivant comme en partant. */
	let turn = $state(0);
	const advance = () => {
		item = nextEntry(rotation, items, phrases);
		turn += 1;
	};
	// La première info dès que les données arrivent.
	$effect(() => {
		if (!item && (items.length || phrases.length)) untrack(advance);
	});

	/** Survolé ou au clavier : l'info reste, le temps de la lire ou de l'ouvrir. */
	let held = $state(false);
	/** @type {HTMLElement | undefined} */
	let root = $state();

	/** Le temps d'une info : 6 s, un peu plus pour un long titre, 15 s au plus ; le réglage « Vitesse » le module. */
	function holdMs(/** @type {string} */ title) {
		const pace =
			Number(getComputedStyle(root ?? document.body).getPropertyValue('--ticker-pace')) || 1;
		return Math.min(15000, 6000 + title.length * 40) * pace;
	}

	$effect(() => {
		if (!item || held) return;
		// Les données relues (toutes les 30 s) ne relancent pas le compte à rebours de l'info affichée.
		const count = untrack(
			() => items.length + phrases.reduce((sum, feed) => sum + feed.lines.length, 0)
		);
		if (count < 2) return;
		const timer = setTimeout(advance, holdMs(item.title));
		return () => clearTimeout(timer);
	});

	/** Les animations coupées (réglage, mode léger, mouvement réduit) : l'info change sans glisser. */
	const still = () =>
		!root || !!root.closest('.still') || matchMedia('(prefers-reduced-motion: reduce)').matches;
	/** @param {Element} node @param {{ y: number }} params */
	const slide = (node, { y }) => fly(node, { y, duration: still() ? 0 : 450, opacity: 0 });
</script>

<footer
	class="ticker"
	bind:this={root}
	onpointerenter={() => (held = true)}
	onpointerleave={() => (held = false)}
	onfocusin={() => (held = true)}
	onfocusout={() => (held = false)}
>
	<h2 class="label m-0 font-mono text-[.7rem] font-bold tracking-[.14em] text-black">NET//FEED</h2>
	<div class="window font-mono text-[.72rem]">
		{#if item && status !== 'down'}
			{#key turn}
				<div class="line" in:slide={{ y: -24 }} out:slide={{ y: 24 }}>
					{#if item.href}
						<a
							class="entry"
							href={item.href}
							target="_blank"
							rel="noopener noreferrer"
							title={t('Ouvrir l’article, dans un nouvel onglet')}
						>
							<b class="source">{item.source}</b><span class="sep">:</span>
							<span class="title cw-clip" use:autoScroll={item.title}
								><span>{item.title}</span></span
							>
						</a>
					{:else}
						<p class="entry m-0">
							<b class="source">{item.source}</b><span class="sep">:</span>
							<span class="title cw-clip" use:autoScroll={item.title}
								><span>{item.title}</span></span
							>
						</p>
					{/if}
				</div>
			{/key}
		{:else if status === 'down' || (data && !items.length && !phrases.length)}
			<!-- Pendant le premier chargement, rien : « hors ligne » serait faux. -->
			<p class="line m-0 text-label">{t('HORS LIGNE · flux indisponible')}</p>
		{/if}
	</div>
	{#if dock}<div class="dock-slot">{@render dock()}</div>{/if}
</footer>

<style>
	.ticker {
		position: relative;
		z-index: 2;
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		height: 2.4rem;
		overflow: hidden;
		border-top: 1px solid var(--color-line);
		background: rgb(0 0 0 / 0.92);
	}
	.dock-slot {
		flex: none;
		display: flex;
		align-items: center;
		padding-right: 0.65rem;
		max-width: 55%;
		overflow: hidden;
	}
	.label {
		flex: none;
		display: flex;
		align-items: center;
		height: 100%;
		padding: 0 1rem;
		background: var(--acc-fill);
	}
	/* L'info qui part et celle qui arrive se croisent au même endroit. */
	.window {
		position: relative;
		flex: 1;
		min-width: 0;
		height: 100%;
		overflow: hidden;
	}
	.line {
		position: absolute;
		inset: 0;
		max-width: 100%;
		overflow: hidden;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0 1rem;
	}
	.entry {
		display: flex;
		gap: 0.4rem;
		max-width: 100%;
		min-width: 0;
		overflow: hidden;
		/* Toute la hauteur du bandeau, centré comme NET//FEED : une cible de 44 px le décentrait de 3 px. */
		align-self: stretch;
		align-items: center;
		color: var(--color-label);
		text-decoration: none;
	}
	a.entry:hover .title,
	a.entry:focus-visible .title {
		color: var(--color-bright);
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	a.entry:focus-visible {
		outline: 1px dashed var(--acc);
		outline-offset: -3px;
	}
	.source {
		flex: none;
		color: var(--acc);
		font-weight: 700;
		letter-spacing: 0.1em;
	}
	.sep {
		flex: none;
		margin-left: -0.2rem;
	}
	.title {
		min-width: 0;
		color: var(--color-bright);
	}
	/* Le losange devant le nom, centré sur ses capitales et non sur la boîte de la ligne : celle-ci le laissait
	   un pixel trop bas ou trop haut selon l'écran. */
	.source::before {
		content: '';
		display: inline-block;
		width: 0.4rem;
		height: 0.4rem;
		margin-right: 0.6rem;
		background: var(--acc);
		transform: rotate(45deg);
		vertical-align: calc(0.36em - 0.2rem);
		vertical-align: calc(0.5cap - 0.2rem);
	}
</style>
