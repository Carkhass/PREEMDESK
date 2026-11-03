<script>
	import { onMount } from 'svelte';
	import { decode } from '#lib/fx/decode.js';
	import { SECTIONS } from '#lib/widgets/services/filter.js';

	/**
	 * @type {{
	 *   title: string,
	 *   brand: string | null,
	 *   host: string,
	 *   version: string,
	 *   demoLabel: string | null,
	 *   artifacts: number,
	 *   logoGlitch: number,
	 *   animations: boolean,
	 *   section: string,
	 *   query: string,
	 *   searchCount: number | null,
	 *   onsearch: () => void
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
		animations,
		section = $bindable(),
		query = $bindable(),
		searchCount,
		onsearch
	} = $props();

	const GLYPHS = '!<>-_/[]{}=+*^?#01ABCDEFXYZ';
	const COLORS = ['var(--acc)', 'var(--sec)', 'var(--color-red)', 'var(--color-cyan)'];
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

	$effect(() => {
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!animations || reduced) return;
		const text = title;
		let stop = decode(text, 900, (value) => (decoded = value));
		const timer = setInterval(() => {
			stop();
			stop = decode(text, 700, (value) => (decoded = value));
		}, 20000);
		return () => {
			stop();
			clearInterval(timer);
			decoded = null;
		};
	});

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

<header class="head flex min-h-16 flex-wrap items-center gap-x-4 gap-y-3">
	<div class="relative flex items-center gap-3.5">
		{#if brand}
			<img class="brand" src={brand} alt="" />
		{:else}
			<div class="mark">
				<span class="font-mono text-[.8rem] font-bold text-black">PREEMDESK</span>
			</div>
		{/if}
		<div class="logo-glitch" bind:this={logoBlock}>
			<h1
				class="cw-fill-text title m-0 text-[2rem] leading-none font-bold tracking-[.2em]"
				aria-label={title}
			>
				{logo}
			</h1>
			<p class="cw-label m-0 mt-1">
				v{version} · <span class="text-acc">{host}</span> · netrunner: choom
			</p>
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

	{#if demoLabel}<span class="demo font-mono text-micro">{demoLabel}</span>{/if}

	<nav aria-label="Filtrer les services" class="ml-auto flex gap-1">
		{#each SECTIONS as item (item.id)}
			<button
				type="button"
				class="tab font-mono"
				aria-pressed={section === item.id}
				onclick={() => (section = item.id)}>{item.label}</button
			>
		{/each}
	</nav>

	<div class="tools">
		<label class="search">
			<span class="font-mono text-[.8rem] text-acc" aria-hidden="true">&gt;_</span>
			<span class="sr-only">Rechercher dans le tableau de bord</span>
			<input
				type="search"
				placeholder="jack in // recherche…"
				class="font-mono"
				bind:value={query}
				onkeydown={(e) => {
					if (e.key === 'Enter') onsearch();
					if (e.key === 'Escape') query = '';
				}}
			/>
			<span class="font-mono text-micro whitespace-nowrap text-label" role="status">
				{#if searchCount !== null}{searchCount || 'aucun'} résultat{searchCount > 1 ? 's' : ''}{/if}
			</span>
		</label>
		<button type="button" class="gear" popovertarget="appearance" aria-label="Réglages d'apparence">
			<svg
				width="18"
				height="18"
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

	<div class="clock-block min-w-36 text-right">
		<div class="cw-fill-text font-mono text-[1.9rem] leading-none font-medium">
			{clock ?? '--:--:--'}
		</div>
		<div class="cw-label mt-1 min-h-[1em]">{date}</div>
	</div>
</header>

<style>
	.brand {
		flex: none;
		width: auto;
		max-width: 8rem;
		height: 2.8rem;
		object-fit: contain;
	}
	.mark {
		flex: none;
		display: grid;
		place-items: center;
		height: 2.8rem;
		padding: 0 0.7rem;
		letter-spacing: 0.08em;
		background: var(--acc-fill);
		clip-path: polygon(
			0 0,
			calc(100% - 10px) 0,
			100% 10px,
			100% 100%,
			10px 100%,
			0 calc(100% - 10px)
		);
	}
	.title {
		/* Largeur stable pendant le décodage, aberration rouge/cyan du logo. */
		text-shadow:
			2px 0 0 rgb(255 26 26 / 0.7),
			-2px 0 0 rgb(58 214 224 / 0.7);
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
	.tab {
		display: inline-flex;
		align-items: center;
		min-height: var(--hit);
		padding: 0 1rem;
		font-size: var(--text-data);
		letter-spacing: 0.14em;
		color: var(--color-label);
	}
	.tab:hover {
		color: #fff;
	}
	.tab[aria-pressed='true'] {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
		clip-path: polygon(0 0, 100% 0, calc(100% - 0.6rem) 100%, 0 100%);
	}
	.gear {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--hit);
		min-height: var(--hit);
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--acc);
	}
	.gear:hover {
		border-color: var(--acc);
	}
	.tools {
		display: flex;
		gap: 0.5rem;
	}
	.search {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--hit);
		padding: 0 0.8rem;
		border: 1px solid var(--color-line);
		background: #000;
	}
	.search:focus-within {
		border-color: var(--sec);
	}
	.search input {
		width: clamp(7rem, 11vw, 12rem);
		border: 0;
		outline: none;
		background: transparent;
		color: var(--color-bright);
		font-size: 0.8rem;
	}
	.search input::placeholder {
		color: var(--color-label);
	}
	@media (max-width: 1180px) {
		/* Le soleil rétro passe derrière l'en-tête : plaque sombre pour garder le contraste. */
		.head {
			margin: -1rem -1.25rem 0;
			padding: 1rem 1.25rem;
			background: rgb(0 0 0 / 0.88);
		}
		nav {
			flex: 1 1 100%;
			margin-left: 0;
		}
		.tab {
			flex: 1;
			justify-content: center;
			padding: 0 0.3rem;
			font-size: 0.7rem;
			letter-spacing: 0.08em;
		}
		.tools {
			flex: 1 1 100%;
		}
		.search {
			flex: 1;
		}
		.search input {
			flex: 1;
			width: auto;
			font-size: 1rem;
		}
		.clock-block {
			margin-left: auto;
		}
		.title {
			font-size: 1.6rem;
			letter-spacing: 0.14em;
		}
	}
</style>
