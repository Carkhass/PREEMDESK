<script>
	import { formatUptime } from '#lib/format.js';
	import { t } from '#lib/i18n/t.js';
	import { formatSwitchBitrate } from '#lib/providers/snmp.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';

	/**
	 * Carte Switchs (source SNMP en lecture seule) : façade RJ45 / SFP+ avec groupes de ports,
	 * alertes des ports surveillés tombés et erreurs en tête, fiche du port sélectionné, budget PoE
	 * et vue condensée activable à n'importe quelle taille dans la roue crantée.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet,
	 *   options?: { hide?: string[], compact?: boolean },
	 *   onhide?: (hide: string[]) => Promise<string>,
	 *   onswitch?: (opts: { compact: boolean }) => Promise<string>,
	 *   onwatch?: (watch: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, tabs, options = {}, onhide, onswitch, onwatch } = $props();

	const hidden = $derived(hiddenOf('switch', options.hide));
	const forcedCompact = $derived(options.compact === true);
	const ports = $derived(/** @type {any[]} */ (data?.ports ?? []));
	const summary = $derived(
		data?.summary ?? { up: 0, total: 0, watchedDown: 0, errors: 0, rx: 0, tx: 0 }
	);

	let selectedIndex = $state(/** @type {number | null} */ (null));
	let saving = $state(false);
	let problem = $state('');

	const selectedPort = $derived.by(() => {
		if (!ports.length) return null;
		const hit = selectedIndex !== null ? ports.find((p) => p.index === selectedIndex) : null;
		if (hit) return hit;
		return (
			ports.find((p) => p.state === 'down' && p.watched) ??
			ports.find((p) => p.state === 'up' && p.errDelta > 0) ??
			ports.find((p) => p.state === 'up') ??
			ports[0]
		);
	});

	const alerts = $derived.by(() => {
		/** @type {{ port: any, level: 'down' | 'warn', sign: string, reason: string }[]} */
		const list = [];
		for (const port of ports) {
			if (port.state === 'down' && port.watched) {
				list.push({ port, level: 'down', sign: '×', reason: t('PORT SURVEILLÉ TOMBÉ') });
			} else if (port.state === 'up' && port.errDelta > 0) {
				list.push({
					port,
					level: 'warn',
					sign: '!',
					reason: t({ one: '+{n} ERREUR', other: '+{n} ERREURS' }, { n: port.errDelta })
				});
			}
			if (port.poeFault) {
				list.push({ port, level: 'warn', sign: '⚡', reason: t('DÉFAUT POE') });
			}
		}
		return list;
	});

	const panelStatus = $derived(
		status === 'down' || status === 'loading'
			? status
			: summary.watchedDown > 0
				? 'down'
				: summary.errors > 0 || alerts.length > 0
					? 'warn'
					: status
	);

	const copper = $derived(ports.filter((p) => !p.sfp));
	const sfps = $derived(ports.filter((p) => p.sfp));
	const isSmall = $derived(copper.length <= 8);
	const isDense = $derived(copper.length > 24);

	/** Découpe les ports cuivre en blocs réalistes (8 ports = 4 haut / 4 bas ; 48 ports = blocs de 16). */
	const copperGroups = $derived.by(() => {
		if (!copper.length) return [];
		if (copper.length <= 8) return [{ cols: copper.length, ports: copper }];
		const blockSize = copper.length > 24 ? 16 : 8;
		const groups = [];
		for (let i = 0; i < copper.length; i += blockSize) {
			const slice = copper.slice(i, i + blockSize);
			const top = slice.filter((_, idx) => idx % 2 === 0);
			const bot = slice.filter((_, idx) => idx % 2 === 1);
			groups.push({ cols: top.length, ports: [...top, ...bot] });
		}
		return groups;
	});

	const topPorts = $derived(
		ports
			.filter((p) => p.state === 'up' && ((p.rx ?? 0) > 0 || (p.tx ?? 0) > 0))
			.sort((a, b) => (b.rx ?? 0) + (b.tx ?? 0) - ((a.rx ?? 0) + (a.tx ?? 0)))
			.slice(0, 4)
	);

	const poePct = $derived(
		data?.poe?.maxW ? Math.min(100, Math.round((data.poe.usedW / data.poe.maxW) * 100)) : 0
	);

	const watchedNames = $derived(ports.filter((p) => p.watched).map((p) => p.name));
	const ledCols = $derived(ports.length > 28 ? 24 : Math.max(1, Math.min(ports.length, 16)));

	/** @param {any} p */
	function stateClass(p) {
		if (p.state === 'admin_down') return 'st-admin-down';
		if (p.state === 'down') return p.watched ? 'st-down-watched' : 'st-free';
		if (p.errDelta > 0 || p.poeFault) return 'st-err';
		if (p.speed >= 10000) return 'st-up-10g';
		if (p.speed >= 2500) return 'st-up-2g5';
		if (p.speed >= 1000) return 'st-up-1g';
		return 'st-up-100m';
	}

	/** @param {number} speedMbps */
	function formatSpeed(speedMbps) {
		if (!speedMbps) return '—';
		if (speedMbps >= 10000) return `${Math.round(speedMbps / 1000)}G`;
		if (speedMbps >= 2500) return `${(speedMbps / 1000).toFixed(1)}G`;
		if (speedMbps >= 1000) return '1G';
		return `${speedMbps}M`;
	}

	/** @param {any} p */
	function loadPct(p) {
		if (p.state !== 'up' || !p.speed) return 0;
		const mbps = (((p.rx ?? 0) + (p.tx ?? 0)) * 8) / 1e6;
		return Math.min(100, Math.max(8, Math.round((mbps / p.speed) * 100 * 1.4)));
	}

	/** @param {any} p */
	function portTitle(p) {
		const parts = [p.name];
		if (p.alias) parts.push(p.alias);
		parts.push(
			p.state === 'up'
				? formatSpeed(p.speed)
				: p.state === 'admin_down'
					? t('désactivé')
					: p.watched
						? t('tombé')
						: t('libre')
		);
		if (p.poe) parts.push('PoE');
		return parts.join(' · ');
	}

	/** @param {boolean} compact */
	async function setCompact(compact) {
		if (!onswitch || saving) return;
		saving = true;
		problem = (await onswitch({ compact })) ?? '';
		saving = false;
	}

	/** @param {string} name @param {boolean} watch */
	async function toggleWatch(name, watch) {
		if (!onwatch || saving) return;
		saving = true;
		const next = watch
			? [...new Set([...watchedNames, name])]
			: watchedNames.filter((item) => item.toLowerCase() !== name.toLowerCase());
		problem = (await onwatch(next)) ?? '';
		saving = false;
	}
