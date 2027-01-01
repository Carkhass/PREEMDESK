<script>
	import { t } from '#lib/i18n/t.js';
	import { LOGOS } from '../services/logos.js';
	import { heat, LOGO, NX, PX, RED_TEXT, SMALL_LOGO, thickness } from './blueprint.js';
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
						: [...s.model.homes].flatMap(([node, at]) => (at === id ? [{ id: node }] : []));
	/** @param {string[]} ids */
	const on = (ids) =>
		!lit || ids.some((id) => lit.has(id) || within(id).some((n) => lit.has(n.id)));
	/** @param {string[]} ids */
	const dim = (ids) => (on(ids) ? 1 : 0.2);

	/** Coins coupés. @param {{ x: number, y: number, w: number, h: number }} box @param {number} c */
	const cut = ({ x, y, w, h }, c) =>
		`M${x},${y} H${x + w - c} L${x + w},${y + c} V${y + h} H${x + c} L${x},${y + h - c} Z`;
	/** Un lien, ses coins coupés à 45° ; un coin où un autre lien se branche reste droit, sous son point. @param {number[][]} pts @param {{ x: number, y: number }[]} [joints] */
	const line = (pts, joints = []) =>
		'M' +
		pts
			.flatMap(([x, y], i) => {
				const [before, after] = [pts[i - 1], pts[i + 1]];
				if (!before || !after || joints.some((j) => Math.abs(j.x - x) + Math.abs(j.y - y) < 1))
					return [[x, y]];
				/** @param {number[]} to */
				const toward = ([tx, ty]) => {
					const far = Math.hypot(tx - x, ty - y);
					const k = far ? Math.min(8, far / 2) / far : 0;
					return [x + (tx - x) * k, y + (ty - y) * k];
				};
				return [toward(before), toward(after)];
			})
			.map((p) => p.map((v) => Math.round(v * 10) / 10).join(','))
			.join(' L');
	const SHEET = '#040508';
	/** Un socle (hôte, stockage, réseau local) est teinté, ses tuiles et les équipements restent neutres. Une panne prend tout le bloc. */
	const PAINT = {
		block: { fill: '#0a0c11', stroke: '#363b46' },
		tile: { fill: '#12161e', stroke: '#2c323e' }
	};
	/** `socket` : la couleur d'un bloc qui en contient d'autres, son fond et son cadre la portent. @param {boolean} down @param {'block' | 'tile'} kind @param {string} [socket] */
	const paint = (down, kind, socket) =>
		down
			? {
					fill: `color-mix(in srgb, var(--color-red) 14%, ${PAINT[kind].fill})`,
					stroke: 'var(--color-red)',
					'stroke-width': 2.6
				}
			: socket
				? {
						fill: `color-mix(in srgb, ${socket} 10%, ${PAINT[kind].fill})`,
						stroke: socket,
						'stroke-opacity': 0.7,
						'stroke-width': 1.3
					}
				: { ...PAINT[kind], 'stroke-width': 1.3 };
	/** Un logo garde ses deux tons ; éteint, il est gris ; en panne, rouge. @param {string | undefined} state */
	const shade = (state) =>
		state === 'down' ? RED_TEXT : state === 'off' ? 'var(--color-label)' : undefined;
	/** @param {string} state */
	const said = (state) =>
		state === 'down' ? t('EN PANNE') : state === 'off' ? t('ÉTEINT') : t('EN LIGNE');

	/** Le conteneur montré du doigt ou au clavier : son logo seul ne dit pas son nom. @type {string | null} */
	let named = $state(null);
	const packs = $derived(
		s.tiles.flatMap((tile) => {
			const marks = tile.rows.flatMap((row) =>
				(row.logos ?? []).map((m, i) => ({
					...m,
					key: `${tile.id}/${row.top}/${i}`,
					x: tile.x + PX + m.x,
					y: tile.y + (row.top ?? 0) + (row.h - SMALL_LOGO) / 2
				}))
			);
			return marks.length ? [{ tile, marks }] : [];
		})
	);
	const tip = $derived.by(() => {
		const mark = packs.flatMap((p) => p.marks).find((m) => m.key === named);
		if (!mark) return null;
		const text = `${mark.name} · ${said(mark.state).toLowerCase()}`;
		const w = text.length * 15.6 * 0.6 + 20;
		const x = Math.max(4, Math.min(s.width - w - 4, mark.x + SMALL_LOGO / 2 - w / 2));
		return { text, x, y: Math.max(4, mark.y - 36), w, down: mark.state === 'down' };
	});
	/** Les flèches passent d'un logo à l'autre : la touche Tab ne s'arrête qu'une fois par machine. @param {KeyboardEvent} event @param {string} id */
	function walk(event, id) {
		const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
		if (!step) return key(event, id);
		event.preventDefault();
		const at = /** @type {SVGElement} */ (event.currentTarget);
		const next = step > 0 ? at.nextElementSibling : at.previousElementSibling;
		/** @type {SVGElement | null} */ (next)?.focus();
	}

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

