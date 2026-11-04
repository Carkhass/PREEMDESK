<script>
	import { tick } from 'svelte';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { startListDrag } from '#lib/fx/list-drag.js';
	import { marquee } from '#lib/fx/marquee.js';
	import { fitRange, polylinePoints } from '#lib/format.js';
	import Panel from '#lib/ui/Panel.svelte';
	import { filterServices, moveName, orderServices, sortServices } from './filter.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { xl?: boolean, sort?: string },
	 *   tabs?: import('svelte').Snippet,
	 *   searching?: boolean,
	 *   order?: string[],
	 *   onorder?: (names: string[]) => void,
	 *   message?: string
	 * }}
	 */
	let {
		data,
		status,
		options = {},
		tabs,
		searching = false,
		order = [],
		onorder,
		message = ''
	} = $props();
	/** Présent le temps d'ordonner les services : les tuiles s'attrapent. */
	const arranging = $derived(!!onorder);

	/** Couleur de groupe, couleur d'état. */
	const GROUPS = [
		{ id: 'medias', label: 'médias', color: 'var(--acc)' },
		{ id: 'maison', label: 'maison', color: 'var(--sec)' },
		{ id: 'infra', label: 'infra', color: 'var(--d3)' },
		{ id: 'outils', label: 'outils', color: 'var(--d4)' }
	];
	const STATES = {
		up: 'var(--color-green)',
		warn: 'var(--color-warn)',
		off: 'var(--color-red)',
		unknown: 'var(--color-line)'
	};

	/** @param {string} group */
	const groupColor = (group) => GROUPS.find((g) => g.id === group)?.color ?? 'var(--acc)';

	/** Groupe affiché, tous par défaut. @type {string | null} */
	let group = $state(null);

	/**
	 * @param {MouseEvent} event
	 * @param {string | null} next
	 */
	function chooseGroup(event, next) {
		if (next !== group) glitchCard(/** @type {Element} */ (event.currentTarget));
		group = next;
	}

	// Seuls les groupes réellement utilisés servent de filtre. Une recherche voit tous les services.
	const groups = $derived(
		GROUPS.filter(({ id }) => data?.services.some((/** @type {any} */ s) => s.group === id))
	);
	const visible = $derived(
		!data
			? []
			: arranging
				? orderServices(data.services, order)
				: sortServices(
						filterServices(data.services, { group: searching ? null : group }),
						options.sort,
						order
					)
	);
	const counts = $derived(
		data
			? {
					up: data.services.filter((/** @type {any} */ s) => s.state === 'up').length,
					warn: data.services.filter((/** @type {any} */ s) => s.state === 'warn').length,
					off: data.services.filter((/** @type {any} */ s) => s.state === 'off').length
				}
			: null
	);

	/** @type {HTMLElement | undefined} */
	let list = $state();
	/** Service attrapé : sa place reste marquée pendant que sa copie suit le pointeur. @type {string | null} */
	let held = $state(null);
	let announcement = $state('');
	$effect(() => {
		if (!arranging) announcement = '';
	});

	const names = () => visible.map((/** @type {any} */ service) => service.name);

	/**
	 * @param {string} name
	 * @param {number} index
	 */
	function place(name, index) {
		const current = names();
		if (current[index] === name) return;
		onorder?.(moveName(current, name, index));
		announcement = `${name} : place ${index + 1} sur ${current.length}`;
	}

	/**
	 * @param {PointerEvent} event
	 * @param {string} name
	 */
	function grab(event, name) {
		if (!list || event.button !== 0) return;
		event.preventDefault();
		const before = names();
		startListDrag(event, {
			list,
			item: /** @type {HTMLElement} */ (/** @type {Element} */ (event.currentTarget).parentElement),
			onstart: () => (held = name),
			oncell: (index) => place(name, index),
			onend: (kept) => {
				held = null;
				if (!kept) onorder?.(before);
			}
		});
	}

	/**
	 * Flèches : d'une place à gauche ou à droite, d'une rangée en haut ou en bas.
	 * @param {KeyboardEvent} event
	 * @param {string} name
	 */
	async function onChipKey(event, name) {
		const columns = list ? getComputedStyle(list).gridTemplateColumns.split(' ').length : 1;
		const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[
			event.key
		];
		if (!delta) return;
		event.preventDefault();
		event.stopPropagation();
		const current = names();
		place(name, Math.max(0, Math.min(current.indexOf(name) + delta, current.length - 1)));
		// Déplacer un élément dans la page lui retire le focus.
		await tick();
		/** @type {HTMLElement | null | undefined} */ (
			list?.querySelector(`[data-cell="${CSS.escape(name)}"] > .chip`)
		)?.focus();
	}

	/**
	 * Une tuile glisse vers sa nouvelle place, le temps d'ordonner. Le `flip` de Svelte compte en pixels
	 * d'écran, faux sur le desk réduit : ici, le trajet se ramène à l'échelle de la carte.
	 * @param {HTMLElement} node
	 * @param {{ from: DOMRect, to: DOMRect }} rects
	 */
	function slide(node, { from, to }) {
		const scale = to.width / node.offsetWidth || 1;
		const dx = (from.left - to.left) / scale;
		const dy = (from.top - to.top) / scale;
		const still =
			node.closest('.still') !== null || matchMedia('(prefers-reduced-motion: reduce)').matches;
		return {
			duration: !arranging || still || (!dx && !dy) ? 0 : 160,
			/** @param {number} _ @param {number} u */
			css: (_, u) => `transform: translate(${u * dx}px, ${u * dy}px)`
		};
	}
