<script>
	import { locale, t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { range?: number, hide?: string[] },
	 *   onrange?: (range: number | null) => Promise<string>,
	 *   onenergy?: (patch: { currency?: string | null, pricePerKwh?: number | null, offPeakPrice?: number | null, offPeakHours?: string | null, tariffEntity?: string | null }) => Promise<string>,
	 *   onhide?: (hide: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, options = {}, onrange, onenergy, onhide } = $props();
	const hidden = $derived(hiddenOf('energy', options.hide));
	const uid = $props.id();

	const RANGES = [1, 24, 168];
	const range = $derived(RANGES.includes(options.range ?? 24) ? (options.range ?? 24) : 24);
	/** @type {Record<number, { label: string, axis: string }>} */
	const RANGE_LABELS = {
		1: { label: '1 H', axis: '−1 h' },
		24: { label: '24 H', axis: '−24 h' },
		168: {
			get label() {
				return t('7 J');
			},
			get axis() {
				return t('−7 j');
			}
		}
	};

	const rawPoints = $derived(
		/** @type {(number | null)[]} */ (data?.ranges?.[range] ?? data?.history?.points ?? [])
	);
	const points = $derived.by(() => {
		const first = rawPoints.findIndex((v) => typeof v === 'number' && Number.isFinite(v));
		return first > 0 && rawPoints.length - first >= 2 ? rawPoints.slice(first) : rawPoints;
	});
	const numericPoints = $derived(points.filter((v) => typeof v === 'number' && Number.isFinite(v)));
	const stats = $derived.by(() => {
		if (!numericPoints.length) return { min: 0, max: 100, avg: 0 };
		const min = Math.min(.../** @type {number[]} */ (numericPoints));
		const max = Math.max(.../** @type {number[]} */ (numericPoints));
		const avg =
			/** @type {number[]} */ (numericPoints).reduce((a, b) => a + b, 0) / numericPoints.length;
		return { min, max: max === min ? min + 10 : max, avg };
	});

	const W = 280;
	const H = 64;
	const linePath = $derived.by(() => {
		const len = points.length;
		if (len < 2) return '';
		const { min, max } = stats;
		const span = max - min || 1;
		let d = '';
		let pen = false;
		for (let i = 0; i < len; i++) {
			const val = points[i];
			if (typeof val !== 'number' || !Number.isFinite(val)) {
				pen = false;
				continue;
			}
			const x = (i / (len - 1)) * W;
			const y = H - 4 - ((val - min) / span) * (H - 8);
			d += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
			pen = true;
		}
		return d.trim();
	});

	const areaPath = $derived.by(() => {
		if (!linePath || points.length < 2) return '';
		const first = points.findIndex((v) => typeof v === 'number');
		let last = -1;
		for (let i = points.length - 1; i >= 0; i--) {
			if (typeof points[i] === 'number') {
				last = i;
				break;
			}
		}
		if (first === -1 || last <= first) return '';
		const x0 = ((first / (points.length - 1)) * W).toFixed(1);
		const x1 = ((last / (points.length - 1)) * W).toFixed(1);
		return `${linePath} L${x1},${H} L${x0},${H} Z`;
	});

	const currency = $derived(data?.currency || '€');
	/** Un nombre à l'écriture de la langue ; sans `digits`, avec ses propres décimales. @param {number} n @param {number} [digits] */
	const number = (n, digits) =>
		n.toLocaleString(locale(), {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits ?? 20
		});
	/** @param {number | null | undefined} val @param {number} [digits] */
	const money = (val, digits = 2) =>
		val === null || val === undefined ? '—' : `${number(val, digits)} ${currency}`;
	/** @param {number | null | undefined} w */
	const fmtWatts = (w) => {
		if (w === null || w === undefined) return '—';
		if (w >= 1000) return `${number(w / 1000, 2)} kW`;
		return `${Math.round(w)} W`;
	};

	const KIND_LABELS = /** @type {Record<string, string>} */ ({
		ups: 'UPS',
		shelly: 'SHELLY',
		node: 'RAPL',
		home: 'HA'
	});

	/* ---------- Réglages de tarif depuis la roue crantée ---------- */
	/** Les réglages écrits dans le YAML, quel que soit le tarif actif. @type {Record<string, string | number | undefined>} */
	const saved = $derived(data?.tariffSettings ?? {});
	/** @typedef {'currency' | 'pricePerKwh' | 'offPeakPrice' | 'offPeakHours' | 'tariffEntity'} TariffKey */
	/** Les champs modifiés, et eux seuls : une relecture de la carte n'y touche pas. @type {Partial<Record<TariffKey, string>>} */
	let draft = $state({});
	let tariffBusy = $state(false);
	let tariffMessage = $state('');

	/** @param {TariffKey} key */
	const savedText = (key) => {
		const value = saved[key] ?? (key === 'currency' ? '€' : '');
		return typeof value === 'number' ? number(value) : value;
	};
	/** @param {TariffKey} key */
	const shown = (key) => draft[key] ?? savedText(key);

	/** @param {MouseEvent} event @param {number} value */
	async function chooseRange(event, value) {
		const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]');
		if (!onrange || value === range) return /** @type {HTMLElement} */ (menu)?.hidePopover();
		await onrange(value === 24 ? null : value);
		/** @type {HTMLElement} */ (menu)?.hidePopover();
	}

	/** @param {SubmitEvent} event */
	async function saveTariff(event) {
		event.preventDefault();
		if (!onenergy || tariffBusy) return;
		tariffMessage = '';
		const sent = { ...draft };
		/** @type {Record<string, string | number | null>} */
		const patch = {};
		for (const [key, typed] of /** @type {[TariffKey, string][]} */ (Object.entries(sent))) {
			const text = typed.trim();
			/** @type {string | number | null} */
			let value = text || null;
			if (text && (key === 'pricePerKwh' || key === 'offPeakPrice')) {
				value = Number(text.replace(',', '.'));
				if (!Number.isFinite(value) || value < 0) {
					tariffMessage = t('Tarif invalide (nombre attendu).');
					return;
				}
			}
			if (text !== savedText(key) && value !== (saved[key] ?? null)) patch[key] = value;
		}
		const changed = Object.keys(patch).length > 0;
		tariffBusy = true;
		const err = changed ? await onenergy(patch) : '';
		tariffBusy = false;
		tariffMessage = err || (changed ? t('Tarif enregistré.') : t('Rien à enregistrer.'));
		if (err) return;
		for (const key of /** @type {TariffKey[]} */ (Object.keys(sent)))
			if (draft[key] === sent[key]) delete draft[key];
	}