</script>

{#snippet gear()}
	<CardGear title={t('Switch')} fields={CARD_FIELDS.switch} {hidden} {onhide} {problem}>
		{#if onswitch}
			<div class="field wide switch-mode" role="group" aria-label={t('Vue')}>
				<span>{t('Affichage')}</span>
				<span class="cw-chain mode-chain">
					<button
						type="button"
						class="cw-chain-item font-mono"
						class:active={!forcedCompact}
						disabled={saving}
						onclick={() => setCompact(false)}>{t('Façade RJ45')}</button
					>
					<button
						type="button"
						class="cw-chain-item font-mono"
						class:active={forcedCompact}
						disabled={saving}
						onclick={() => setCompact(true)}>{t('Condensée')}</button
					>
				</span>
			</div>
		{/if}
		{#if onwatch && ports.length}
			<fieldset class="field wide watch-list" disabled={saving}>
				<legend>{t('Ports surveillés ({n})', { n: watchedNames.length })}</legend>
				<div class="watch-scroll">
					{#each ports as port (port.index)}
						<label class="toggle wide watch-item">
							<input
								type="checkbox"
								checked={port.watched}
								onchange={(e) => toggleWatch(port.name, e.currentTarget.checked)}
							/>
							<span class="watch-name font-mono">{port.name}</span>
							{#if port.alias}<span class="watch-alias">{port.alias}</span>{/if}
							<span class="watch-spd font-mono" class:up={port.state === 'up'}>
								{port.state === 'up' ? formatSpeed(port.speed) : 'OFF'}
							</span>
						</label>
					{/each}
				</div>
			</fieldset>
		{/if}
	</CardGear>
{/snippet}

{#snippet portButton(/** @type {any} */ p, /** @type {boolean} */ dense)}
	{@const isUp = p.state === 'up'}
	{@const isAdm = p.state === 'admin_down'}
	{@const isAlert = p.state === 'down' && p.watched}
	{@const isSelected = selectedPort?.index === p.index}
	<button
		type="button"
		class="port {stateClass(p)}"
		class:is-up={isUp}
		class:sfp={p.sfp}
		class:dense
		class:selected={isSelected}
		aria-pressed={isSelected}
		aria-label={portTitle(p)}
		title={portTitle(p)}
		onclick={() => (selectedIndex = p.index)}
	>
		<span class="port-top">
			{#if p.watched}<i class="port-watch" aria-hidden="true"></i>{/if}
			<span class="port-num">{p.short}</span>
		</span>

		{#if p.sfp}
			<svg class="jack-svg" viewBox="0 0 38 26" aria-hidden="true">
				<path
					d="M2 1.5 H33 L36.5 5 V24.5 H5 L1.5 21 V1.5 Z"
					fill="#0b0c12"
					stroke="currentColor"
					stroke-width="1.25"
					stroke-opacity={isUp || isAlert ? '0.92' : '0.48'}
				/>
				<rect
					x="4.5"
					y="3.5"
					width="5.5"
					height="2.4"
					rx="0.6"
					fill={isUp || isAlert ? 'currentColor' : '#24242f'}
					opacity={isUp || isAlert ? '1' : '0.5'}
				/>
				<rect
					x="4.5"
					y="8"
					width="29"
					height="13.2"
					rx="1"
					fill={isUp ? 'rgba(0,0,0,0.78)' : '#050508'}
					stroke="currentColor"
					stroke-width="1"
					stroke-opacity={isUp ? '0.85' : '0.4'}
				/>
				<rect
					x="7.5"
					y="10.8"
					width="9.5"
					height="7.6"
					rx="0.8"
					fill="currentColor"
					fill-opacity={isUp ? '0.22' : '0.05'}
					stroke="currentColor"
					stroke-width="0.9"
					stroke-opacity={isUp ? '0.85' : '0.32'}
				/>
				<rect
					x="21"
					y="10.8"
					width="9.5"
					height="7.6"
					rx="0.8"
					fill="currentColor"
					fill-opacity={isUp ? '0.22' : '0.05'}
					stroke="currentColor"
					stroke-width="0.9"
					stroke-opacity={isUp ? '0.85' : '0.32'}
				/>
				<line
					x1="12"
					y1="22.8"
					x2="26"
					y2="22.8"
					stroke="currentColor"
					stroke-width="1.1"
					stroke-opacity={isUp ? '0.65' : '0.3'}
				/>
			</svg>
		{:else}
			<svg class="jack-svg" viewBox="0 0 36 26" aria-hidden="true">
				<rect
					x="1"
					y="1"
					width="34"
					height="24"
					rx="1.5"
					fill="#0d0d14"
					stroke="currentColor"
					stroke-width="1.15"
					stroke-opacity={isUp || isAlert ? '0.85' : '0.42'}
				/>
				<rect
					x="3.2"
					y="3"
					width="4.4"
					height="2.6"
					rx="0.6"
					fill={isUp || isAlert ? 'currentColor' : '#24242f'}
					opacity={isUp || isAlert ? '1' : '0.5'}
				/>
				<rect
					x="28.4"
					y="3"
					width="4.4"
					height="2.6"
					rx="0.6"
					fill={p.poe && isUp
						? 'var(--acc)'
						: isUp && (p.rx ?? 0) + (p.tx ?? 0) > 650000
							? 'currentColor'
							: '#1e1e28'}
					opacity={p.poe && isUp ? '1' : isUp ? '0.65' : '0.45'}
				/>
				<path
					d="M13.5 3.6 H22.5 V6.2 H25.4 V8.4 H30.5 V22.2 H5.5 V8.4 H10.6 V6.2 H13.5 Z"
					fill={isUp ? 'rgba(0,0,0,0.72)' : '#050508'}
					stroke="currentColor"
					stroke-width="1.05"
					stroke-opacity={isUp || isAlert ? '0.9' : '0.48'}
				/>
				<line
					x1="15"
					y1="5.4"
					x2="21"
					y2="5.4"
					stroke="currentColor"
					stroke-width="0.8"
					stroke-opacity="0.35"
				/>
				<g
					stroke={isUp ? 'currentColor' : isAdm ? '#262630' : '#4a4332'}
					stroke-width="1.15"
					stroke-linecap="round"
					opacity={isUp ? '0.92' : isAdm ? '0.35' : '0.45'}
				>
					<line x1="9.2" y1="17.2" x2="9.2" y2="21.2" />
					<line x1="11.7" y1="17.2" x2="11.7" y2="21.2" />
					<line x1="14.2" y1="17.2" x2="14.2" y2="21.2" />
					<line x1="16.7" y1="17.2" x2="16.7" y2="21.2" />
					<line x1="19.3" y1="17.2" x2="19.3" y2="21.2" />
					<line x1="21.8" y1="17.2" x2="21.8" y2="21.2" />
					<line x1="24.3" y1="17.2" x2="24.3" y2="21.2" />
					<line x1="26.8" y1="17.2" x2="26.8" y2="21.2" />
				</g>
				{#if isAdm}
					<line
						x1="7"
						y1="20.5"
						x2="29"
						y2="8.5"
						stroke="#555566"
						stroke-width="1.3"
						stroke-linecap="round"
					/>
				{/if}
				{#if isAlert}
					<path
						d="M14.5 11.5 L21.5 18.5 M21.5 11.5 L14.5 18.5"
						stroke="var(--color-red)"
						stroke-width="1.7"
						stroke-linecap="round"
					/>
				{/if}
			</svg>
		{/if}

		<span class="port-load">
			{#if isUp}<i style:width="{loadPct(p)}%"></i>{/if}
		</span>
	</button>
{/snippet}

<Panel
	tag={t('SWITCH')}
	source={data?.source}
	status={panelStatus}
	hasData={!!data}
	{tabs}
	tagAction={onhide || onswitch || onwatch ? gear : undefined}
>
	{#if data}
		<div class="switch-card font-mono" class:forced-compact={forcedCompact}>
			{#if alerts.length}
				<div class="watch-alerts">
					{#each alerts.slice(0, 3) as item (`${item.port.index}-${item.reason}`)}
						<button
							type="button"
							class="alert-row"
							class:warn={item.level === 'warn'}
							onclick={() => (selectedIndex = item.port.index)}
						>
							<span class="a-left">
								<span class="a-sign" aria-hidden="true">{item.sign}</span>
								<span class="a-port">{item.port.name}</span>
								{#if item.port.alias}<span class="a-alias">{item.port.alias}</span>{/if}
							</span>
							<span class="a-reason">{item.reason}</span>
						</button>
					{/each}
					{#if alerts.length > 3}
						<span class="more-alerts text-label"
							>{t('+{n} autres anomalies', { n: alerts.length - 3 })}</span
						>
					{/if}
				</div>
			{/if}

			<!-- Vue condensée (forcée via ⚙, ou automatique sous petite taille en CSS @container) -->
			<div class="compact-view">
				<div class="compact-kpis">
					<span class="compact-big">{summary.up}<small>/{summary.total} {t('UP')}</small></span>
					<span class="compact-rates">
						<span class="rx">↓ {formatSwitchBitrate(summary.rx)}</span>
						<span class="sep">·</span>
						<span class="tx">↑ {formatSwitchBitrate(summary.tx)}</span>
					</span>
				</div>
				<div class="led-strip" style:grid-template-columns="repeat({ledCols}, minmax(0, 1fr))">
					{#each ports as port (port.index)}
						<button
							type="button"
							class="led {stateClass(port)}"
							class:selected={selectedPort?.index === port.index}
							aria-label={portTitle(port)}
							title={portTitle(port)}
							onclick={() => (selectedIndex = port.index)}
						></button>
					{/each}
				</div>
				<div class="compact-foot">
					<span>
						{#if data.poe && !hidden.has('poe')}
							⚡ PoE {Math.round(data.poe.usedW)}{data.poe.maxW
								? `/${Math.round(data.poe.maxW)}`
								: ''} W
						{:else if data.uptime !== null}
							{t('Allumé {uptime}', { uptime: formatUptime(data.uptime) })}
						{:else}
							{data.model || data.name}
						{/if}
					</span>
					<span
						class:tone-down={summary.watchedDown > 0}
						class:tone-warn={summary.watchedDown === 0 && summary.errors > 0}
						class:tone-ok={summary.watchedDown === 0 && summary.errors === 0}
					>
						{#if summary.watchedDown > 0}
							{t({ one: '{n} port tombé', other: '{n} ports tombés' }, { n: summary.watchedDown })}
						{:else if summary.errors > 0}
							{t(
								{ one: '{n} port en erreur', other: '{n} ports en erreur' },
								{ n: summary.errors }
							)}
						{:else}
							{t('0 erreur')}
						{/if}
					</span>
				</div>
			</div>

			<!-- Vue Façade RJ45 / SFP+ -->
			<div class="panel-view">
				{#if !hidden.has('meta')}
					<div class="meta-strip">
						<div class="sw-ident">
							<span class="sw-model">{data.model || data.name}</span>
							<span class="sw-sub text-label">
								SNMPv{data.version ?? '2c'}{#if data.uptime !== null}
									· {formatUptime(data.uptime)}{/if}
							</span>
						</div>
						<div class="kpis">
							<div class="kpi">
								<span class="k-lbl text-label">{t('ACTIFS')}</span>
								<span class="k-val">{summary.up}<small>/{summary.total}</small></span>
							</div>
							<div class="kpi">
								<span class="k-lbl text-label">{t('TRAFIC')}</span>
								<span class="k-val">
									<span class="rx">↓{formatSwitchBitrate(summary.rx)}</span>
									<span class="tx">↑{formatSwitchBitrate(summary.tx)}</span>
								</span>
							</div>
							{#if data.poe && !hidden.has('poe')}
								<div class="kpi">
									<span class="k-lbl text-label">PoE</span>
									<span class="poe-mini">
										<span class="k-val">
											<span class="poe-v">⚡ {Math.round(data.poe.usedW)}</span>
											{#if data.poe.maxW}<small>/{Math.round(data.poe.maxW)} W</small>{:else}<small>
													W</small
												>{/if}
										</span>
										{#if data.poe.maxW}
											<span class="poe-bar" aria-hidden="true"><i style:width="{poePct}%"></i></span
											>
										{/if}
									</span>
								</div>
							{/if}
						</div>
					</div>
				{/if}

				<div class="chassis-outer" class:is-dense={isDense} class:is-small={isSmall}>
					<span class="chassis-label text-label">
						{copper.length} RJ45{#if sfps.length}
							+ {sfps.length} SFP+{/if}
					</span>
					<div class="chassis-inner">
						{#if copperGroups.length}
							<div class="bank-groups">
								{#each copperGroups as group, gi (gi)}
									<div
										class="port-group"
										style:grid-template-columns="repeat({group.cols}, minmax(0, var(--port-w)))"
									>
										{#each group.ports as port (port.index)}
											{@render portButton(port, isDense)}
										{/each}
									</div>
								{/each}
							</div>
						{/if}

						{#if sfps.length}
							<div
								class="bank-sfp"
								style:grid-template-columns="repeat({sfps.length <= 2 ? 1 : 2}, minmax(0,
								var(--sfp-w)))"
							>
								{#each sfps as port (port.index)}
									{@render portButton(port, isDense)}
								{/each}
							</div>
						{/if}

						{#if isSmall}
							<div class="rack-plate" aria-hidden="true">
								<span class="rp-led"><i></i>PWR / SYS</span>
								{#if data.poe}
									<span class="rp-led poe"
										><i></i>POE {data.poe.maxW ? `${Math.round(data.poe.maxW)}W` : 'ON'}</span
									>
								{/if}
							</div>
						{/if}
					</div>
				</div>
			</div>

			{#if selectedPort && !hidden.has('inspector')}
				<div class="inspector">
					<div class="insp-main">
						<span class="insp-port">{selectedPort.name}</span>
						{#if selectedPort.alias}<span class="insp-alias">{selectedPort.alias}</span>{/if}
						<span class="insp-badge {stateClass(selectedPort)}">
							{#if selectedPort.state === 'admin_down'}
								{t('DÉSACTIVÉ')}
							{:else if selectedPort.state === 'down'}
								{selectedPort.watched ? t('TOMBÉ') : t('LIBRE')}
							{:else if selectedPort.errDelta > 0}
								{t('+{n} ERR', { n: selectedPort.errDelta })}
							{:else}
								{t('EN LIGNE')}
							{/if}
						</span>
					</div>
					<div class="insp-metrics">
						<span>{formatSpeed(selectedPort.speed)}</span>
						<span class="rx">↓ <b>{formatSwitchBitrate(selectedPort.rx)}</b></span>
						<span class="tx">↑ <b>{formatSwitchBitrate(selectedPort.tx)}</b></span>
						{#if selectedPort.poe}<span class="poe-v">⚡ PoE</span>{/if}
						{#if selectedPort.errTotal > 0}
							<span class="text-label">{t('{n} err', { n: selectedPort.errTotal })}</span>
						{/if}
					</div>
					{#if onwatch}
						<button
							type="button"
							class="watch-btn"
							class:on={selectedPort.watched}
							disabled={saving}
							onclick={() => toggleWatch(selectedPort.name, !selectedPort.watched)}
						>
							{selectedPort.watched ? t('★ Surveillé') : t('☆ Surveiller')}
						</button>
					{/if}
				</div>
			{/if}

			{#if topPorts.length && !hidden.has('top')}
				<div class="top-list">
					<p class="section-mini text-label">{t('Ports les plus actifs')}</p>
					<div class="top-grid">
						{#each topPorts as port (port.index)}
							<button type="button" class="top-item" onclick={() => (selectedIndex = port.index)}>
								<span class="t-p">{port.name}</span>
								<span class="t-a">{port.alias || '—'}</span>
								<span class="t-r">
									↓ {formatSwitchBitrate(port.rx)} · ↑ {formatSwitchBitrate(port.tx)}
								</span>
							</button>
						{/each}
					</div>
				</div>
			{/if}
		</div>
	{/if}
</Panel>

<style>
	.switch-card {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		min-width: 0;
		font-size: 0.72rem;
	}

	/* Par défaut : façade RJ45 visible, vue condensée masquée. */
	.compact-view {
		display: none;
	}
	.switch-card.forced-compact .panel-view,
	.switch-card.forced-compact .top-list {
		display: none;
	}
	.switch-card.forced-compact .compact-view {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	/* Passage automatique en mode condensé quand la carte est petite (zéro scroll). */
	@container card (max-width: 24rem) {
		.panel-view,
		.top-list,
		.inspector {
			display: none;
		}
		.compact-view {
			display: flex;
			flex-direction: column;
			gap: 0.5rem;
		}
	}
	@container card (max-height: 15.5rem) {
		.panel-view,
		.top-list,
		.inspector {
			display: none;
		}
		.compact-view {
			display: flex;
			flex-direction: column;
			gap: 0.45rem;
		}
	}
	@container card (max-height: 24rem) {
		.top-list {
			display: none;
		}
	}
	@container card (max-width: 34rem) {
		.rack-plate {
			display: none;
		}
	}

	/* Bandeau identité + KPIs */
	.meta-strip {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 0.9rem;
		padding-bottom: 0.5rem;
		margin-bottom: 0.55rem;
		border-bottom: 1px solid var(--color-line-soft);
	}
	.sw-ident {
		display: flex;
		flex-direction: column;
		gap: 0.08rem;
		min-width: 0;
	}
	.sw-model {
		font-family: var(--font-display);
		font-size: 0.98rem;
		font-weight: 700;
		color: var(--color-bright);
		line-height: 1.1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sw-sub {
		font-size: 0.64rem;
		letter-spacing: 0.06em;
	}
	.kpis {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}
	.kpi {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1.15;
	}
	.k-lbl {
		font-size: 0.58rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}
	.k-val {
		font-size: 0.82rem;
		font-weight: 700;
		color: var(--color-bright);
	}
	.k-val small {
		font-size: 0.64rem;
		font-weight: 400;
		color: var(--color-label);
	}
	.rx {
		color: var(--sec);
	}
	.tx {
		color: var(--acc);
	}
	.poe-v {
		color: var(--acc);
	}
	.poe-mini {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.poe-bar {
		width: 3rem;
		height: 0.32rem;
		background: var(--color-line-soft);
		border: 1px solid var(--color-line);
		overflow: hidden;
	}
	.poe-bar i {
		display: block;
		height: 100%;
		background: var(--acc-fill);
	}

	/* Anomalies en tête */
	.watch-alerts {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.alert-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		width: 100%;
		padding: 0.3rem 0.55rem;
		border: 0;
		border-left: 3px solid var(--color-red);
		background: color-mix(in srgb, var(--color-red) 12%, transparent);
		color: var(--color-text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.alert-row:hover {
		background: color-mix(in srgb, var(--color-red) 20%, transparent);
	}
	.alert-row.warn {
		border-left-color: var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 12%, transparent);
	}
	.alert-row.warn:hover {
		background: color-mix(in srgb, var(--color-warn) 20%, transparent);
	}
	.a-left {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}
	.a-sign {
		font-weight: 700;
		color: var(--color-red);
	}
	.alert-row.warn .a-sign {
		color: var(--color-warn);
	}
	.a-port {
		color: var(--color-bright);
		font-weight: 700;
	}
	.a-alias {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.a-reason {
		color: var(--color-red);
		font-size: 0.64rem;
		letter-spacing: 0.06em;
		white-space: nowrap;
	}
	.alert-row.warn .a-reason {
		color: var(--color-warn);
	}
	.more-alerts {
		font-size: 0.64rem;
		padding-left: 0.4rem;
	}

	/* Façade rack RJ45 / SFP+ : largeur de prise bornée à 2.75rem (~44px) même en 8 ports */
	.chassis-outer {
		--port-w: 2.75rem;
		--sfp-w: 2.95rem;
		position: relative;
		padding: 0.65rem 0.65rem 0.55rem;
		background: linear-gradient(180deg, rgb(255 255 255 / 0.04) 0%, rgb(0 0 0 / 0.55) 100%);
		border: 1px solid var(--color-line);
	}
	.chassis-outer.is-dense {
		--port-w: 1.75rem;
		--sfp-w: 2.2rem;
	}
	@container card (max-width: 36rem) {
		.chassis-outer:not(.is-small) {
			--port-w: 2.15rem;
			--sfp-w: 2.4rem;
		}
		.chassis-outer.is-dense {
			--port-w: 1.45rem;
			--sfp-w: 1.85rem;
		}
	}
	.chassis-label {
		position: absolute;
		top: -0.45rem;
		left: 0.65rem;
		padding: 0 0.35rem;
		background: #000;
		font-size: 0.58rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}
	.chassis-inner {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		overflow: hidden;
	}
	.bank-groups {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex: 0 1 auto;
		min-width: 0;
	}
	.port-group {
		display: grid;
		gap: 0.28rem 0.18rem;
		min-width: 0;
	}
	.bank-sfp {
		flex: 0 0 auto;
		display: grid;
		gap: 0.28rem 0.22rem;
		padding-left: 0.55rem;
		border-left: 1px solid var(--color-line);
		align-content: center;
	}
	.rack-plate {
		margin-left: auto;
		padding-left: 0.65rem;
		border-left: 1px dashed var(--color-line);
		font-size: 0.6rem;
		color: var(--color-label);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		white-space: nowrap;
	}
	.rp-led {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		letter-spacing: 0.1em;
	}
	.rp-led i {
		width: 0.36rem;
		height: 0.36rem;
		border-radius: 50%;
		background: var(--color-green);
	}
	.rp-led.poe i {
		background: var(--acc);
	}

	/* Prise individuelle RJ45 / SFP+ */
	.port {
		position: relative;
		width: 100%;
		max-width: var(--port-w);
		min-width: 0;
		padding: 0.14rem 0.12rem 0.18rem;
		border: 1px solid #262632;
		background: linear-gradient(180deg, #16161f 0%, #0b0b11 100%);
		color: var(--color-label);
		font-family: var(--font-mono);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.12rem;
		cursor: pointer;
		transition:
			border-color 110ms,
			transform 90ms;
	}
	.port.sfp {
		max-width: var(--sfp-w);
	}
	.port:hover,
	.port:focus-visible {
		z-index: 3;
		border-color: var(--color-bright);
		outline: none;
	}
	.port.selected {
		z-index: 4;
		border-color: var(--acc);
		box-shadow: 0 0 0 1px var(--acc);
	}
	.port-top {
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		position: relative;
		line-height: 1;
	}
	.port-num {
		font-size: 0.56rem;
		font-weight: 700;
		color: var(--color-label);
	}
	.port.is-up .port-num {
		color: var(--color-bright);
	}
	.port.st-down-watched .port-num {
		color: var(--color-red);
	}
	.port.dense .port-num {
		font-size: 0.48rem;
	}
	.port-watch {
		position: absolute;
		left: 1px;
		top: 1px;
		width: 0.24rem;
		height: 0.24rem;
		background: var(--color-bright);
	}
	.port.st-down-watched .port-watch {
		background: var(--color-red);
	}
	.jack-svg {
		width: 100%;
		height: auto;
		display: block;
	}
	.port-load {
		width: 86%;
		height: 2px;
		background: rgb(255 255 255 / 0.06);
		overflow: hidden;
	}
	.port-load i {
		display: block;
		height: 100%;
		background: currentColor;
	}

	/* Couleurs d'état des prises */
	.port.st-up-10g {
		color: var(--sec);
		border-color: color-mix(in srgb, var(--sec) 55%, var(--color-line));
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--sec) 14%, #14141d) 0%,
			#090b0f 100%
		);
	}
	.port.st-up-2g5 {
		color: #9a6cff;
		border-color: color-mix(in srgb, #9a6cff 55%, var(--color-line));
		background: linear-gradient(180deg, color-mix(in srgb, #9a6cff 14%, #14141d) 0%, #0a0910 100%);
	}
	.port.st-up-1g {
		color: var(--color-green);
		border-color: color-mix(in srgb, var(--color-green) 48%, var(--color-line));
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--color-green) 11%, #131618) 0%,
			#080b0a 100%
		);
	}
	.port.st-up-100m {
		color: #62a8d8;
		border-color: color-mix(in srgb, #62a8d8 48%, var(--color-line));
		background: linear-gradient(180deg, color-mix(in srgb, #62a8d8 11%, #12151c) 0%, #080a0e 100%);
	}
	.port.st-err {
		color: var(--color-warn);
		border-color: var(--color-warn);
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--color-warn) 18%, #1a140b) 0%,
			#0e0a05 100%
		);
	}
	.port.st-down-watched {
		color: var(--color-red);
		border-color: var(--color-red);
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--color-red) 24%, #1c0b0b) 0%,
			#100505 100%
		);
		animation: switch-blink 1.25s ease-in-out infinite;
	}
	.port.st-free {
		color: #4b4b58;
		border-color: #22222c;
		background: #09090d;
	}
	.port.st-admin-down {
		color: #383844;
		border-color: #1c1c24;
		background: repeating-linear-gradient(-45deg, #0a0a0f, #0a0a0f 3px, #13131b 3px, #13131b 6px);
	}

	@keyframes switch-blink {
		0%,
		100% {
			box-shadow: inset 0 0 8px rgb(255 26 26 / 0.35);
		}
		50% {
			box-shadow: inset 0 0 2px rgb(255 26 26 / 0.08);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.port.st-down-watched {
			animation: none;
		}
	}

	/* Fiche du port sélectionné */
	.inspector {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 0.75rem;
		padding: 0.45rem 0.6rem;
		background: rgb(255 255 255 / 0.025);
		border: 1px solid var(--color-line);
		border-left: 2px solid var(--acc);
	}
	.insp-main {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem 0.55rem;
	}
	.insp-port {
		color: var(--color-bright);
		font-weight: 700;
	}
	.insp-alias {
		font-family: var(--font-display);
		font-size: 0.9rem;
		font-weight: 600;
		color: var(--acc);
	}
	.insp-badge {
		padding: 0.05rem 0.34rem;
		font-size: 0.6rem;
		letter-spacing: 0.1em;
		border: 1px solid currentColor;
	}
	.insp-badge.st-up-10g {
		color: var(--sec);
	}
	.insp-badge.st-up-2g5 {
		color: #9a6cff;
	}
	.insp-badge.st-up-1g {
		color: var(--color-green);
	}
	.insp-badge.st-up-100m {
		color: #62a8d8;
	}
	.insp-badge.st-err {
		color: var(--color-warn);
	}
	.insp-badge.st-down-watched {
		color: var(--color-red);
	}
	.insp-badge.st-free,
	.insp-badge.st-admin-down {
		color: var(--color-label);
	}
	.insp-metrics {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.55rem;
		font-size: 0.68rem;
	}
	.insp-metrics b {
		font-weight: 600;
	}
	.watch-btn {
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-text);
		font: inherit;
		font-size: 0.62rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		padding: 0.24rem 0.5rem;
		cursor: pointer;
	}
	.watch-btn:hover {
		border-color: var(--acc);
		color: var(--color-bright);
	}
	.watch-btn.on {
		border-color: var(--acc);
		color: var(--acc);
		background: color-mix(in srgb, var(--acc) 12%, #000);
	}

	/* Top trafic */
	.top-list {
		padding-top: 0.45rem;
		border-top: 1px solid var(--color-line-soft);
	}
	.section-mini {
		font-size: 0.58rem;
		letter-spacing: 0.15em;
		text-transform: uppercase;
		margin: 0 0 0.3rem;
	}
	.top-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.22rem 0.8rem;
	}
	@container card (max-width: 34rem) {
		.top-grid {
			grid-template-columns: 1fr;
		}
	}
	.top-item {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.45rem;
		padding: 0.18rem 0.3rem;
		border: 0;
		background: transparent;
		color: var(--color-text);
		font: inherit;
		font-size: 0.67rem;
		text-align: left;
		cursor: pointer;
	}
	.top-item:hover {
		background: rgb(255 255 255 / 0.04);
	}
	.t-p {
		color: var(--color-bright);
		font-weight: 700;
	}
	.t-a {
		font-family: var(--font-display);
		font-size: 0.84rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.t-r {
		color: var(--sec);
		white-space: nowrap;
	}

	/* Vue condensée */
	.compact-kpis {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.35rem 0.75rem;
	}
	.compact-big {
		font-size: 1.4rem;
		font-weight: 700;
		color: var(--color-bright);
		line-height: 1;
	}
	.compact-big small {
		font-size: 0.75rem;
		font-weight: 400;
		color: var(--color-label);
	}
	.compact-rates {
		font-size: 0.72rem;
	}
	.compact-rates .sep {
		color: var(--color-label);
		margin: 0 0.2rem;
	}
	.led-strip {
		display: grid;
		gap: 3px;
	}
	.led {
		height: 0.65rem;
		padding: 0;
		border: 1px solid #262632;
		background: #13131a;
		cursor: pointer;
	}
	.led.selected {
		outline: 1px solid var(--acc);
		outline-offset: 1px;
	}
	.led.st-up-10g {
		background: var(--sec);
		border-color: var(--sec);
	}
	.led.st-up-2g5 {
		background: #9a6cff;
		border-color: #9a6cff;
	}
	.led.st-up-1g {
		background: var(--color-green);
		border-color: var(--color-green);
	}
	.led.st-up-100m {
		background: #62a8d8;
		border-color: #62a8d8;
	}
	.led.st-err {
		background: var(--color-warn);
		border-color: var(--color-warn);
	}
	.led.st-down-watched {
		background: var(--color-red);
		border-color: var(--color-red);
	}
	.led.st-admin-down {
		opacity: 0.35;
	}
	.compact-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.35rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--color-line-soft);
		font-size: 0.66rem;
		color: var(--color-label);
	}
	.tone-down {
		color: var(--color-red);
	}
	.tone-warn {
		color: var(--color-warn);
	}
	.tone-ok {
		color: var(--color-green);
	}

	/* Contrôles dans la roue crantée */
	.switch-mode {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.mode-chain {
		display: flex;
	}
	.mode-chain button {
		flex: 1;
		min-height: var(--hit);
	}
	.watch-list {
		margin: 0;
		padding: 0;
		border: 0;
	}
	.watch-scroll {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		max-height: 11rem;
		overflow-y: auto;
		padding-right: 0.2rem;
	}
	.watch-item {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.72rem;
	}
	.watch-name {
		color: var(--color-bright);
		flex-shrink: 0;
	}
	.watch-alias {
		color: var(--color-label);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		flex: 1;
	}
	.watch-spd {
		color: var(--color-label);
		font-size: 0.66rem;
		flex-shrink: 0;
	}
	.watch-spd.up {
		color: var(--color-green);
	}
</style>
