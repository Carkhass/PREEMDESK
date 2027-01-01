<script>
	import { formatUptime } from '#lib/format.js';
	import { locale, t } from '#lib/i18n/t.js';
	import { instrumentTag, tileDataKey } from '#lib/panels.js';
	import { formatSwitchBitrate } from '#lib/providers/snmp.js';
	import Beat from '#lib/widgets/node/Beat.svelte';
	import Level from '#lib/widgets/node/Level.svelte';
	import Matrix from '#lib/widgets/node/Matrix.svelte';
	import Ridges from '#lib/widgets/node/Ridges.svelte';
	import Scope from '#lib/widgets/node/Scope.svelte';
	import { summaryOf } from '#lib/widgets/summary.js';

	/** Rayon de l'anneau dans son repère de 100 (identique à la carte Hyperviseur). */
	const RING_RADIUS = 45.75;

	/**
	 * Afficheur de panel LCD / mini-écran Preemdesk : réutilise le vrai design system (`cw-panel`
	 * à angles coupés, étiquettes `cw-tag` diagonales sans espace autour de `//`, barres crantées
	 * ou néon, anneaux lumineux et tracés CPU/RAM, Rajdhani + JetBrains Mono), avec redimensionnement
	 * fluide par `@container` (`cqw`/`cqh`) pour remplir chaque case sans espace perdu. Utilisé à la
	 * fois sur `/panel/<id>` et en aperçu live dans le Studio `/panels`.
	 * @type {{
	 *   panel: any,
	 *   widgets: Record<string, { data: any, status: string }>,
	 *   title?: string,
	 *   gaugeStyle?: 'segments' | 'neon',
	 *   page?: number,
	 *   onpage?: (idx: number) => void,
	 *   editable?: boolean,
	 *   selectedTile?: number,
	 *   onselect?: (idx: number) => void,
	 *   simulateAlarm?: boolean,
	 *   ondismissalarm?: () => void
	 * }}
	 */
	let {
		panel,
		widgets = {},
		title = 'MY//HOMELAB',
		gaugeStyle = 'segments',
		page = 0,
		onpage,
		editable = false,
		selectedTile = -1,
		onselect,
		simulateAlarm = false,
		ondismissalarm
	} = $props();

	let now = $state(new Date());
	let dismissedAlertId = $state('');
	let shiftX = $state(0);
	let shiftY = $state(0);

	// Horloge mise à jour chaque seconde (pour la tuile Horloge et la micro-en-tête).
	$effect(() => {
		const timer = setInterval(() => {
			now = new Date();
		}, 1000);
		return () => clearInterval(timer);
	});

	// Léger décalage périodique anti-marquage (OLED / LCD), coupé dans le studio et si shift === false.
	$effect(() => {
		if (editable || panel?.shift === false) {
			shiftX = 0;
			shiftY = 0;
			return;
		}
		if (
			typeof matchMedia === 'function' &&
			matchMedia('(prefers-reduced-motion: reduce)').matches
		) {
			return;
		}
		const steps = [
			[0, 0],
			[2, 1],
			[1, -2],
			[-2, -1],
			[-1, 2]
		];
		let i = 0;
		const timer = setInterval(() => {
			i = (i + 1) % steps.length;
			[shiftX, shiftY] = steps[i];
		}, 120_000);
		return () => clearInterval(timer);
	});

	const pages = $derived(/** @type {any[]} */ (panel?.pages ?? []));
	const pageIndex = $derived(
		pages.length ? ((page % pages.length) + pages.length) % pages.length : 0
	);
	const activePage = $derived(pages[pageIndex] ?? { name: '', tiles: [] });
	const multiPage = $derived(pages.length > 1);
	const showArrows = $derived(multiPage && panel?.arrows !== false);

	// Rotation automatique des pages (hors mode studio), réinitialisée si l'utilisateur change de page.
	$effect(() => {
		const sec = Number(panel?.rotate ?? 0);
		if (editable || !multiPage || !sec || sec < 5) return;
		// Dépendance volontaire sur `pageIndex` pour repartir de zéro après un clic sur ‹ ou ›.
		void pageIndex;
		const timer = setTimeout(() => {
			onpage?.((pageIndex + 1) % pages.length);
		}, sec * 1000);
		return () => clearTimeout(timer);
	});

	/** @param {number} delta */
	function stepPage(delta) {
		if (!multiPage) return;
		onpage?.((pageIndex + delta + pages.length) % pages.length);
	}

	// Glissement tactile gauche/droite pour feuilleter les pages sur écran tactile.
	let touchStartX = 0;
	/** @param {TouchEvent} event */
	function onTouchStart(event) {
		if (editable || !multiPage || event.touches.length !== 1) return;
		touchStartX = event.touches[0].clientX;
	}
	/** @param {TouchEvent} event */
	function onTouchEnd(event) {
		if (editable || !multiPage || !touchStartX) return;
		const dx = (event.changedTouches[0]?.clientX ?? touchStartX) - touchStartX;
		touchStartX = 0;
		if (Math.abs(dx) >= 48) stepPage(dx < 0 ? 1 : -1);
	}

	const alertsWidget = $derived(widgets.alerts);
	const activeAlerts = $derived(
		/** @type {any[]} */ (alertsWidget?.data?.alerts ?? []).filter((a) => !a.muted)
	);
	const criticalAlert = $derived(activeAlerts.find((a) => a.severity === 'critical') ?? null);
	const hasCriticalAlarm = $derived(
		panel?.alertFullscreen !== false &&
			(simulateAlarm || (criticalAlert !== null && criticalAlert.id !== dismissedAlertId))
	);
	const showCriticalOverlay = $derived(!editable && hasCriticalAlarm);
	const showPreviewAlertBanner = $derived(editable && hasCriticalAlarm);

	// Si l'incident critique disparaît, on oublie le masquage manuel pour le prochain incident.
	$effect(() => {
		if (!criticalAlert) dismissedAlertId = '';
	});

	function dismissOverlay() {
		if (simulateAlarm) {
			ondismissalarm?.();
		} else if (criticalAlert) {
			dismissedAlertId = criticalAlert.id;
		}
	}

	const timeParts = $derived.by(() => {
		const hh = String(now.getHours()).padStart(2, '0');
		const mm = String(now.getMinutes()).padStart(2, '0');
		const ss = String(now.getSeconds()).padStart(2, '0');
		return { hm: `${hh}:${mm}`, ss };
	});
	const dateShort = $derived(
		now
			.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })
			.toUpperCase()
	);
	const dateFull = $derived(
		now
			.toLocaleDateString(locale(), {
				weekday: 'long',
				day: 'numeric',
				month: 'short'
			})
			.toUpperCase()
	);

	/** @param {number | null | undefined} value */
	const pct = (value) =>
		typeof value === 'number' && Number.isFinite(value)
			? Math.min(100, Math.max(0, Math.round(value)))
			: null;

	/** @param {number | null | undefined} bytes */
	function bitsPerSec(bytes) {
		return formatSwitchBitrate(bytes);
	}

	/** @param {any} tile */
	function widgetFor(tile) {
		const key = tileDataKey(tile);
		return key
			? (widgets[key] ?? { data: null, status: 'loading' })
			: { data: { clock: true }, status: 'ok' };
	}

	/** @param {any} tile @param {any} w */
	function tileTone(tile, w) {
		if (tile.type === 'clock') return criticalAlert ? 'down' : activeAlerts.length ? 'warn' : 'ok';
		const sev = /** @type {any} */ (w)?.severity;
		if (sev === 'info') return 'ok';
		if (w.status === 'down') return sev === 'warning' ? 'warn' : 'down';
		if (w.status === 'warn') return 'warn';
		const sum = summaryOf(tile.type, w);
		if (sum.level === 'down') return 'down';
		if (sum.level === 'warn') return 'warn';
		return 'ok';
	}

	/** @param {any} tile */
	const tileNeon = (tile) => (tile?.gaugeStyle ?? panel?.gaugeStyle ?? gaugeStyle) === 'neon';

	/** @param {any} p */
	function switchLedClass(p) {
		if (p.state === 'admin_down') return 'adm';
		if (p.state === 'down') return p.watched ? 'down' : '';
		if (p.errDelta > 0 || p.poeFault) return 'err';
		if (p.speed >= 10000) return 'g10';
		if (p.speed >= 2500) return 'g25';
		if (p.speed >= 1000) return 'g1';
		return 'g100';
	}
