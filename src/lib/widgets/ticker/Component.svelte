<script>
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { fly } from 'svelte/transition';

	/**
	 * Le bandeau NET//FEED : une info à la fois, « SOURCE : titre », celles des flux d'actualité ou, sans flux,
	 * celles du homelab. Chacune reste le temps de la lire, puis glisse vers le bas et la suivante arrive par le
	 * haut. Entre deux relèves, rien ne bouge : le bandeau ne coûte plus rien au navigateur.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	/** @type {{ source: string, title: string, href: string | null }[]} */
	const items = $derived(data?.items ?? []);
	let index = $state(0);
	const item = $derived(items.length ? items[index % items.length] : null);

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
		if (!item || held || items.length < 2) return;
		const timer = setTimeout(() => (index = (index + 1) % items.length), holdMs(item.title));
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
			{#key index}
				<div class="line" in:slide={{ y: -24 }} out:slide={{ y: 24 }}>
					<span class="diamond" aria-hidden="true"></span>
					{#if item.href}
						<a
							class="entry"
							href={item.href}
							target="_blank"
							rel="noopener noreferrer"
							title="Ouvrir l’article, dans un nouvel onglet"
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
		{:else}
			<p class="line m-0 text-label">HORS LIGNE · flux indisponible</p>
		{/if}
	</div>
</footer>

<style>
	.ticker {
		position: relative;
		z-index: 2;
		flex: none;
		display: flex;
		align-items: center;
		height: 2.4rem;
		overflow: hidden;
		border-top: 1px solid var(--color-line);
		background: rgb(0 0 0 / 0.92);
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
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0 1rem;
	}
	.entry {
		display: flex;
		gap: 0.4rem;
		min-width: 0;
		min-height: var(--hit, 2.4rem);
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
	.diamond {
		flex: none;
		width: 0.4rem;
		height: 0.4rem;
		background: var(--acc);
		transform: rotate(45deg);
	}
</style>