{#snippet mark(
	/** @type {string} */ state,
	/** @type {number} */ x,
	/** @type {number} */ y,
	/** @type {boolean} */ small
)}
	{@const r = small ? 4 : 5.4}
	{#if state === 'down'}
		<!-- Une panne se voit aussi sans la couleur : une croix, pas un point. -->
		<path
			d="M{x - r},{y - r} l{r * 2},{r * 2} m0,{-r * 2} l{-r * 2},{r * 2}"
			fill="none"
			stroke="var(--color-red)"
			stroke-width={small ? 2.4 : 3.2}
		/>
	{:else if state !== 'none'}
		<circle cx={x} cy={y} {r} fill={state === 'up' ? 'var(--color-green)' : 'var(--color-label)'} />
	{/if}
{/snippet}

{#snippet logo(
	/** @type {string} */ id,
	/** @type {number} */ x,
	/** @type {number} */ y,
	/** @type {string | undefined} */ color,
	/** @type {number} */ size
)}
	<g class="cw-logo" transform="translate({x},{y}) scale({size / 24})" style:--logo={color}>
		{#each LOGOS[id] ?? LOGOS.service as shape, i (i)}<path
				class={shape[0]}
				d={shape.slice(2)}
			/>{/each}
	</g>
{/snippet}

<svg
	bind:this={svgEl}
	class="bp-svg"
	viewBox="0 0 {s.width} {s.height}"
	role="group"
	aria-label={t('Topologie totale 2D sur mur technique')}
>
	<rect width={s.width} height={s.height} fill={SHEET} />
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
			<path data-block d={cut(b, 12)} {...paint(b.down, 'block', 'var(--acc)')} />
			{@render stripe(b, b.down ? 'var(--color-red)' : 'var(--acc)')}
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
				<path
					d={line(l.pts, s.joints)}
					fill="none"
					stroke={SHEET}
					stroke-width={thickness(l.mbps) + 6}
				/>
			{/each}
			{#each own as l, i (i)}
				<path
					data-link
					d={line(l.pts, s.joints)}
					fill="none"
					stroke={l.color}
					stroke-width={thickness(l.mbps)}
					stroke-dasharray={l.dash}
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
			<path data-panel class="frame" d={cut(p, 12)} {...paint(p.down, 'block', p.color)} />
			{@render stripe(p, p.down ? 'var(--color-red)' : p.color)}
			{@render logo(p.logo, p.x + PX, p.y + 6.5, shade(p.down ? 'down' : 'up'), LOGO - 4)}
			{#each p.titles as title, i (i)}
				<text
					x={p.x + PX + NX}
					y={p.y + 26.5 + i * 22}
					font-size="18"
					font-weight="700"
					fill="var(--color-bright)">{title}</text
				>
			{/each}
			<text
				x={p.beside ? p.x + p.w - 14 : p.x + PX}
				y={p.beside ? p.y + 26 : p.y + p.tabH + 16}
				text-anchor={p.beside ? 'end' : 'start'}
				font-size="15.6"
				fill={p.down ? RED_TEXT : 'var(--color-ink)'}>{p.right}</text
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
				{...c.flat
					? { fill: 'transparent', stroke: 'none' }
					: paint(c.down, c.sub ? 'tile' : 'block')}
			/>
			{#if c.edge}
				<path
					d="M2,0 v{c.h - 10}"
					fill="none"
					stroke={c.down ? 'var(--color-red)' : c.color}
					stroke-width="4"
				/>
			{/if}
			{#each c.rows as r, ri (ri)}
				{@const base = r.base ?? 0}
				{#if r.dot}{@render mark(r.dot, 18.5, base - 5, r.small === true)}{/if}
				{#if r.mark}{@render mark(r.mark, c.w - PX - 5.5, base - 7.2, false)}{/if}
				{#if r.logo}
					{@const size = r.size ?? LOGO}
					{@render logo(r.logo, PX, base - 7.5 - size / 2, shade(r.mark), size)}
				{/if}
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
					{@const wide = Math.max(0, b.w)}
					<rect x={PX + b.x} y={(r.top ?? 0) + b.y} width={wide} height={b.h} fill="#262b36" />
					<rect
						x={PX + b.x}
						y={(r.top ?? 0) + b.y}
						width={(wide * Math.max(0, Math.min(100, b.pct))) / 100}
						height={b.h}
						fill={heat(b.pct)}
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

	{#each packs as { tile, marks } (tile.id)}
		<g
			class="fade"
			role="group"
			aria-label={t('Conteneurs de {name}', { name: tile.label?.split(',')[0] })}
			style:opacity={dim([tile.id])}
		>
			{#each marks as m, i (m.key)}
				{@const target = m.node ?? (tile.pick ? tile.id : '')}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<g
					class="bp-mark"
					class:bp-node={target}
					data-id={m.node}
					role={target ? 'button' : 'img'}
					tabindex={onpick ? (i ? -1 : 0) : undefined}
					aria-label="{m.name}, {said(m.state)}"
					onclick={() => target && onpick?.(target)}
					onkeydown={(e) => walk(e, target)}
					onpointerenter={() => {
						named = m.key;
						if (target) onhover?.(target);
					}}
					onpointerleave={() => {
						named = null;
						onhover?.(null);
					}}
					onfocus={() => (named = m.key)}
					onblur={() => (named = null)}
				>
					<rect
						class="frame"
						x={m.x - 3}
						y={m.y - 3}
						width={SMALL_LOGO + 6}
						height={SMALL_LOGO + 6}
						fill={m.state === 'down' ? '#2a0b0e' : 'transparent'}
						stroke={m.state === 'down' ? 'var(--color-red)' : 'none'}
						stroke-width="1.8"
					/>
					{@render logo(m.id, m.x, m.y, shade(m.state), SMALL_LOGO)}
				</g>
			{/each}
		</g>
	{/each}

	{#each traces as l (l.id)}
		<path data-trace d={line(l.pts)} fill="none" stroke={SHEET} stroke-width="8" />
		<path d={line(l.pts)} fill="none" stroke={l.color} stroke-width="3" />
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
		{:else if item.wedge}
			<path d="M{item.x},{s.footY - 1} l28,-4 v10 l-28,-4 z" fill={item.color} />
		{:else if item.mark}
			<path
				d="M{item.x},{s.footY} h28"
				stroke={item.color}
				stroke-width="3"
				stroke-dasharray={item.dash}
			/>
		{/if}
		<text
			x={item.x + item.mark}
			y={s.footY + 5.4}
			font-size="15.6"
			fill={item.mark && item.dot !== 'down' ? 'var(--color-ink)' : item.color}>{item.text}</text
		>
	{/each}

	{#if tip}
		<g class="bp-tag" transform="translate({tip.x},{tip.y})">
			<rect
				data-tip
				width={tip.w}
				height="28"
				fill="#000"
				stroke={tip.down ? 'var(--color-red)' : 'var(--acc)'}
			/>
			<text
				x={tip.w / 2}
				y="19.5"
				text-anchor="middle"
				font-size="15.6"
				font-weight="700"
				fill={tip.down ? RED_TEXT : 'var(--color-bright)'}>{tip.text}</text
			>
		</g>
	{/if}
</svg>

<!-- La couleur d'une famille : un trait au bord haut, jusqu'au coin coupé. -->
{#snippet stripe(
	/** @type {import('./blueprint.js').Box} */ { x, y, w },
	/** @type {string} */ color
)}
	<path d="M{x},{y + 1.5} h{w - 12}" fill="none" stroke={color} stroke-width="3" />
{/snippet}

{#snippet tag(/** @type {string} */ label, /** @type {number[]} */ at, /** @type {string} */ color)}
	{@const w = label.length * 14.8 * 0.6 + 16}
	<g class="bp-tag">
		<rect data-pill x={at[0] - w / 2} y={at[1] - 12} width={w} height="24" fill={SHEET} />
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
		stroke-width: 3.5;
	}
	.bp-mark:focus {
		outline: none;
	}
	.bp-mark:focus-visible > .frame {
		stroke: var(--color-bright);
		stroke-width: 2.5;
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