</script>

{#snippet lcdRing(
	/** @type {number | null} */ value,
	/** @type {string} */ label,
	/** @type {string} */ color,
	/** @type {string} */ detail = '',
	/** @type {string} */ display = ''
)}
	{@const fill = value ?? 0}
	<div class="lcd-gauge" style:--ring={color}>
		<svg class="arc track" viewBox="0 0 100 100" aria-hidden="true">
			<circle cx="50" cy="50" r={RING_RADIUS} />
		</svg>
		<svg class="arc lit" viewBox="0 0 100 100" aria-hidden="true">
			<circle cx="50" cy="50" r={RING_RADIUS} pathLength="100" stroke-dasharray="{fill} 100" />
		</svg>
		<div class="lcd-gauge-in">
			<div class="lcd-gauge-val" style:color>{display || (value != null ? `${value}%` : '—')}</div>
			{#if label}<div class="lcd-gauge-lbl">{label}</div>{/if}
			{#if detail}<div class="lcd-gauge-det">{detail}</div>{/if}
		</div>
	</div>
{/snippet}

<div
	class="lcd-root"
	role="region"
	aria-label={panel?.name || title}
	style:--lcd-shift="{shiftX}px {shiftY}px"
	ontouchstart={onTouchStart}
	ontouchend={onTouchEnd}
>
	{#if panel?.header}
		<header class="lcd-head font-mono">
			<div class="lcd-head-left">
				<span
					class="head-dot"
					class:down={!!criticalAlert}
					class:warn={!criticalAlert && activeAlerts.length > 0}
					aria-hidden="true"
				></span>
				<span class="head-brand">{title.toUpperCase()}</span>
				{#if activePage.name}<span class="head-page text-label">{activePage.name}</span>{/if}
			</div>
			<div class="lcd-head-right">
				<span
					class="head-state"
					class:down={!!criticalAlert}
					class:warn={!criticalAlert && activeAlerts.length > 0}
				>
					{criticalAlert
						? t('INCIDENT')
						: activeAlerts.length
							? t({ one: '{n} ALERTE', other: '{n} ALERTES' }, { n: activeAlerts.length })
							: t('NOMINAL')}
				</span>
				<span class="head-clock">{timeParts.hm}:{timeParts.ss}</span>
			</div>
		</header>
	{/if}

	<div class="lcd-main">
		{#if showArrows}
			<button
				type="button"
				class="nav-arrow prev font-mono"
				aria-label={t('Page précédente')}
				title={t('Page précédente')}
				onclick={() => stepPage(-1)}>‹</button
			>
		{/if}

		<div
			class="lcd-grid"
			style:grid-template-columns="repeat({panel?.cols ?? 5}, minmax(0, 1fr))"
			style:grid-template-rows="repeat({panel?.rows ?? 1}, minmax(0, 1fr))"
		>
			{#each activePage.tiles ?? [] as tile, idx (`${pageIndex}-${idx}`)}
				{@const w = widgetFor(tile)}
				{@const d = w.data}
				{@const tone = tileTone(tile, w)}
				{@const tag = instrumentTag(tile, d)}
				{@const isNeon = tileNeon(tile)}
				<article
					class="cw-panel inst"
					class:tone-warn={tone === 'warn'}
					class:tone-down={tone === 'down'}
					class:tile-neon={isNeon}
					class:editable
					class:selected={editable && idx === selectedTile}
					style:grid-column="span {Math.min(tile.colSpan ?? 1, panel?.cols ?? 5)}"
					style:grid-row="span {Math.min(tile.rowSpan ?? 1, panel?.rows ?? 1)}"
				>
					{#if editable}
						<button
							type="button"
							class="tile-hit"
							aria-label={tag}
							aria-pressed={idx === selectedTile}
							onclick={() => onselect?.(idx)}
						></button>
					{/if}
					<div class="inst-head">
						<span
							class="cw-tag inst-tag"
							class:long={tag.length > 14}
							style:--tag-len={tag.length}
							title={tag}
						>
							<span class="inst-tag-txt">{tag}</span>
						</span>
						{#if w.status === 'down'}
							{@const sev = /** @type {any} */ (w).severity}
							<span
								class="inst-status font-mono"
								class:down={sev !== 'info' && sev !== 'warning'}
								class:warn={sev === 'warning'}
								class:muted={sev === 'info'}>{t('HORS LIGNE')}</span
							>
						{:else if w.status === 'loading'}
							<span class="inst-status font-mono">…</span>
						{/if}
					</div>

					<div class="inst-body font-mono">
						{#if tile.type === 'clock'}
							<div class="big-val clock-val">{timeParts.hm}<small>:{timeParts.ss}</small></div>
							<div class="tall-extra"><span>{dateFull}</span></div>
						{:else if !d}
							<div class="big-val muted">{w.status === 'loading' ? '…' : '—'}</div>
						{:else if tile.type === 'node'}
							{@const cpu = pct(d.cpu)}
							{@const ram = pct(d.ram)}
							{@const cpuView = tile.cpu ?? 'bars'}
							{@const ramView = tile.ram ?? 'bars'}
							{@const ceiling =
								String(d.ramDetail ?? '')
									.split('/')[1]
									?.trim() ?? ''}
							{@const temp = d.metrics?.find((/** @type {any} */ m) =>
								/temp|cpu|nvme/i.test(m.label)
							)}
							{#if cpuView === 'bars' && ramView === 'bars'}
								<div class="dual-bars">
									<div class="bar-row">
										<div class="bar-meta">
											<span class="bl">CPU</span>
											<span class="bv">{cpu ?? '—'}<small>%</small></span>
										</div>
										<div class="seg-track">
											<div class="seg-fill" style:width="{cpu ?? 0}%"></div>
										</div>
									</div>
									<div class="bar-row">
										<div class="bar-meta">
											<span class="bl">RAM</span>
											<span class="bv sec">{ram ?? '—'}<small>%</small></span>
										</div>
										<div class="seg-track">
											<div class="seg-fill sec" style:width="{ram ?? 0}%"></div>
										</div>
									</div>
									{#if temp}
										<div class="tall-extra">
											<span>{temp.label}</span>
											<b class:warn-c={temp.warn}>{temp.value}</b>
										</div>
									{/if}
								</div>
							{:else if cpuView === 'ring' && ramView === 'ring'}
								<div class="lcd-rings" class:stacked={!!tile.stacked}>
									{@render lcdRing(
										cpu,
										'CPU',
										(cpu ?? 0) >= 90 ? 'var(--color-warn)' : 'var(--acc)',
										temp ? String(temp.value) : ''
									)}
									{@render lcdRing(
										ram,
										'RAM',
										(ram ?? 0) >= 90 ? 'var(--color-warn)' : 'var(--sec)',
										d.ramDetail ? String(d.ramDetail) : ''
									)}
								</div>
							{:else}
								<div
									class="node-custom"
									class:stacked={!!tile.stacked}
									class:has-bar={cpuView === 'bars' || ramView === 'bars'}
								>
									<!-- CPU -->
									{#if cpuView === 'ring'}
										<div class="nc-ring">
											{@render lcdRing(
												cpu,
												'CPU',
												(cpu ?? 0) >= 90 ? 'var(--color-warn)' : 'var(--acc)',
												temp ? String(temp.value) : ''
											)}
										</div>
									{:else if cpuView === 'bars'}
										<div class="nc-block nc-bar">
											<div class="nc-head">
												<span class="bl">CPU</span>
												<span class="nc-val">{cpu ?? '—'}<small>%</small></span>
											</div>
											<div class="seg-track">
												<div class="seg-fill" style:width="{cpu ?? 0}%"></div>
											</div>
										</div>
									{:else}
										<div class="nc-block nc-trace">
											<div class="nc-head">
												<span class="bl">CPU</span>
												<span class="nc-val" class:warn-c={(cpu ?? 0) >= 90}
													>{cpu ?? '—'}<small>%</small></span
												>
											</div>
											<div
												class="nc-plot"
												class:nc-beat={cpuView === 'beat'}
												class:nc-tall={cpuView === 'ridges'}
											>
												{#if cpuView === 'beat'}
													<Beat value={d.cpu} />
												{:else if cpuView === 'scope'}
													<Scope value={d.cpu} cores={d.cores} />
												{:else}
													<Ridges
														value={d.cpu}
														cores={d.cores}
														history={d.loadHistory}
														source={d.source}
													/>
												{/if}
											</div>
										</div>
									{/if}

									<!-- RAM -->
									{#if ramView === 'ring'}
										<div class="nc-ring">
											{@render lcdRing(
												ram,
												'RAM',
												(ram ?? 0) >= 90 ? 'var(--color-warn)' : 'var(--sec)',
												d.ramDetail ? String(d.ramDetail) : ''
											)}
										</div>
									{:else if ramView === 'bars'}
										<div class="nc-block nc-bar">
											<div class="nc-head">
												<span class="bl">RAM</span>
												<span class="nc-val sec">{ram ?? '—'}<small>%</small></span>
											</div>
											<div class="seg-track">
												<div class="seg-fill sec" style:width="{ram ?? 0}%"></div>
											</div>
										</div>
									{:else}
										<div class="nc-block nc-trace">
											<div class="nc-head">
												<span class="bl">RAM</span>
												{#if d.ramDetail}<span class="nc-det">{d.ramDetail}</span>{/if}
												<span class="nc-val sec" class:warn-c={(ram ?? 0) >= 90}
													>{ram ?? '—'}<small>%</small></span
												>
											</div>
											<div class="nc-plot" class:nc-matrix={ramView === 'matrix'}>
												{#if ramView === 'matrix'}
													<Matrix value={d.ram} parts={d.ramParts} />
												{:else}
													<Level value={d.ram} history={d.ramHistory ?? []} {ceiling} />
												{/if}
											</div>
										</div>
									{/if}
								</div>
							{/if}
						{:else if tile.type === 'services'}
							{@const all = [
								...(d.services ?? []),
								...(d.managers ?? []).flatMap((/** @type {any} */ m) => m.dots ?? [])
							]}
							{@const up = all.filter((/** @type {any} */ s) => s.state === 'up').length}
							{@const downN = all.filter((/** @type {any} */ s) => s.state === 'off').length}
							{@const ratio = all.length ? Math.round((up / all.length) * 100) : 0}
							{@const firstDown = all.find((/** @type {any} */ s) => s.state === 'off')}
							{#if tile.view === 'ring'}
								<div class="lcd-rings single">
									{@render lcdRing(
										ratio,
										t('EN LIGNE'),
										downN > 0 ? 'var(--color-red)' : 'var(--color-green)',
										firstDown ? `× ${firstDown.name}` : `${ratio}%`,
										`${up}/${all.length}`
									)}
								</div>
							{:else}
								<div class="big-val">{up}<small>/{all.length}</small></div>
								{#if all.length}
									<div class="svc-matrix">
										{#each all.slice(0, 30) as svc, si (si)}
											<span
												class="svc-led"
												class:warn={svc.state === 'warn'}
												class:off={svc.state === 'off'}
												class:stopped={svc.state === 'stopped' || svc.state === 'unknown'}
											></span>
										{/each}
									</div>
								{/if}
								{#if firstDown}
									<div class="tall-extra alert">
										<span>× {firstDown.name}</span>
										<b>{t('HORS LIGNE')}</b>
									</div>
								{/if}
							{/if}
						{:else if tile.type === 'switch'}
							{@const s = d.summary ?? { up: 0, total: 0, rx: 0, tx: 0, errors: 0, watchedDown: 0 }}
							{@const ports = d.ports ?? []}
							{#if tile.view === 'compact'}
								<div class="big-val">{s.up}<small>/{s.total} UP</small></div>
								<div class="sw-compact-rates">
									<span class="sec">↓ {bitsPerSec(s.rx)}</span>
									<span class="acc">↑ {bitsPerSec(s.tx)}</span>
								</div>
								{#if d.poe}
									<div class="tall-extra">
										<span>POE</span>
										<b class="acc"
											>⚡ {Math.round(d.poe.usedW)}{d.poe.maxW ? `/${Math.round(d.poe.maxW)}` : ''} W</b
										>
									</div>
								{/if}
							{:else}
								<div class="big-val">{s.up}<small>/{s.total}</small></div>
								{#if ports.length}
									<div
										class="sw-leds"
										style:grid-template-columns="repeat({ports.length > 28
											? 16
											: Math.min(14, Math.max(8, ports.length))}, 1fr)"
									>
										{#each ports.slice(0, 48) as p (p.index)}
											<span class="sw-led {switchLedClass(p)}"></span>
										{/each}
									</div>
								{/if}
								{#if d.poe}
									<div class="tall-extra">
										<span>POE</span>
										<b class="acc"
											>⚡ {Math.round(d.poe.usedW)}{d.poe.maxW ? `/${Math.round(d.poe.maxW)}` : ''} W</b
										>
									</div>
								{/if}
							{/if}
						{:else if tile.type === 'router'}
							{@const downShare =
								d.maxDown && d.down !== null ? Math.min(100, (d.down / d.maxDown) * 100) : 35}
							{@const upShare =
								d.maxUp && d.up !== null ? Math.min(100, (d.up / d.maxUp) * 100) : 20}
							<div class="dual-bars">
								<div class="bar-row">
									<div class="bar-meta">
										<span class="bl">↓ RX</span>
										<span class="bv rate sec">{bitsPerSec(d.down)}</span>
									</div>
									<div class="seg-track">
										<div
											class="seg-fill sec"
											style:width="{d.state === 'up' ? downShare : 0}%"
										></div>
									</div>
								</div>
								<div class="bar-row">
									<div class="bar-meta">
										<span class="bl">↑ TX</span>
										<span class="bv rate acc">{bitsPerSec(d.up)}</span>
									</div>
									<div class="seg-track">
										<div class="seg-fill" style:width="{d.state === 'up' ? upShare : 0}%"></div>
									</div>
								</div>
								{#if d.vpn || d.services}
									<div class="tall-extra">
										<span>{d.vpn ? `VPN ${d.vpn.up}/${d.vpn.total}` : t('Services')}</span>
										<b
											class:warn-c={d.services
												? (d.services.stopped?.length ?? 0) > 0
												: d.vpn && d.vpn.up < d.vpn.total}
											>{d.services
												? `${d.services.running}/${d.services.total} srv`
												: `${d.vpn.up}/${d.vpn.total} UP`}</b
										>
									</div>
								{/if}
							</div>
						{:else if tile.type === 'ups'}
							{@const unit = (d.ups ?? [])[0] ?? d}
							{@const charge = pct(unit.charge)}
							{@const onBat = unit.state === 'battery' || unit.onBattery}
							{@const loadDetail =
								unit.watts != null
									? `${Math.round(unit.watts)} W`
									: unit.load != null
										? `${Math.round(unit.load)} %`
										: ''}
							{#if tile.view === 'ring'}
								<div class="lcd-rings single">
									{@render lcdRing(
										charge,
										onBat ? t('BATTERIE') : t('SECTEUR'),
										onBat ? 'var(--color-red)' : 'var(--color-green)',
										loadDetail
									)}
								</div>
							{:else}
								<div class="big-val" class:down-c={onBat} class:ok-c={!onBat}>
									{charge ?? '—'}<small>%</small>
								</div>
								<div class="seg-track">
									<div
										class="seg-fill"
										class:ok={!onBat}
										class:down-bg={onBat}
										style:width="{charge ?? 0}%"
									></div>
								</div>
								{#if loadDetail}
									<div class="tall-extra" class:alert={onBat}>
										<span>{onBat ? t('SUR BATTERIE') : t('CHARGE')}</span>
										<b>{loadDetail}</b>
									</div>
								{/if}
							{/if}
						{:else if tile.type === 'storage'}
							{@const vols = (d.volumes ?? []).slice(0, 2)}
							{@const smartDisks = (d.disks ?? []).slice(0, 3)}
							{@const multiHost = (d.hosts?.length ?? 0) > 1}
							{#if vols.length}
								{#if tile.view === 'ring'}
									<div class="lcd-rings" class:single={vols.length === 1}>
										{#each vols as vol, vi (vol.host ? `${vol.host}/${vol.name}` : `${vi}:${vol.name}`)}
											{@const p = pct(vol.pct)}
											<!-- Le nom sous l'anneau : un nom long ne tient pas dans le cercle. -->
											<div class="lcd-named">
												<div class="lcd-rings single">
													{@render lcdRing(
														p,
														'',
														(p ?? 0) >= 85
															? 'var(--color-warn)'
															: vi === 1
																? 'var(--sec)'
																: 'var(--acc)',
														vol.value ? String(vol.value) : ''
													)}
												</div>
												<div class="lcd-name">
													{multiHost && vol.host ? `${vol.host} · ${vol.name}` : vol.name}
												</div>
											</div>
										{/each}
									</div>
								{:else}
									<div class="dual-bars">
										{#each vols as vol, vi (vol.host ? `${vol.host}/${vol.name}` : `${vi}:${vol.name}`)}
											<div class="bar-row">
												<div class="bar-meta">
													<span class="bl"
														>{multiHost && vol.host ? `${vol.host} · ${vol.name}` : vol.name}</span
													>
													<span class="bv" class:sec={vi === 1}
														>{pct(vol.pct) ?? '—'}<small>%</small></span
													>
												</div>
												<div class="seg-track">
													<div
														class="seg-fill"
														class:sec={vi === 1}
														class:warn-bg={(vol.pct ?? 0) >= 85}
														style:width="{pct(vol.pct) ?? 0}%"
													></div>
												</div>
											</div>
										{/each}
									</div>
								{/if}
							{:else if smartDisks.length}
								<div class="dual-bars">
									{#each smartDisks as disk, di (disk.host ? `${disk.host}/${disk.name}:${di}` : `${disk.name}:${di}`)}
										<div class="disk-row font-mono">
											<span class="disk-name"
												>{multiHost && disk.host ? `${disk.host} · ${disk.name}` : disk.name}</span
											>
											<span class="disk-stat" class:down-c={disk.health && disk.health !== 'ok'}>
												{#if disk.temp != null}{Math.round(disk.temp)}°C{/if}
												{disk.health === 'failed' ? t('DÉFAUT') : disk.health === 'ok' ? 'OK' : ''}
											</span>
										</div>
									{/each}
								</div>
							{:else}
								<div class="muted font-mono">—</div>
							{/if}
						{:else if tile.type === 'network'}
							{@const sum = summaryOf('network', w)}
							{@const blockedPct = Math.round((sum.ratio ?? 0) * 100)}
							{#if tile.view === 'ring'}
								<div class="lcd-rings single">
									<!-- Le chiffre seul au centre : une phrase y déborderait sur l'anneau. -->
									{@render lcdRing(
										sum.ratio === undefined ? null : blockedPct,
										sum.ratio === undefined ? sum.short || 'DNS' : t('bloquées'),
										'var(--sec)',
										d.stats?.[0]?.value ? String(d.stats[0].value) : ''
									)}
								</div>
							{:else}
								<div class="big-val sec">{sum.short || '—'}</div>
								{#if sum.ratio !== undefined}
									<div class="seg-track">
										<div class="seg-fill sec" style:width="{blockedPct}%"></div>
									</div>
								{/if}
								{#if d.stats?.[0]}
									<div class="tall-extra">
										<span>{d.stats[0].label}</span>
										<b>{d.stats[0].value}</b>
									</div>
								{/if}
							{/if}
						{:else if tile.type === 'weather'}
							<div class="big-val">
								{d.temp != null ? Math.round(d.temp) : '—'}<small>°C</small>
							</div>
							{#if d.label}
								<div class="tall-extra">
									<span>{d.label}</span>
									{#if d.wind != null}<b>{Math.round(d.wind)} km/h</b>{/if}
								</div>
							{/if}
						{:else if tile.type === 'plex-now'}
							{@const stream = (d.streams ?? [])[0]}
							{#if stream}
								<div class="media-title">{stream.title}</div>
								{#if stream.sub}<div class="media-sub sec">{stream.sub}</div>{/if}
								{#if typeof stream.progress === 'number'}
									<div class="seg-track">
										<div class="seg-fill" style:width="{pct(stream.progress)}%"></div>
									</div>
								{/if}
							{:else}
								<div class="big-val word-val muted">{t('AU CALME')}</div>
							{/if}
						{:else if tile.type === 'alerts'}
							{@const count = activeAlerts.length}
							<div
								class="big-val word-val"
								class:ok-c={count === 0}
								class:down-c={!!criticalAlert}
								class:warn-c={count > 0 && !criticalAlert}
							>
								{count === 0
									? t('NOMINAL')
									: t({ one: '{n} ALERTE', other: '{n} ALERTES' }, { n: count })}
							</div>
							{#if activeAlerts[0]}
								<div class="tall-extra alert">
									<span>{activeAlerts[0].title}</span>
								</div>
							{/if}
						{:else}
							<!-- Rendu Instrument générique via summaryOf() pour tous les autres widgets Preemdesk -->
							{@const sum = summaryOf(tile.type, w)}
							<div class="big-val" class:word-val={(sum.short?.length ?? 0) > 6}>
								{sum.short || '—'}
							</div>
							{#if sum.ratio !== undefined}
								<div class="seg-track">
									<div
										class="seg-fill"
										class:ok={sum.tone === 'good'}
										class:sec={sum.tone === 'neutral'}
										style:width="{Math.round(sum.ratio * 100)}%"
									></div>
								</div>
							{/if}
							{#if sum.text}
								<div class="tall-extra"><span>{sum.text}</span></div>
							{/if}
						{/if}
					</div>

					<footer class="inst-foot font-mono">
						{#if tile.type === 'clock'}
							<span>{dateShort}</span>
							<b class:ok-c={!activeAlerts.length} class:down-c={!!criticalAlert}>
								{criticalAlert
									? t('INCIDENT')
									: activeAlerts.length
										? `${activeAlerts.length} ⚠`
										: `● ${t('NOMINAL')}`}
							</b>
						{:else if !d}
							<span>{w.status === 'down' ? t('Source injoignable') : t('Chargement…')}</span>
						{:else if tile.type === 'node'}
							{@const shortLoad =
								d.load || (d.pressure ? String(d.pressure).split('·')[0].trim() : '')}
							<span
								>{typeof d.uptime === 'number'
									? formatUptime(d.uptime)
									: d.uptime || d.name || d.spec || ''}</span
							>
							<b>{shortLoad}</b>
						{:else if tile.type === 'services'}
							{@const all = [
								...(d.services ?? []),
								...(d.managers ?? []).flatMap((/** @type {any} */ m) => m.dots ?? [])
							]}
							{@const downN = all.filter((/** @type {any} */ s) => s.state === 'off').length}
							{@const upN = all.filter((/** @type {any} */ s) => s.state === 'up').length}
							<span class:down-c={downN > 0}>
								{downN
									? t({ one: '{n} panne', other: '{n} pannes' }, { n: downN })
									: t('Tout en ligne')}
							</span>
							<b>{all.length ? `${Math.round((upN / all.length) * 100)}%` : '—'}</b>
						{:else if tile.type === 'switch'}
							<span class="sec">↓ {bitsPerSec(d.summary?.rx)}</span>
							<b
								class:down-c={(d.summary?.watchedDown ?? 0) > 0}
								class:warn-c={(d.summary?.errors ?? 0) > 0}
							>
								{#if (d.summary?.watchedDown ?? 0) > 0}
									{t({ one: '{n} tombé', other: '{n} tombés' }, { n: d.summary.watchedDown })}
								{:else if (d.summary?.errors ?? 0) > 0}
									{t('{n} err', { n: d.summary.errors })}
								{:else if d.poe}
									⚡ {Math.round(d.poe.usedW)} W
								{:else}
									0 err
								{/if}
							</b>
						{:else if tile.type === 'router'}
							<span class:ok-c={d.state === 'up'} class:down-c={d.state !== 'up'}>
								● {d.state === 'up' ? t('EN SERVICE') : t('COUPÉE')}
							</span>
							<b>{d.devices?.online != null ? `${d.devices.online} LAN` : ''}</b>
						{:else if tile.type === 'ups'}
							{@const unit = (d.ups ?? [])[0] ?? d}
							<span>{unit.state === 'battery' ? t('BATTERIE') : t('SECTEUR')}</span>
							<b>{unit.runtime != null ? `${Math.round(unit.runtime / 60)} min` : ''}</b>
						{:else if tile.type === 'storage'}
							{@const bad = (d.disks ?? []).filter(
								(/** @type {any} */ k) => k.health && k.health !== 'ok'
							).length}
							<span
								>{d.volumes?.[0]?.value ??
									((d.disks?.length ?? 0)
										? t({ one: '{n} disque', other: '{n} disques' }, { n: d.disks.length })
										: '')}</span
							>
							<b class:ok-c={!bad} class:down-c={bad > 0}>{bad ? `${bad} SMART !` : 'SMART OK'}</b>
						{:else}
							{@const sum = summaryOf(tile.type, w)}
							<span>{sum.text}</span>
						{/if}
					</footer>
				</article>
			{/each}
		</div>

		{#if showArrows}
			<button
				type="button"
				class="nav-arrow next font-mono"
				aria-label={t('Page suivante')}
				title={t('Page suivante')}
				onclick={() => stepPage(1)}>›</button
			>
		{/if}
	</div>

	{#if multiPage}
		<nav class="lcd-pager" aria-label={t('Pages du panel')}>
			{#each pages as p, idx (idx)}
				<button
					type="button"
					class="pager-dot"
					class:active={idx === pageIndex}
					aria-label={p.name || t('Page {n}', { n: idx + 1 })}
					title={p.name || t('Page {n}', { n: idx + 1 })}
					onclick={() => onpage?.(idx)}
				></button>
			{/each}
		</nav>
	{/if}

	{#if showPreviewAlertBanner}
		<button type="button" class="at-banner font-mono" onclick={dismissOverlay}>
			<span class="at-dot" aria-hidden="true"></span>
			<strong>{t('INCIDENT CRITIQUE')}</strong>
			<span class="at-banner-msg">
				{simulateAlarm
					? t('Simulation : racine /mnt/media · 4 conteneurs touchés')
					: criticalAlert?.title?.toUpperCase() || t('INCIDENT CRITIQUE')}
			</span>
			<span class="at-banner-hide">{t('MASQUER')} ✕</span>
		</button>
	{/if}

	{#if showCriticalOverlay}
		<button
			type="button"
			class="alert-takeover"
			onclick={dismissOverlay}
			aria-label={t('Masquer l’alerte plein écran')}
		>
			<div class="at-top font-mono">
				<span class="cw-tag at-badge">{t('INCIDENT CRITIQUE')}</span>
				<span>{timeParts.hm}:{timeParts.ss}</span>
			</div>
			<div class="at-center">
				<div class="at-root">
					{simulateAlarm
						? t('NAS // PARTAGE NFS HORS LIGNE')
						: (criticalAlert?.title ?? t('INCIDENT CRITIQUE'))}
				</div>
				<div class="at-detail font-mono">
					{simulateAlarm
						? t('Simulation : racine /mnt/media · 4 conteneurs touchés')
						: (criticalAlert?.meta ?? '')}
				</div>
				<svg class="at-ecg" viewBox="0 0 600 32" preserveAspectRatio="none" aria-hidden="true">
					<polyline
						fill="none"
						stroke="var(--color-red)"
						stroke-width="2.5"
						points="0,16 140,16 155,16 162,4 170,29 178,16 320,16 332,14 340,18 350,16 600,16"
					/>
				</svg>
			</div>
			<div class="at-foot font-mono">
				<span>{title.toUpperCase()}</span>
				<span>{t('TOUCHER POUR MASQUER')}</span>
			</div>
		</button>
	{/if}
</div>

<style>
	.lcd-root {
		position: relative;
		width: 100%;
		height: 100%;
		background: #000;
		color: var(--color-bright);
		display: flex;
		flex-direction: column;
		overflow: hidden;
		user-select: none;
		translate: var(--lcd-shift, 0 0);
	}

	/* Micro-en-tête 32px optionnelle */
	.lcd-head {
		height: 2rem;
		flex: 0 0 2rem;
		padding: 0 0.75rem;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		border-bottom: 1px solid color-mix(in srgb, var(--acc) 55%, var(--color-line));
		background: rgb(255 255 255 / 0.025);
		font-size: 0.78rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}
	.lcd-head-left,
	.lcd-head-right {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		min-width: 0;
	}
	.head-dot {
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 50%;
		background: var(--color-green);
		flex-shrink: 0;
	}
	.head-dot.warn {
		background: var(--color-warn);
	}
	.head-dot.down {
		background: var(--color-red);
	}
	.head-brand {
		color: var(--acc);
		font-weight: 700;
		white-space: nowrap;
	}
	.head-page {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.head-state {
		color: var(--color-green);
		font-weight: 700;
	}
	.head-state.warn {
		color: var(--color-warn);
	}
	.head-state.down {
		color: var(--color-red);
	}
	.head-clock {
		font-weight: 700;
		color: var(--color-bright);
	}

	.at-banner {
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		padding: 0.35rem 0.75rem;
		border: 0;
		border-bottom: 1px solid var(--color-red);
		background: rgb(42 6 8 / 0.94);
		color: var(--color-bright);
		font-size: 0.7rem;
		text-align: left;
		cursor: pointer;
	}
	.at-banner strong {
		color: var(--color-red);
		letter-spacing: 0.1em;
	}
	.at-banner-msg {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.at-banner-hide {
		flex: none;
		color: var(--color-label);
	}
	.lcd-main {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		align-items: stretch;
	}

	/* Flèches tactiles ‹ / › sur les bords (cible >= 44px, jamais par-dessus les tuiles) */
	.nav-arrow {
		flex: 0 0 2.75rem;
		border: 0;
		border-right: 1px solid var(--color-line-soft);
		background: rgb(255 255 255 / 0.02);
		color: var(--color-label);
		font-size: 1.65rem;
		font-weight: 700;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		transition:
			background 120ms,
			color 120ms;
	}
	.nav-arrow.next {
		border-right: 0;
		border-left: 1px solid var(--color-line-soft);
	}
	.nav-arrow:hover,
	.nav-arrow:active {
		background: color-mix(in srgb, var(--acc) 16%, #000);
		color: var(--acc);
	}

	.lcd-grid {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 0;
		display: grid;
		gap: 0.4rem;
		padding: 0.4rem;
	}

	/* Tuile Instrument : vrai cw-panel (angles coupés + liseré + reflet) + container-type: size */
	.inst {
		--cut: clamp(0.45rem, 3.2cqmin, 0.7rem);
		container-type: size;
		padding: clamp(0.28rem, 2.2cqmin, 0.62rem) clamp(0.38rem, 2.8cqmin, 0.78rem);
		gap: clamp(0.25rem, 2.2cqh, 0.65rem);
		justify-content: space-between;
	}
	.inst.editable {
		cursor: pointer;
	}
	.tile-hit {
		position: absolute;
		inset: 0;
		z-index: 5;
		border: 0;
		background: transparent;
		cursor: pointer;
		padding: 0;
	}
	.inst.selected {
		--edge-c: var(--acc);
		--edge-w: 2px;
	}
	.inst.tone-warn {
		--edge-c: var(--color-warn);
	}
	.inst.tone-down {
		--edge-c: var(--color-red);
	}

	.inst-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-width: 0;
	}
	.inst-tag {
		font-size: clamp(
			0.62rem,
			min(7.2cqmin, calc(86cqw / max(var(--tag-len, 8), 9) * 1.48)),
			1.25rem
		);
		min-height: clamp(1.55rem, 11cqmin, 2.3rem);
		max-width: 100%;
		padding: 0 0.95rem 0 0.55rem;
		letter-spacing: 0.1em;
	}
	.inst-tag.long {
		letter-spacing: 0.04em;
	}
	.inst-tag-txt {
		display: block;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.inst-status {
		font-size: clamp(0.62rem, 5cqmin, 0.85rem);
		letter-spacing: 0.1em;
		color: var(--color-label);
		white-space: nowrap;
	}
	.inst-status.down {
		color: var(--color-red);
		font-weight: 700;
	}

	.inst-body {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: clamp(0.45rem, 4cqh, 1.1rem);
	}

	.big-val {
		font-weight: 700;
		font-size: clamp(1.9rem, min(25cqw, 30cqh), 5.6rem);
		line-height: 0.92;
		color: var(--color-bright);
		letter-spacing: -0.02em;
		white-space: nowrap;
	}
	.big-val.clock-val {
		font-size: clamp(2.1rem, min(25cqw, 36cqh), 6.2rem);
		color: var(--acc);
	}
	.big-val.word-val {
		font-size: clamp(1.35rem, min(16cqw, 24cqh), 3.8rem);
		letter-spacing: 0.05em;
	}
	.big-val small {
		font-size: 0.42em;
		font-weight: 500;
		color: var(--color-label);
		margin-left: 0.15em;
	}

	.dual-bars {
		display: flex;
		flex-direction: column;
		justify-content: space-evenly;
		flex: 1 1 auto;
		gap: clamp(0.5rem, 4.5cqh, 1.35rem);
	}
	.bar-row {
		display: flex;
		flex-direction: column;
		gap: clamp(0.22rem, 2cqh, 0.55rem);
	}
	.bar-meta {
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		min-height: clamp(1.45rem, min(16cqw, 18cqh), 3.1rem);
		gap: 0.5rem;
	}
	.bar-meta .bl {
		font-size: clamp(0.75rem, 5.8cqmin, 1.2rem);
		font-weight: 700;
		color: var(--color-label);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.bar-meta .bv {
		font-size: clamp(1.35rem, min(16cqw, 18cqh), 3.1rem);
		font-weight: 700;
		line-height: 0.95;
		color: var(--color-bright);
		white-space: nowrap;
	}
	.bar-meta .bv.rate {
		font-size: clamp(1rem, min(11cqw, 14cqh), 2.3rem);
	}
	.bar-meta .bv small {
		font-size: 0.46em;
		color: var(--color-label);
		font-weight: 500;
		margin-left: 2px;
	}

	.seg-track {
		height: clamp(0.8rem, 7.2cqh, 1.65rem);
		background: var(--color-line-soft);
		border: 1px solid var(--color-line);
		overflow: hidden;
	}
	.seg-fill {
		--c: var(--acc);
		height: 100%;
		background: var(--acc-fill);
		mask-image: repeating-linear-gradient(
			90deg,
			#000 0,
			#000 10px,
			transparent 10px,
			transparent 13px
		);
		-webkit-mask-image: repeating-linear-gradient(
			90deg,
			#000 0,
			#000 10px,
			transparent 10px,
			transparent 13px
		);
	}
	.seg-fill.sec {
		--c: var(--sec);
		background: var(--sec);
	}
	.seg-fill.ok {
		--c: var(--color-green);
		background: var(--color-green);
	}
	.seg-fill.warn-bg {
		--c: var(--color-warn);
		background: var(--color-warn);
	}
	.seg-fill.down-bg {
		--c: var(--color-red);
		background: var(--color-red);
	}

	/* Barres en mode Néon : trait continu lumineux (même langage que `.gauges-neon .cw-seg`) */
	.tile-neon .seg-track {
		height: clamp(0.45rem, 4.4cqh, 0.9rem);
		border: 0;
		border-radius: 999px;
		background: rgb(255 255 255 / 0.12);
		overflow: visible;
	}
	.tile-neon .seg-fill {
		border-radius: 999px;
		background: var(--c);
		mask-image: none;
		-webkit-mask-image: none;
		box-shadow: var(
			--no-glow,
			0 0 calc(0.35rem * var(--glow, 1))
				color-mix(in srgb, var(--c) min(100%, 100% * var(--glow, 1)), transparent),
			0 0 calc(0.95rem * var(--glow, 1))
				color-mix(in srgb, var(--c) min(100%, 70% * var(--glow, 1)), transparent)
		);
	}

	/* Jauges circulaires (anneaux lumineux, identiques à la carte Hyperviseur) */
	.lcd-rings {
		flex: 1 1 0;
		min-height: 0;
		display: flex;
		align-items: center;
		justify-content: space-around;
		gap: clamp(0.35rem, 3cqmin, 0.9rem);
		container-type: size;
	}
	.lcd-rings.stacked {
		flex-direction: column;
	}
	.lcd-named {
		flex: 1 1 0;
		align-self: stretch;
		min-width: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 0.25rem;
	}
	/* Pas plus haut que large : le nom reste contre son anneau dans une case toute en hauteur. */
	.lcd-named .lcd-rings {
		max-height: 50cqw;
	}
	.lcd-rings.single > .lcd-named .lcd-rings {
		max-height: 100cqw;
	}
	.lcd-name {
		font-size: clamp(0.5rem, 5cqi, 0.85rem);
		line-height: 1.15;
		color: var(--color-label);
		letter-spacing: 0.04em;
		text-align: center;
		text-transform: uppercase;
		text-wrap: balance;
		overflow-wrap: anywhere;
	}
	.lcd-gauge {
		position: relative;
		display: grid;
		/* Sans cela, un texte long élargit la colonne et tout le contenu glisse sur l'anneau. */
		grid-template-columns: 100%;
		place-items: center;
		width: clamp(3.6rem, min(92cqh, 46cqw), 14rem);
		height: clamp(3.6rem, min(92cqh, 46cqw), 14rem);
		border-radius: 50%;
		container: lcdgauge / inline-size;
		flex-shrink: 0;
	}
	.lcd-rings.single .lcd-gauge,
	.nc-ring .lcd-gauge {
		width: clamp(4.2rem, min(96cqh, 92cqw), 16rem);
		height: clamp(4.2rem, min(96cqh, 92cqw), 16rem);
	}
	.lcd-rings.stacked .lcd-gauge {
		width: clamp(3.4rem, min(46cqh, 88cqw), 12rem);
		height: clamp(3.4rem, min(46cqh, 88cqw), 12rem);
	}
	.lcd-gauge::before {
		content: '';
		position: absolute;
		inset: 8.5%;
		border-radius: 50%;
		background: #000;
	}
	.arc {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		transform: rotate(-90deg);
	}
	.arc circle {
		fill: none;
		stroke-width: 8.5;
	}
	.track circle {
		stroke: var(--color-line-soft);
	}
	.lit circle {
		stroke: var(--ring);
		transition: stroke-dasharray 0.4s;
	}
	.lit {
		filter: var(
			--no-glow,
			drop-shadow(
					0 0 calc(0.2rem * var(--glow, 1))
						color-mix(in srgb, var(--ring) min(100%, 80% * var(--glow, 1)), transparent)
				)
				drop-shadow(
					0 0 calc(0.55rem * var(--glow, 1))
						color-mix(in srgb, var(--ring) min(100%, 45% * var(--glow, 1)), transparent)
				)
		);
	}
	.lcd-gauge-in {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		width: 80%;
		text-align: center;
		line-height: 1.05;
	}
	.lcd-gauge-val {
		font-weight: 700;
		font-size: clamp(0.85rem, 24cqi, 3.2rem);
		font-variant-numeric: tabular-nums;
	}
	.lcd-gauge-lbl {
		font-size: clamp(0.48rem, 11cqi, 0.85rem);
		color: var(--color-label);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		margin-top: 2px;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.lcd-gauge-det {
		font-size: clamp(0.45rem, 9.5cqi, 0.72rem);
		color: var(--color-bright);
		margin-top: 2px;
		/* Plus bas dans le cercle, la place est plus étroite : « 286 Go / 512 Go » y passe sur deux lignes. */
		max-width: 86%;
		text-wrap: balance;
	}

	/* Hyperviseur personnalisé (oscilloscope, battement, crêtes, niveau, matrice, anneaux mixés) */
	.node-custom {
		flex: 1 1 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: space-evenly;
		gap: clamp(0.35rem, 3cqh, 0.75rem);
	}
	.node-custom.has-bar {
		gap: clamp(0.55rem, 4.5cqh, 1.3rem);
	}
	.nc-ring {
		flex: 1 1 0;
		min-height: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		container-type: size;
	}
	.nc-block {
		display: flex;
		flex-direction: column;
		gap: clamp(0.15rem, 1.5cqh, 0.35rem);
		min-height: 0;
	}
	.nc-block.nc-trace {
		flex: 1 1 0;
		justify-content: center;
	}
	.nc-block.nc-trace:has(.nc-beat) {
		gap: 0;
	}
	.node-custom.has-bar .nc-block.nc-trace {
		flex: 0 1 auto;
	}
	.nc-block.nc-bar {
		flex: 0 0 auto;
	}
	.nc-head {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		min-width: 0;
	}
	.nc-head .bl {
		font-size: clamp(0.72rem, 5.6cqmin, 1.1rem);
		font-weight: 700;
		color: var(--color-label);
		letter-spacing: 0.1em;
	}
	.nc-det {
		font-size: clamp(0.58rem, 4.2cqmin, 0.82rem);
		color: var(--color-bright);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.nc-val {
		margin-left: auto;
		font-size: clamp(1.15rem, min(14cqw, 14cqh), 2.5rem);
		font-weight: 700;
		line-height: 0.95;
		color: var(--acc);
		white-space: nowrap;
	}
	.nc-val.sec {
		color: var(--sec);
	}
	.nc-val small {
		font-size: 0.52em;
		color: var(--color-label);
		margin-left: 1px;
	}
	.nc-plot {
		flex: 1 1 0;
		min-height: 2rem;
		overflow: hidden;
	}
	.nc-plot.nc-beat {
		max-height: clamp(2.8rem, 22cqh, 5rem);
	}
	.node-custom.has-bar .nc-plot {
		flex: 0 0 auto;
		height: clamp(3.4rem, 30cqh, 6.8rem);
	}
	.node-custom.has-bar .nc-plot.nc-beat {
		height: clamp(2.8rem, 22cqh, 5rem);
	}
	.nc-plot.nc-tall {
		min-height: 3.4rem;
	}
	/* En tuile LCD compacte, on masque la légende de la matrice RAM pour maximiser la grille 128 cases. */
	@container (max-height: 17.5rem) {
		.nc-matrix :global(.readout) {
			display: none;
		}
	}
	/* Sur tuile large (ex. 2 colonnes ou écran carré), anneau + tracé tiennent côte à côte sauf si empilé. */
	@container (min-width: 24rem) and (max-height: 22rem) {
		.node-custom:not(.stacked) {
			flex-direction: row;
			align-items: stretch;
		}
		.node-custom:not(.stacked) > .nc-ring {
			flex: 0 0 38%;
		}
		.node-custom:not(.stacked) > .nc-block {
			flex: 1 1 0;
			justify-content: center;
		}
	}

	/* Vue condensée du Switch en mode LCD */
	.sw-compact-rates {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.35rem 0.6rem;
		font-size: clamp(0.85rem, min(9cqw, 10cqh), 1.65rem);
		font-weight: 700;
	}

	.svc-matrix {
		display: grid;
		grid-template-columns: repeat(10, 1fr);
		gap: clamp(3px, 1.6cqmin, 6px);
	}
	.svc-led {
		height: clamp(0.65rem, 7.5cqh, 1.7rem);
		background: var(--color-green);
	}
	.svc-led.warn {
		background: var(--color-warn);
	}
	.svc-led.off {
		background: var(--color-red);
	}
	.svc-led.stopped {
		background: transparent;
		border: 1px solid var(--color-label);
	}

	.sw-leds {
		display: grid;
		gap: clamp(3px, 1.4cqmin, 5px);
	}
	.sw-led {
		height: clamp(0.65rem, 7.5cqh, 1.6rem);
		background: #14141c;
		border: 1px solid #2b2b38;
	}
	.sw-led.g1 {
		background: var(--color-green);
		border-color: var(--color-green);
	}
	.sw-led.g10 {
		background: var(--sec);
		border-color: var(--sec);
	}
	.sw-led.g25 {
		background: #9a6cff;
		border-color: #9a6cff;
	}
	.sw-led.g100 {
		background: #62a8d8;
		border-color: #62a8d8;
	}
	.sw-led.err {
		background: var(--color-warn);
		border-color: var(--color-warn);
	}
	.sw-led.down {
		background: var(--color-red);
		border-color: var(--color-red);
	}
	.sw-led.adm {
		opacity: 0.35;
	}

	.tall-extra {
		display: none;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.35rem 0.55rem;
		background: rgb(255 255 255 / 0.04);
		border-left: 3px solid var(--acc);
		font-size: clamp(0.75rem, 5.2cqmin, 1.05rem);
		color: var(--color-text);
		overflow: hidden;
	}
	.tall-extra span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tall-extra b {
		color: var(--color-bright);
		white-space: nowrap;
	}
	.tall-extra.alert {
		border-left-color: var(--color-red);
		background: color-mix(in srgb, var(--color-red) 16%, transparent);
		color: #ffb8b8;
	}
	@container (min-height: 15.5rem) {
		.tall-extra {
			display: flex;
		}
	}

	.media-title {
		font-family: var(--font-display);
		font-size: clamp(1.15rem, 9.5cqmin, 2rem);
		font-weight: 700;
		color: var(--color-bright);
		line-height: 1.08;
		overflow: hidden;
		text-overflow: ellipsis;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}
	.media-sub {
		font-size: clamp(0.72rem, 5cqmin, 1rem);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.inst-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding-top: clamp(0.28rem, 2.2cqh, 0.55rem);
		border-top: 1px solid var(--color-line-soft);
		font-size: clamp(0.74rem, 5.5cqmin, 1.1rem);
		color: var(--color-label);
		white-space: nowrap;
		overflow: hidden;
	}
	.inst-foot span {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.inst-foot b {
		color: var(--color-bright);
		font-weight: 700;
	}

	.acc {
		color: var(--acc);
	}
	.sec {
		color: var(--sec);
	}
	.ok-c {
		color: var(--color-green);
	}
	.warn-c {
		color: var(--color-warn);
	}
	.down-c {
		color: var(--color-red);
	}
	.muted {
		color: var(--color-label);
	}

	/* Pager dots */
	.lcd-pager {
		height: 1.15rem;
		flex: 0 0 1.15rem;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.55rem;
		background: #000;
		border-top: 1px solid var(--color-line-soft);
	}
	.pager-dot {
		width: 1.75rem;
		height: 0.3rem;
		padding: 0;
		border: 0;
		background: var(--color-line);
		cursor: pointer;
	}
	.pager-dot.active {
		background: var(--acc);
	}

	.at-banner {
		position: absolute;
		top: 2.3rem;
		left: 0.75rem;
		right: 0.75rem;
		z-index: 25;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.45rem 0.75rem;
		background: color-mix(in srgb, #2b0406 88%, transparent);
		border: 1px solid var(--color-red);
		color: #fff;
		font-size: 0.72rem;
		letter-spacing: 0.08em;
		text-align: left;
		cursor: pointer;
	}
	.at-dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--color-red);
		flex: 0 0 auto;
	}
	.at-banner-msg {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: #ffb8b8;
	}
	.at-banner-hide {
		flex: 0 0 auto;
		color: #ff8c8c;
	}
	.disk-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.25rem 0;
		border-bottom: 1px solid var(--color-line-soft);
		font-size: clamp(0.75rem, 5.2cqmin, 1rem);
	}
	.disk-row:last-child {
		border-bottom: 0;
	}
	.disk-name {
		color: var(--color-text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.disk-stat {
		color: var(--color-bright);
		font-weight: 700;
		white-space: nowrap;
	}

	/* Bascule alerte critique plein écran */
	.alert-takeover {
		position: absolute;
		inset: 0;
		z-index: 30;
		width: 100%;
		height: 100%;
		text-align: left;
		background: radial-gradient(ellipse at center, #2b0406 0%, #0a0102 80%);
		border: 4px solid var(--color-red);
		box-shadow: inset 0 0 48px rgb(255 26 26 / 0.48);
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		padding: 1.25rem 1.6rem;
		cursor: pointer;
		animation: lcd-alarm 1.4s ease-in-out infinite;
	}
	@keyframes lcd-alarm {
		0%,
		100% {
			box-shadow: inset 0 0 52px rgb(255 26 26 / 0.56);
		}
		50% {
			box-shadow: inset 0 0 16px rgb(255 26 26 / 0.16);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.alert-takeover {
			animation: none;
		}
	}
	.at-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 0.9rem;
		letter-spacing: 0.16em;
		color: var(--color-red);
		font-weight: 700;
	}
	.at-badge {
		--tag-bg: var(--color-red);
		color: #000;
	}
	.at-center {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		margin: auto 0;
	}
	.at-root {
		font-family: var(--font-display);
		font-size: clamp(1.8rem, 6vw, 3.6rem);
		font-weight: 700;
		line-height: 1;
		color: #fff;
		text-transform: uppercase;
	}
	.at-detail {
		font-size: clamp(0.85rem, 2.2vw, 1.15rem);
		color: #ffb0b0;
	}
	.at-ecg {
		width: 100%;
		height: 2rem;
	}
	.at-foot {
		display: flex;
		justify-content: space-between;
		font-size: 0.78rem;
		color: #ff8c8c;
		letter-spacing: 0.1em;
	}
</style>
