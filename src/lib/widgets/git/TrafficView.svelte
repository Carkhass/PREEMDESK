<script>
	import { t } from '#lib/i18n/t.js';
	import { fmtInt, shortDay } from './layout.js';

	/**
	 * Trafic GitHub sur 14 jours glissants (vues, clones, origines, pages vues).
	 * Jamais affiché hors LAN (filtré côté serveur).
	 * @type {{
	 *   traffic: import('#lib/providers/git.js').GitTraffic,
	 *   maxItems?: number,
	 *   allowGrow?: boolean
	 * }}
	 */
	let { traffic, maxItems = 4, allowGrow = true } = $props();

	let hoverIdx = $state(/** @type {number | null} */ (null));

	const W = 452;
	const H = 96;
	const padL = 2;
	const padR = 2;
	const padT = 10;
	const padB = 6;

	const days = $derived(traffic.days ?? []);
	const chart = $derived.by(() => {
		if (!days.length) return null;
		const views = days.map((d) => d.views);
		const clones = days.map((d) => d.clones);
		const maxY = Math.max(10, ...views, ...clones);
		const n = Math.max(2, days.length);
		/** @param {number[]} arr */
		const xy = (arr) =>
			arr.map((v, i) => {
				const x = padL + (days.length === 1 ? 0.5 : i / (n - 1)) * (W - padL - padR);
				const y = padT + (1 - v / maxY) * (H - padT - padB);
				return [Number(x.toFixed(1)), Number(y.toFixed(1))];
			});
		const vPts = xy(views);
		const cPts = xy(clones);
		/** @param {number[][]} pts */
		const toLine = (pts) => pts.map((p) => p.join(',')).join(' ');
		/** @param {number[][]} pts */
		const toArea = (pts) =>
			`${toLine(pts)} ${pts[pts.length - 1][0]},${H - padB} ${pts[0][0]},${H - padB}`;

		let peakIdx = 0;
		for (let i = 1; i < views.length; i += 1) {
			if (views[i] > views[peakIdx]) peakIdx = i;
		}
		const [px, py] = vPts[peakIdx];
		const colW = (W - padL - padR) / Math.max(1, days.length - 1);
		const hits = days.map((_, i) => ({
			i,
			x: vPts[i][0],
			rx: Math.max(0, vPts[i][0] - colW / 2),
			w: colW
		}));

		return {
			vLine: toLine(vPts),
			vArea: toArea(vPts),
			cLine: toLine(cPts),
			cArea: toArea(cPts),
			peakVal: views[peakIdx],
			peakLeftPct: ((px / W) * 100).toFixed(2),
			peakTopPct: ((py / H) * 100).toFixed(2),
			hits,
			startLabel: shortDay(days[0].date),
			endLabel: shortDay(days[days.length - 1].date)
		};
	});

	const referrers = $derived((traffic.referrers ?? []).slice(0, maxItems));
	const paths = $derived((traffic.paths ?? []).slice(0, maxItems));
	const maxRef = $derived(Math.max(1, ...referrers.map((r) => r.count)));
	const maxPath = $derived(Math.max(1, ...paths.map((p) => p.count)));

	const hoveredDay = $derived(hoverIdx !== null ? days[hoverIdx] : null);
	const cursorX = $derived(
		hoverIdx !== null && chart?.hits[hoverIdx] ? chart.hits[hoverIdx].x : null
	);

	/** @param {PointerEvent} ev */
	function onChartMove(ev) {
		if (!days.length) return;
		const rect = /** @type {SVGSVGElement} */ (ev.currentTarget).getBoundingClientRect();
		if (rect.width <= 0) return;
		const ratio = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
		hoverIdx = Math.min(days.length - 1, Math.max(0, Math.round(ratio * (days.length - 1))));
	}
</script>

