<script>
	import { t } from '#lib/i18n/t.js';
	import { PX, RED_TEXT } from './blueprint.js';
	import { focusLinks } from './lanes.js';

	/**
	 * Le dessin d'un plan calculé par `layoutPlan` : la carte, le plein écran et l'export montrent le même.
	 * @type {{
	 *   plan: import('./blueprint.js').Plan,
	 *   focusId?: string | null,
	 *   lockedId?: string | null,
	 *   onhover?: (id: string | null) => void,
	 *   onpick?: (id: string) => void,
	 *   svgEl?: SVGSVGElement
	 * }}
	 */
	let { plan: s, focusId = null, lockedId = null, onhover, onpick, svgEl = $bindable() } = $props();

	const lit = $derived(focusId ? (s.model.related.get(focusId) ?? null) : null);
	/** Les liens d'un même réseau se dessinent ensemble : le contour sombre d'un croisement ne coupe que les autres. */
	const nets = $derived([...new Set(s.links.map((l) => l.net))]);
	const traces = $derived(lit && focusId ? focusLinks(s, focusId) : []);
	/** Ce qu'un bloc représente en plus de lui-même : un panneau ses machines, un hôte sans détail ses invités. @param {string} id */
	const within = (id) =>
		id === 'storage'
			? (s.model.storage?.nas ?? [])
			: id === 'lan'
				? s.model.nodes.filter((n) => n.kind === 'device')
				: id === 'net'
					? [...s.model.edge, ...s.model.core]
					: s.detail === 0
						? (s.model.bays.find((b) => b.host.id === id)?.guests ?? [])
						: [];
	/** @param {string[]} ids */
	const on = (ids) =>
		!lit || ids.some((id) => lit.has(id) || within(id).some((n) => lit.has(n.id)));
	/** @param {string[]} ids */
	const dim = (ids) => (on(ids) ? 1 : 0.2);

	/** Coins coupés. @param {{ x: number, y: number, w: number, h: number }} box @param {number} c */
	const cut = ({ x, y, w, h }, c) =>
		`M${x},${y} H${x + w - c} L${x + w},${y + c} V${y + h} H${x + c} L${x},${y + h - c} Z`;
	/** @param {number[][]} pts */
	const line = (pts) =>
		'M' + pts.map((p) => p.map((v) => Math.round(v * 10) / 10).join(',')).join(' L');
	/** @param {{ w: number, h: number }} tab */
	const flag = ({ w, h }) => `M0,0 h${w} l${-Math.min(16, h / 2)},${h} H0 Z`;
	/** Fond teinté de la couleur du cadre, opaque. @param {string} color @param {number} pct @param {string} base */
	const tint = (color, pct, base) => `color-mix(in srgb, ${color} ${pct}%, ${base})`;
	const led = (/** @type {string} */ state) =>
		state === 'tab' ? '#000' : state === 'up' ? 'var(--color-green)' : 'var(--color-label)';
	const bar = (/** @type {number} */ pct) =>
		pct >= 90 ? 'var(--color-red)' : pct >= 75 ? 'var(--color-warn)' : 'var(--color-green)';

	const down = $derived(s.model.stats.down.length);
	const pill = $derived(
		down ? t({ one: '{n} ANOMALIE', other: '{n} ANOMALIES' }, { n: down }) : t('SYSTÈME NOMINAL')
	);
	const pillColor = $derived(down ? 'var(--color-red)' : 'var(--color-green)');
	const pillInk = $derived(down ? RED_TEXT : 'var(--color-green)');
	const pillX = $derived(s.width - 18 - pill.length * 9.4 - 44);
	const counts = $derived(
		`${t({ one: '{n} hôte', other: '{n} hôtes' }, { n: s.model.stats.hosts })} · ${t({ one: '{n} nœud', other: '{n} nœuds' }, { n: s.model.stats.nodes })}`
	);
	const countsX = $derived(pillX - 22 - counts.length * 9.4);

	/** @param {KeyboardEvent} event @param {string} id */
	function key(event, id) {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		onpick?.(id);
	}
</script>