</script>

<Panel tag="SERVICES // {data?.services.length ?? '—'}" {status} hasData={!!data} {tabs}>
	{#snippet aside()}
		<span class="font-mono text-[.72rem] text-label">
			<span class="text-green">{counts?.up} up</span> ·
			<span class:cw-warn-text={counts?.warn}>{counts?.warn} warn</span> ·
			<span class:cw-alert-text={counts?.off}>{counts?.off} off</span>
		</span>
	{/snippet}

	{#if visible.length}
		<ul
			bind:this={list}
			class="grid-list m-0 list-none p-0"
			class:xl={options.xl}
			class:arranging
			aria-label={arranging ? 'Ordre des services' : undefined}
		>
			{#each visible as service (service.name)}
				<li
					class="min-w-0"
					class:held={held === service.name}
					data-search
					data-cell={service.name}
					animate:slide
				>
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<svelte:element
						this={arranging ? 'button' : 'a'}
						class="chip"
						class:alert={service.state === 'off' || service.state === 'warn'}
						class:warn={service.state === 'warn'}
						href={arranging ? undefined : service.href}
						type={arranging ? 'button' : undefined}
						aria-label={arranging ? `Déplacer ${service.name}. Flèches du clavier.` : undefined}
						style="--g:{groupColor(service.group)}"
						onpointerdown={arranging
							? (/** @type {PointerEvent} */ e) => grab(e, service.name)
							: undefined}
						onkeydown={arranging
							? (/** @type {KeyboardEvent} */ e) => onChipKey(e, service.name)
							: undefined}
						use:marquee={`${service.name} · ${service.meta}`}
					>
						<span class="mono-tile">{service.mono}</span>
						<span class="min-w-0 flex-1">
							<span class="cw-clip leading-tight font-semibold text-bright"
								><span>{service.name}</span></span
							>
							<span class="cw-clip font-mono text-micro text-label"
								><span>{service.meta}</span></span
							>
							{#if service.state === 'off' || service.state === 'warn'}
								<span class="sr-only">{service.state === 'off' ? 'hors ligne' : 'en alerte'}</span>
							{/if}
							{#if options.xl}
								<svg
									class="spark"
									viewBox="0 0 100 100"
									preserveAspectRatio="none"
									aria-hidden="true"
								>
									<polyline
										fill="none"
										stroke={groupColor(service.group)}
										stroke-width="1.2"
										vector-effect="non-scaling-stroke"
										points={polylinePoints(fitRange(service.spark), 100)}
									/>
								</svg>
							{/if}
						</span>
						<span
							class="cw-dot"
							style="--dot:{STATES[
								/** @type {'up' | 'warn' | 'off' | 'unknown'} */ (service.state)
							]}"
							title={service.state}
						></span>
					</svelte:element>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 py-2 font-mono text-data text-label">Aucun service dans cette rubrique.</p>
	{/if}

	{#if arranging}
		<p class="mt-auto mb-0 font-mono text-micro text-label" role="status">
			{message ||
				announcement ||
				'Glisse un service à sa place, ou Flèches du clavier. Échap annule.'}
		</p>
	{:else}
		<div class="cw-chain groups mt-auto" role="group" aria-label="Filtrer les services par groupe">
			<button
				type="button"
				class="cw-chain-item"
				aria-pressed={group === null}
				onclick={(event) => chooseGroup(event, null)}>TOUS</button
			>
			{#each groups as item (item.id)}
				<button
					type="button"
					class="cw-chain-item group"
					style="--chain-on:{item.color}"
					aria-pressed={group === item.id}
					onclick={(event) => chooseGroup(event, group === item.id ? null : item.id)}
				>
					<span class="cw-square" style="--c:{group === item.id ? '#000' : item.color}"
					></span>{item.label}
				</button>
			{/each}
		</div>
	{/if}
</Panel>

<style>
	/* Tous les services restent visibles : la grille ne défile jamais. */
	.grid-list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11.2rem, 1fr));
		gap: 0.5rem;
		align-content: start;
		--chip-h: max(2.9rem, 44px);
	}
	.grid-list.xl {
		grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
		gap: 0.4rem;
		--chip-h: 3.6rem;
	}
	/* Ordonner : une tuile s'attrape partout, sa place reste marquée pendant que sa copie la suit. */
	.grid-list.arranging {
		position: relative;
	}
	.arranging .chip {
		width: 100%;
		text-align: left;
		cursor: grab;
		touch-action: none;
	}
	.arranging .chip:focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: 1px;
	}
	.arranging .held .chip {
		outline: 1px dashed var(--color-bright);
		outline-offset: -1px;
	}
	.arranging .held .chip > :global(*) {
		visibility: hidden;
	}
	.arranging :global(.list-ghost) {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 2;
		pointer-events: none;
	}
	:global(.list-ghost) .chip {
		height: 100%;
		background: #08080c;
		border-color: var(--acc);
		cursor: grabbing;
		box-shadow: 0 0.4rem 1rem rgb(0 0 0 / 0.7);
	}
	/* Le code couleur sert aussi de filtre : une seule rangée pour les deux rôles. */
	.groups {
		align-self: flex-start;
	}
	.group {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		text-transform: uppercase;
	}
	.chip {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		min-height: var(--chip-h);
		padding: 0.3rem 0.6rem;
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--g) 10%, transparent),
			rgb(0 0 0 / 0.55) 60%
		);
		border: 1px solid color-mix(in srgb, var(--g) 30%, var(--color-line));
		box-shadow: var(
			--no-glow,
			0 0 calc(0.5rem * var(--glow))
				color-mix(in srgb, var(--g) min(100%, 16% * var(--glow)), transparent)
		);
		color: var(--color-ink);
	}
	/* Hors ligne en rouge, à surveiller en orange : l'état remplace le trait de groupe, pas la tuile. */
	.chip.alert {
		--state: var(--color-red);
		border-color: var(--state);
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--state) 16%, transparent),
			rgb(0 0 0 / 0.55) 60%
		);
		box-shadow: var(
			--no-glow,
			inset 0 0 calc(0.9rem * var(--glow))
				color-mix(in srgb, var(--state) min(100%, 12% * var(--glow)), transparent),
			0 0 calc(0.6rem * var(--glow))
				color-mix(in srgb, var(--state) min(100%, 28% * var(--glow)), transparent)
		);
	}
	.chip.warn {
		--state: var(--color-warn);
	}
	.chip.alert::before {
		background: var(--state);
	}
	.chip:hover {
		border-color: var(--acc);
		color: #fff;
	}
	.chip::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 2px;
		background: var(--g);
	}
	.mono-tile {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.9rem;
		height: 1.9rem;
		border: 1px solid var(--g);
		color: var(--g);
		font-family: var(--font-mono);
		font-size: 0.7rem;
		font-weight: 700;
	}
	.spark {
		display: block;
		width: 100%;
		height: 0.7rem;
		margin-top: 0.1rem;
	}
</style>