<div class="cw-socle traffic-socle" class:can-grow={allowGrow}>
	<div class="sec-head">
		<b>{t('Trafic · 14 jours')}</b>
		<span class="rule"></span>
		<span class="meta">{t('vues & clones / jour')}</span>
	</div>

	<div class="traffic-box">
		<div class="traffic-summary">
			<span class="tr-metric">
				<i class="tr-swatch" style:--c="var(--acc)"></i>
				<b>{fmtInt(traffic.viewsTotal)}</b>
				<span>{t('vues ({n} u.)', { n: fmtInt(traffic.viewsUniques) })}</span>
			</span>
			<span class="tr-metric">
				<i class="tr-swatch dashed" style:--c="var(--sec)"></i>
				<b>{fmtInt(traffic.clonesTotal)}</b>
				<span>{t('clones ({n} u.)', { n: fmtInt(traffic.clonesUniques) })}</span>
			</span>
		</div>

		{#if chart}
			<div class="traffic-chart-wrap">
				<div class="traffic-plot">
					<svg
						class="traffic-svg"
						viewBox="0 0 {W} {H}"
						preserveAspectRatio="none"
						role="img"
						aria-label={t('Courbe vues et clones sur 14 jours')}
						onpointermove={onChartMove}
						onpointerleave={() => (hoverIdx = null)}
					>
						<line
							x1={padL}
							y1={padT}
							x2={W - padR}
							y2={padT}
							stroke="var(--color-line-soft)"
							stroke-width="1"
							vector-effect="non-scaling-stroke"
						/>
						<line
							x1={padL}
							y1={(padT + H - padB) / 2}
							x2={W - padR}
							y2={(padT + H - padB) / 2}
							stroke="var(--color-line-soft)"
							stroke-width="1"
							stroke-dasharray="3 4"
							vector-effect="non-scaling-stroke"
						/>
						<line
							x1={padL}
							y1={H - padB}
							x2={W - padR}
							y2={H - padB}
							stroke="var(--color-line)"
							stroke-width="1"
							vector-effect="non-scaling-stroke"
						/>

						<polygon points={chart.vArea} fill="var(--acc)" fill-opacity="0.14" />
						<polyline
							points={chart.vLine}
							fill="none"
							stroke="var(--acc)"
							stroke-width="2"
							vector-effect="non-scaling-stroke"
							class="views-line"
						/>

						<polygon points={chart.cArea} fill="var(--sec)" fill-opacity="0.10" />
						<polyline
							points={chart.cLine}
							fill="none"
							stroke="var(--sec)"
							stroke-width="1.8"
							stroke-dasharray="5 3"
							vector-effect="non-scaling-stroke"
						/>

						{#if cursorX !== null}
							<line
								x1={cursorX}
								y1={padT}
								x2={cursorX}
								y2={H - padB}
								stroke="var(--color-bright)"
								stroke-width="1"
								stroke-dasharray="2 2"
								vector-effect="non-scaling-stroke"
							/>
						{/if}
					</svg>
					<span
						class="traffic-peak-dot"
						style:left="{chart.peakLeftPct}%"
						style:top="{chart.peakTopPct}%"
						aria-hidden="true"
					></span>
				</div>
				<div class="traffic-axis">
					<span>{chart.startLabel}</span>
					<span>{chart.endLabel}</span>
				</div>
				<div class="traffic-hover-tip">
					{#if hoveredDay}
						{t('{day} : {views} vues ({vu} u.) · {clones} clones ({cu} u.)', {
							day: shortDay(hoveredDay.date),
							views: fmtInt(hoveredDay.views),
							vu: fmtInt(hoveredDay.viewsUniques),
							clones: fmtInt(hoveredDay.clones),
							cu: fmtInt(hoveredDay.clonesUniques)
						})}
					{:else}
						{t('Pic : {n} vues · rétention 14 j', { n: fmtInt(chart.peakVal) })}
					{/if}
				</div>
			</div>
		{/if}

		{#if referrers.length || paths.length}
			<div class="traffic-lists">
				{#if referrers.length}
					<div>
						<h4 class="tr-subhead">{t('Origines (top {n})', { n: referrers.length })}</h4>
						<ul class="tr-items">
							{#each referrers as ref (ref.name)}
								<li class="tr-item">
									<div class="tr-item-top">
										<span class="tr-name">{ref.name}</span>
										<span class="tr-val"
											>{fmtInt(ref.count)}
											<span class="uniq">({fmtInt(ref.uniques)} u.)</span></span
										>
									</div>
									<div class="tr-bar">
										<i
											style:width="{Math.round((ref.count / maxRef) * 100)}%"
											style:--bar-c="var(--acc)"
										></i>
									</div>
								</li>
							{/each}
						</ul>
					</div>
				{/if}
				{#if paths.length}
					<div>
						<h4 class="tr-subhead">{t('Pages vues (top {n})', { n: paths.length })}</h4>
						<ul class="tr-items">
							{#each paths as item (item.path)}
								<li class="tr-item">
									<div class="tr-item-top">
										<span class="tr-name">{item.path}</span>
										<span class="tr-val"
											>{fmtInt(item.count)}
											<span class="uniq">({fmtInt(item.uniques)} u.)</span></span
										>
									</div>
									<div class="tr-bar">
										<i
											style:width="{Math.round((item.count / maxPath) * 100)}%"
											style:--bar-c="var(--sec)"
										></i>
									</div>
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</div>

<style>
	.traffic-socle {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.6rem 0.7rem;
		min-height: 0;
		container-type: inline-size;
		container-name: git-traffic;
	}
	.traffic-socle.can-grow {
		flex: 1 1 auto;
		max-height: 32rem;
	}
	.sec-head {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--color-label);
	}
	.sec-head b {
		color: var(--color-ink);
		font-weight: 700;
		white-space: nowrap;
	}
	.sec-head .rule {
		flex: 1;
		height: 1px;
		background: var(--color-line-soft);
	}
	.sec-head .meta {
		color: var(--color-label);
		text-transform: none;
		letter-spacing: 0.04em;
		white-space: nowrap;
	}
	.traffic-box {
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-height: 0;
	}
	.traffic-summary {
		flex: 0 0 auto;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.3rem 0.75rem;
		font-family: var(--font-mono);
		font-size: 0.72rem;
	}
	.tr-metric {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.tr-swatch {
		display: inline-block;
		width: 0.75rem;
		height: 3px;
		background: var(--c);
	}
	.tr-swatch.dashed {
		background: repeating-linear-gradient(90deg, var(--c) 0 4px, transparent 4px 7px);
	}
	.tr-metric b {
		color: var(--color-bright);
		font-size: 0.82rem;
	}
	.tr-metric span {
		color: var(--color-label);
	}
	.traffic-chart-wrap {
		flex: 1.2 1 auto;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		min-height: 6.2rem;
	}
	.traffic-plot {
		position: relative;
		flex: 1 1 auto;
		min-height: 4.2rem;
	}
	.traffic-svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.views-line {
		filter: var(
			--no-glow,
			drop-shadow(0 0 calc(4px * var(--glow)) color-mix(in srgb, var(--acc) 65%, transparent))
		);
	}
	.traffic-peak-dot {
		position: absolute;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--acc);
		border: 1.5px solid #000;
		transform: translate(-50%, -50%);
		pointer-events: none;
		box-shadow: var(--no-glow, 0 0 calc(6px * var(--glow)) var(--acc));
	}
	.traffic-axis {
		flex: 0 0 auto;
		display: flex;
		justify-content: space-between;
		gap: 0.6rem;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		color: var(--color-label);
	}
	.traffic-hover-tip {
		flex: 0 0 auto;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		color: var(--color-bright);
		min-height: 1rem;
	}
	.traffic-lists {
		flex: 0 1 auto;
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		align-items: start;
		gap: 0.7rem;
		padding-top: 0.45rem;
		border-top: 1px solid var(--color-line-soft);
		min-width: 0;
	}
	.traffic-lists > div {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.tr-subhead {
		flex: 0 0 auto;
		font-family: var(--font-mono);
		font-size: 0.66rem;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		color: var(--color-label);
		margin: 0 0 0.3rem;
	}
	.tr-items {
		flex: 0 0 auto;
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		gap: 0.36rem;
	}
	.tr-item {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		min-width: 0;
	}
	.tr-item-top {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.1rem 0.4rem;
		min-width: 0;
	}
	.tr-name {
		color: var(--color-bright);
		word-break: normal;
		overflow-wrap: break-word;
		min-width: 0;
	}
	.tr-val {
		color: var(--color-label);
		white-space: nowrap;
		margin-left: auto;
		flex: none;
	}
	.uniq {
		opacity: 0.8;
	}
	.tr-bar {
		height: 2px;
		background: var(--color-line-soft);
		width: 100%;
	}
	.tr-bar > i {
		display: block;
		height: 100%;
		background: var(--bar-c, var(--acc));
	}
	@container git-traffic (max-width: 390px) {
		.traffic-lists {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.55rem;
		}
	}
</style>