</script>

{#snippet actions()}
	{#if onrange}
		<CardMenu
			id="energy-range-{uid}"
			label={RANGE_LABELS[range]?.label ?? '24 H'}
			title={t('Durée de la courbe : {range}', { range: RANGE_LABELS[range]?.label ?? '24 H' })}
		>
			{#each RANGES as r (r)}
				<button
					type="button"
					class="cw-card-action text-left"
					aria-pressed={r === range}
					onclick={(e) => chooseRange(e, r)}>{RANGE_LABELS[r].label}</button
				>
			{/each}
		</CardMenu>
	{/if}
	{#if onenergy || onhide}
		<CardGear title={t('Options d’Énergie')} fields={CARD_FIELDS.energy} {hidden} {onhide}>
			{#if onenergy}
				<form class="tariff-form font-mono" onsubmit={saveTariff}>
					<div class="form-head cw-label">{t('TARIF ÉLECTRIQUE')}</div>
					<label class="field">
						<span>{t('Entité HA (prioritaire)')}</span>
						<input
							type="text"
							class="cw-input"
							placeholder="sensor.tarif_edf_tempo"
							bind:value={() => shown('tariffEntity'), (text) => (draft.tariffEntity = text)}
						/>
					</label>
					<div class="row-2">
						<label class="field">
							<span>{t('Tarif fixe / kWh')}</span>
							<input
								type="text"
								class="cw-input"
								placeholder={number(0.2516)}
								bind:value={() => shown('pricePerKwh'), (text) => (draft.pricePerKwh = text)}
							/>
						</label>
						<label class="field dev">
							<span>{t('Devise')}</span>
							<input
								type="text"
								class="cw-input"
								placeholder="€"
								bind:value={() => shown('currency'), (text) => (draft.currency = text)}
							/>
						</label>
					</div>
					<div class="row-2">
						<label class="field">
							<span>{t('Tarif HC / kWh')}</span>
							<input
								type="text"
								class="cw-input"
								placeholder={number(0.2068)}
								bind:value={() => shown('offPeakPrice'), (text) => (draft.offPeakPrice = text)}
							/>
						</label>
						<label class="field">
							<span>{t('Plage HC')}</span>
							<input
								type="text"
								class="cw-input"
								placeholder="22-6"
								bind:value={() => shown('offPeakHours'), (text) => (draft.offPeakHours = text)}
							/>
						</label>
					</div>
					{#if tariffMessage}<p class="form-msg">{tariffMessage}</p>{/if}
					<button type="submit" class="cw-card-action save-btn" disabled={tariffBusy}>
						{tariffBusy ? '…' : t('ENREGISTRER LE TARIF')}
					</button>
				</form>
			{/if}
		</CardGear>
	{/if}
{/snippet}

<Panel
	tag={t('ÉNERGIE')}
	{status}
	hasData={!!data}
	tagAction={onrange || onenergy || onhide ? actions : undefined}
>
	<div class="wrap font-mono">
		<div class="hero">
			<div class="kpi">
				<span class="cw-label">{t('PUISSANCE')}</span>
				<strong class="watts">{fmtWatts(data?.totalWatts)}</strong>
				<small class="sub">
					{#if data?.hourlyCost !== null && data?.hourlyCost !== undefined}
						{money(data.hourlyCost, 3)}/h
					{:else}
						{t('en direct')}
					{/if}
				</small>
			</div>

			<div class="kpi">
				<span class="cw-label">{t('AUJOURD’HUI')}</span>
				<strong>{number(data?.todayKwh ?? 0)} kWh</strong>
				<small class="sub">{money(data?.todayCost)}</small>
			</div>

			{#if !hidden.has('projection')}
				<div class="kpi">
					<span class="cw-label">{t('MOIS · EST. 30 J')}</span>
					<strong>{number(data?.monthKwh ?? 0)} kWh</strong>
					<small class="sub">
						{#if data?.projectedMonthlyCost !== null && data?.projectedMonthlyCost !== undefined}
							~{money(data.projectedMonthlyCost, 0)}/{t('mois')}
						{:else}
							{t('tarif non réglé')}
						{/if}
					</small>
				</div>
			{/if}
		</div>

		{#if data?.tariff?.price !== null && data?.tariff?.price !== undefined}
			<div class="tariff-bar">
				<span class="badge" class:ha={data.tariff.source === 'homeassistant'}>
					{data.tariff.source === 'homeassistant'
						? 'HA'
						: data.tariff.source === 'off-peak'
							? 'HC'
							: t('FIXE')}
				</span>
				<span class="tariff-label">{data.tariff.label}</span>
				<span class="rate">{money(data.tariff.price, 4)}/kWh</span>
			</div>
		{/if}

		{#if !hidden.has('curve')}
			<div class="chart">
				{#if numericPoints.length >= 2 && linePath}
					<svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true">
						{#if areaPath}<path d={areaPath} class="area" />{/if}
						<path d={linePath} class="line" />
					</svg>
					<div class="axis">
						<span>{RANGE_LABELS[range]?.axis ?? '−24 h'}</span>
						<span
							>{t('moy {avg} W · max {max} W', {
								avg: Math.round(stats.avg),
								max: Math.round(stats.max)
							})}</span
						>
					</div>
				{:else}
					<p class="empty-curve">{t('courbe de conso : premier relevé en cours')}</p>
				{/if}
			</div>
		{/if}

		{#if !hidden.has('sources')}
			{#if data?.sources?.length}
				<ul class="sources">
					{#each data.sources as item (item.id)}
						<li class="src-row" title={item.detail || item.name}>
							<span class="src-top">
								<span class="src-name cw-clip"><span>{item.name}</span></span>
								<span class="src-kind">{KIND_LABELS[item.kind] ?? item.kind.toUpperCase()}</span>
								<span class="src-w">{item.estimated ? '≈ ' : ''}{fmtWatts(item.watts)}</span>
							</span>
							<span class="src-bar-row">
								<span class="track" aria-hidden="true">
									<i style="width:{Math.max(2, item.share)}%"></i>
								</span>
								<span class="src-meta">
									{item.share}%{#if item.dailyCost !== null}{' · '}{t('{cost}/j', {
											cost: money(item.dailyCost)
										})}{/if}
								</span>
							</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="empty">
					{t('Aucune source de puissance (NUT, apcupsd, Shelly, RAPL ou Home Assistant).')}
				</p>
			{/if}
		{/if}
	</div>
</Panel>

<style>
	.wrap {
		container-type: inline-size;
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 0.45rem;
		min-width: 0;
		min-height: 0;
		overflow-x: hidden;
		font-size: 0.72rem;
	}
	.hero {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(5.6rem, 1fr));
		gap: 0.35rem;
	}
	.kpi .cw-label {
		font-size: 0.56rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.kpi {
		min-width: 0;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		gap: 0.08rem;
		padding: 0.28rem 0.42rem;
		border: 1px solid color-mix(in srgb, var(--color-line) 70%, transparent);
		background: color-mix(in srgb, var(--color-surface, #000) 45%, transparent);
	}
	.kpi strong {
		color: var(--color-bright);
		font-size: 0.92rem;
		font-variant-numeric: tabular-nums;
	}
	.kpi .watts {
		color: var(--acc);
	}
	.sub {
		color: var(--color-label);
		font-size: 0.62rem;
		font-variant-numeric: tabular-nums;
	}
	.tariff-bar {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.22rem 0.45rem;
		border-left: 2px solid var(--acc);
		background: color-mix(in srgb, var(--acc) 7%, transparent);
		color: var(--color-label);
		font-size: 0.62rem;
	}
	.tariff-bar .badge {
		padding: 0.05rem 0.3rem;
		border: 1px solid var(--color-line);
		color: var(--color-bright);
		font-size: 0.56rem;
		letter-spacing: 0.08em;
	}
	.tariff-bar .badge.ha {
		border-color: color-mix(in srgb, var(--acc) 55%, transparent);
		color: var(--acc);
	}
	.tariff-label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tariff-bar .rate {
		margin-left: auto;
		color: var(--color-bright);
		white-space: nowrap;
	}
	.chart {
		display: flex;
		flex-direction: column;
		gap: 0.18rem;
	}
	.chart svg {
		width: 100%;
		height: 3.4rem;
		overflow: visible;
	}
	.chart .line {
		fill: none;
		stroke: var(--acc);
		stroke-width: 1.6;
		vector-effect: non-scaling-stroke;
	}
	.chart .area {
		fill: color-mix(in srgb, var(--acc) 16%, transparent);
	}
	.axis {
		display: flex;
		justify-content: space-between;
		color: var(--color-label);
		font-size: 0.58rem;
	}
	.empty-curve,
	.empty {
		margin: 0;
		padding: 0.4rem 0;
		color: var(--color-label);
		font-size: 0.66rem;
	}
	.sources {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 0.38rem;
	}
	.src-row {
		display: flex;
		flex-direction: column;
		gap: 0.16rem;
	}
	.src-top {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}
	.src-name {
		flex: 1 1 auto;
		min-width: 0;
		padding-right: 0.15rem;
		color: var(--color-ink);
	}
	.src-kind {
		flex: none;
		padding: 0 0.25rem;
		border: 1px solid color-mix(in srgb, var(--color-line) 75%, transparent);
		color: var(--color-label);
		font-size: 0.54rem;
		letter-spacing: 0.08em;
	}
	.src-w {
		flex: none;
		color: var(--color-bright);
		font-variant-numeric: tabular-nums;
	}
	.src-bar-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.track {
		flex: 1;
		height: 3px;
		background: color-mix(in srgb, var(--color-line) 50%, transparent);
	}
	.track i {
		display: block;
		height: 100%;
		background: var(--acc);
	}
	.src-meta {
		flex: none;
		color: var(--color-label);
		font-size: 0.58rem;
		font-variant-numeric: tabular-nums;
	}
	.tariff-form {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.35rem 0 0.6rem;
		border-bottom: 1px solid var(--color-line-soft);
		margin-bottom: 0.45rem;
	}
	.form-head {
		font-size: 0.58rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.16rem;
		font-size: 0.62rem;
		color: var(--color-label);
	}
	.field input {
		width: 100%;
		padding: 0.22rem 0.4rem;
		font-size: 0.68rem;
	}
	.row-2 {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.4rem;
	}
	.form-msg {
		margin: 0;
		color: var(--acc);
		font-size: 0.6rem;
	}
	.save-btn {
		align-self: flex-end;
	}
</style>