{#snippet mark(/** @type {string} */ state, /** @type {number} */ y, /** @type {boolean} */ small)}
	{@const r = small ? 4 : 5.8}
	{#if state === 'down'}
		<!-- Une panne se voit aussi sans la couleur : une croix, pas un point. -->
		<path
			d="M{18.5 - r},{y - r} l{r * 2},{r * 2} m0,{-r * 2} l{-r * 2},{r * 2}"
			fill="none"
			stroke="var(--color-red)"
			stroke-width={small ? 2.4 : 3.2}
		/>
	{:else if state !== 'none'}
		<circle cx="18.5" cy={y} {r} fill={led(state)} />
	{/if}
{/snippet}

<svg
	bind:this={svgEl}
	class="bp-svg"
	viewBox="0 0 {s.width} {s.height}"
	role="group"
	aria-label={t('Topologie totale 2D sur mur technique')}
>
	<rect width={s.width} height={s.height} fill="#040508" />
	{#if !s.lite}
		{#if pillX > 360}<text x="18" y="42" class="bp-title">HOMELAB // {t('PLAN 2D')}</text>{/if}
		{#if countsX > 380}
			<text x={countsX} y="40" font-size="15.6" fill="var(--color-ink)">{counts}</text>
		{/if}
		<g transform="translate({pillX},18)">
			<path
				d={cut({ x: 0, y: 0, w: pill.length * 9.4 + 44, h: 32 }, 8)}
				fill="#000"
				stroke={pillColor}
			/>
			<circle cx="17" cy="16" r="5" fill={pillColor} />
			<text x="31" y="21.5" font-size="15.6" font-weight="700" fill={pillInk}>{pill}</text>
		</g>
	{/if}

	{#each s.blocks as b (b.id)}
		<g class="fade" style:opacity={dim([b.id])}>
			<path
				data-block
				d={cut(b, 12)}
				fill={b.down
					? 'color-mix(in srgb, var(--color-red) 14%, #080a10)'
					: tint('var(--acc)', 10, '#080a10')}
				stroke={b.down ? 'var(--color-red)' : 'var(--acc)'}
				stroke-opacity={b.down ? 1 : 0.7}
				stroke-width={b.down ? 2.6 : 1.2}
			/>
			{#if b.text}
				<text
					x={b.x + b.w / 2}
					y={b.y + b.h - Math.max(18, (b.h - 90) / 2)}
					text-anchor="middle"
					font-size="15.6"
					fill="var(--color-label)">{b.text}</text
				>
			{/if}
		</g>
	{/each}

	<!-- Une machine isolée ne montre que ses propres pistes : un reste de bus derrière elles se lirait comme un lien. -->
	<g class="fade" style:opacity={lit ? 0 : 1}>
		{#each nets as net (net)}
			{@const own = s.links.filter((l) => l.net === net)}
			{#each own as l, i (i)}
				<path d={line(l.pts)} fill="none" stroke="#040508" stroke-width="8" />
			{/each}
			{#each own as l, i (i)}
				<path
					data-link
					d={line(l.pts)}
					fill="none"
					stroke={l.color}
					stroke-width="2"
					stroke-dasharray={l.dashed ? '7 5' : undefined}
				/>
			{/each}
		{/each}
		{#each s.joints as j, i (i)}
			<circle cx={j.x} cy={j.y} r="4" fill={j.color} />
		{/each}
	</g>
	{#if !lit}
		{#each s.links as l, i (i)}
			{#if l.label && l.at}{@render tag(l.label, l.at, l.color)}{/if}
		{/each}
	{/if}

	{#each s.panels as p (p.id)}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<g
			class="fade"
			class:bp-node={p.node}
			data-id={p.node?.id}
			role={p.node ? 'button' : 'group'}
			tabindex={p.node && onpick ? 0 : undefined}
			aria-label={[p.title, p.right].filter(Boolean).join(', ')}
			aria-pressed={p.node ? lockedId === p.node.id : undefined}
			style:opacity={dim([p.id])}
			onclick={() => p.node && onpick?.(p.node.id)}
			onkeydown={(e) => p.node && key(e, p.node.id)}
			onpointerenter={() => p.node && onhover?.(p.node.id)}
			onpointerleave={() => p.node && onhover?.(null)}
			onfocus={() => p.node && onhover?.(p.node.id)}
			onblur={() => p.node && onhover?.(null)}
		>
			<path
				data-panel
				class="frame"
				d={cut(p, 12)}
				fill={p.down
					? 'color-mix(in srgb, var(--color-red) 14%, #07080c)'
					: tint('var(--d3)', 10, '#07080c')}
				stroke={p.down ? 'var(--color-red)' : 'var(--d3)'}
				stroke-opacity={p.down ? 1 : 0.7}
				stroke-width={p.down ? 2.6 : 1.2}
			/>
			<path
				transform="translate({p.x},{p.y})"
				d={flag({ w: p.titleW, h: p.tabH })}
				fill={p.down ? 'var(--color-red)' : 'var(--d3)'}
			/>
			{#each p.titles as title, i (i)}
				<text x={p.x + PX} y={p.y + 22.5 + i * 22} font-size="18" font-weight="700" fill="#000"
					>{title}</text
				>
			{/each}
			<text
				x={p.beside ? p.x + p.w - 14 : p.x + PX}
				y={p.beside ? p.y + 22 : p.y + p.tabH + 19}
				text-anchor={p.beside ? 'end' : 'start'}
				font-size="15.6"
				fill={p.down ? RED_TEXT : 'var(--color-bright)'}>{p.right}</text
			>
		</g>
	{/each}

	{#each s.tiles as c, i (i)}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<g
			class="fade"
			class:bp-node={c.pick}
			data-id={c.pick ? c.id : undefined}
			role={c.pick ? 'button' : 'presentation'}
			tabindex={c.pick && onpick ? 0 : undefined}
			aria-label={c.pick ? c.label : undefined}
			aria-pressed={c.pick ? lockedId === c.id : undefined}
			style:opacity={dim([c.id])}
			style:pointer-events={c.cell && !c.pick ? 'none' : undefined}
			transform="translate({c.x},{c.y})"
			onclick={() => c.pick && onpick?.(c.id)}
			onkeydown={(e) => c.pick && key(e, c.id)}
			onpointerenter={() => c.pick && onhover?.(c.id)}
			onpointerleave={() => c.pick && onhover?.(null)}
			onfocus={() => c.pick && onhover?.(c.id)}
			onblur={() => c.pick && onhover?.(null)}
		>
			<path
				data-tile
				class="frame"
				d={cut({ x: 0, y: 0, w: c.w, h: c.h }, c.sub ? 7 : 10)}
				fill={c.flat
					? 'transparent'
					: c.down
						? 'color-mix(in srgb, var(--color-red) 14%, #07090e)'
						: '#07090e'}
				stroke={c.flat ? 'none' : c.down ? 'var(--color-red)' : c.color}
				stroke-opacity={c.down ? 1 : c.sub ? 0.5 : 0.85}
				stroke-width={c.down ? 2.6 : 1.3}
			/>
			{#if c.tab}<path d={flag(c.tab)} fill={c.down ? 'var(--color-red)' : c.color} />{/if}
			{#each c.rows as r, ri (ri)}
				{@const base = r.base ?? 0}
				{#if r.dot}{@render mark(r.dot, base - (r.small ? 5 : 7.2), r.small === true)}{/if}
				{#if r.tag}
					<rect
						x={PX + r.tag.x}
						y={base - 15.7}
						width={r.tag.w}
						height="20.6"
						fill="var(--color-red)"
					/>
				{/if}
				{#each r.bars ?? [] as b, bi (bi)}
					<rect
						x={PX + b.x}
						y={base - 9}
						width={Math.max(0, b.w)}
						height="8"
						fill={c.flat ? '#040508' : '#20242e'}
					/>
					<rect
						x={PX + b.x}
						y={base - 9}
						width={(Math.max(0, b.w) * Math.max(0, Math.min(100, b.pct))) / 100}
						height="8"
						fill={bar(b.pct)}
					/>
				{/each}
				{#each r.items as q, qi (qi)}
					<text
						data-role={q.role}
						x={PX + q.x}
						y={base}
						font-size={q.size}
						font-weight={q.weight ?? 500}
						text-anchor={q.anchor}
						fill={q.fill}>{q.text}</text
					>
				{/each}
			{/each}
		</g>
	{/each}

	{#each traces as l (l.id)}
		<path data-trace d={line(l.pts)} fill="none" stroke="#040508" stroke-width="7" />
		<path d={line(l.pts)} fill="none" stroke={l.color} stroke-width="2.6" />
	{/each}
	{#each traces as l (l.id)}
		{#if l.label}{@render tag(l.label, l.at, l.color)}{/if}
	{/each}

	{#each s.footText as item (item.text)}
		{#if item.dot === 'down'}
			{@const y = s.footY}
			<path
				d="M{item.x},{y - 5} l10,10 m0,-10 l-10,10"
				fill="none"
				stroke="var(--color-red)"
				stroke-width="3"
			/>
		{:else if item.dot}
			<circle cx={item.x + 5.5} cy={s.footY} r="5.5" fill="var(--color-green)" />
		{:else if item.mark}
			<path d="M{item.x},{s.footY} h28" stroke={item.color} stroke-width="3" />
		{/if}
		<text
			x={item.x + item.mark}
			y={s.footY + 5.4}
			font-size="15.6"
			fill={item.mark && item.dot !== 'down' ? 'var(--color-ink)' : item.color}>{item.text}</text
		>
	{/each}
</svg>

{#snippet tag(/** @type {string} */ label, /** @type {number[]} */ at, /** @type {string} */ color)}
	{@const w = label.length * 14.8 * 0.6 + 16}
	<g class="bp-tag">
		<rect
			data-pill
			x={at[0] - w / 2}
			y={at[1] - 12}
			width={w}
			height="24"
			fill="#040508"
			stroke={color}
		/>
		<text
			x={at[0]}
			y={at[1] + 5.2}
			text-anchor="middle"
			font-size="14.8"
			font-weight="700"
			fill={color === 'var(--color-red)' ? RED_TEXT : color}>{label}</text
		>
	</g>
{/snippet}

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
		font-family: var(--font-mono);
		user-select: none;
	}
	.bp-title {
		fill: var(--color-bright);
		font-family: var(--font-display);
		font-size: 27px;
		font-weight: 700;
		letter-spacing: 0.06em;
	}
	.bp-node {
		cursor: pointer;
	}
	.bp-node:focus {
		outline: none;
	}
	.bp-node:focus-visible > .frame {
		stroke: var(--color-bright);
		stroke-opacity: 1;
		stroke-width: 3.5;
	}
	.bp-tag {
		pointer-events: none;
	}
	.fade {
		transition: opacity 0.16s ease;
	}
	:global(.desktop.still) .fade {
		transition: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.fade {
			transition: none;
		}
	}
</style>
