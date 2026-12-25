<script>
	import { formatUptime, sparkPoints } from '#lib/format.js';
	import { locale, t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';

	/**
	 * La box, en lecture seule : la ligne et son état, le débit en direct face à la capacité de
	 * l'abonnement (avec ses dix dernières minutes), les appareils connectés, le Wi-Fi et la box.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet,
	 *   options?: { hide?: string[] },
	 *   onhide?: (hide: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, tabs, options = {}, onhide } = $props();
	const hidden = $derived(hiddenOf('router', options.hide));

	const uid = $props.id();
	const whole = $derived(new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }));
	const decimal = $derived(
		new Intl.NumberFormat(locale(), {
			minimumFractionDigits: 1,
			maximumFractionDigits: 1
		})
	);
	const MEDIA = /** @type {Record<string, string>} */ ({
		get ftth() {
			return t('FIBRE');
		},
		xdsl: 'ADSL / VDSL',
		backup_4g: '4G'
	});
	const STATES = /** @type {Record<string, string>} */ ({
		get up() {
			return t('EN SERVICE');
		},
		get going_up() {
			return t('CONNEXION…');
		},
		get going_down() {
			return t('DÉCONNEXION…');
		},
		get down() {
			return t('COUPÉE');
		}
	});
	const tone = $derived(data?.state === 'up' ? 'ok' : data?.state === 'going_up' ? 'warn' : 'down');

	/** En bits, comme les abonnements : kb/s, Mb/s, Gb/s. @param {number | null | undefined} bytes */
	function bits(bytes) {
		if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return { value: '—', unit: '' };
		const b = bytes * 8;
		/** @param {number} n @param {boolean} round */
		const shown = (n, round) => (round ? whole : decimal).format(n);
		if (b >= 1e9) return { value: shown(b / 1e9, b >= 1e10), unit: t('Gb/s') };
		if (b >= 1e6) return { value: shown(b / 1e6, b >= 1e8), unit: t('Mb/s') };
		return { value: whole.format(b / 1e3), unit: t('kb/s') };
	}

	const rows = $derived(
		data
			? [
					{
						id: 'down',
						arrow: '↓',
						label: t('Reçu'),
						now: data.down,
						max: data.maxDown,
						curve: data.history?.down
					},
					{
						id: 'up',
						arrow: '↑',
						label: t('Envoyé'),
						now: data.up,
						max: data.maxUp,
						curve: data.history?.up
					}
				]
			: []
	);
	/** @param {number | null} now @param {number | null} max */
	const share = (now, max) => (now !== null && max ? Math.min(100, (now / max) * 100) : 0);
</script>

{#snippet gear()}
	<CardGear title={t('Box')} fields={CARD_FIELDS.router} {hidden} {onhide} />
{/snippet}

<Panel
	tag={t('BOX')}
	source={data?.source}
	{status}
	hasData={!!data}
	{tabs}
	tagAction={onhide ? gear : undefined}
>
	{#if data}
		<div class="box font-mono">
			<p class="line m-0" data-tone={tone}>
				<span class="dot" aria-hidden="true"></span>
				<b>{MEDIA[data.media] ?? t('LIGNE')}</b>
				<span>{STATES[data.state] ?? data.state}</span>
				{#if data.wanIp}
					<span class="wan-ip text-label">WAN {data.wanIp}</span>
				{/if}
			</p>

			<!-- `data-stretch` : étirée, la carte agrandit ses tuiles ; en édition, cette place compte comme libre. -->
			{#if !hidden.has('rates')}
				<ul class="rates m-0 list-none p-0" data-stretch>
					{#each rows as row (row.id)}
						{@const now = bits(row.now)}
						{@const curve = row.curve ? sparkPoints(row.curve, 100) : null}
						<li class="rate" data-dir={row.id}>
							{#if curve?.line}
								<svg
									class="curve"
									viewBox="0 0 100 100"
									preserveAspectRatio="none"
									aria-hidden="true"
								>
									<polygon points={curve.area} />
									<polyline points={curve.line} />
								</svg>
							{/if}
							<span class="text-label">{row.arrow} {row.label}</span>
							<span class="value"><b>{now.value}</b><small>{now.unit}</small></span>
							{#if row.max}
								<span class="bar" aria-hidden="true"
									><i style:width="{share(row.now, row.max)}%"></i></span
								>
								<small class="cap text-label"
									>{t('sur {value} {unit}', {
										value: bits(row.max).value,
										unit: bits(row.max).unit
									})}</small
								>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			<ul class="facts m-0 list-none p-0">
				{#if data.devices && !hidden.has('devices')}
					<li>
						{#snippet devices()}
							<b>{data.devices.online}</b>
							<span class="text-label"
								>{t(
									{ one: 'appareil connecté', other: 'appareils connectés' },
									{ n: data.devices.online }
								)}{data.devices.wifi !== null
									? t(' · {n} en Wi-Fi', { n: data.devices.wifi })
									: ''}</span
							>
						{/snippet}
						{#if data.devices.names?.length}
							<CardMenu
								id="{uid}-devices"
								label={t('appareils')}
								title={t('{n} appareils connectés : la liste', { n: data.devices.online })}
								trigger={devices}
							>
								<ul class="names m-0 list-none p-0 font-mono">
									{#each data.devices.names as name, i (i)}<li>{name}</li>{/each}
									{#if data.devices.online > data.devices.names.length}
										<li class="text-label">
											{t('et {n} de plus', { n: data.devices.online - data.devices.names.length })}
										</li>
									{/if}
								</ul>
							</CardMenu>
						{:else}
							{@render devices()}
						{/if}
					</li>
				{/if}
				{#if data.wifi && !hidden.has('wifi')}
					<li>
						<span class="text-label">Wi-Fi</span>
						{#if !data.wifi.enabled}
							<b class="off">{t('COUPÉ')}</b>
						{:else}
							{#each data.wifi.bands as band (band.name)}
								<span class="band" class:off={!band.active}>{band.name}</span>
							{/each}
						{/if}
					</li>
				{/if}
				{#if data.vpn?.tunnels?.length && !hidden.has('vpn')}
					{@const vpnDown = data.vpn.total - data.vpn.up}
					<li>
						{#snippet vpnTrigger()}
							<span class="text-label">VPN</span>
							<b class:ok={vpnDown === 0} class:warn={vpnDown > 0}>{data.vpn.up}/{data.vpn.total}</b
							>
							<span class="text-label"
								>{t({ one: 'tunnel actif', other: 'tunnels actifs' }, { n: data.vpn.up })}</span
							>
						{/snippet}
						<CardMenu
							id="{uid}-vpn"
							label="VPN"
							title={t('{up}/{total} tunnels VPN : la liste', {
								up: data.vpn.up,
								total: data.vpn.total
							})}
							trigger={vpnTrigger}
						>
							<ul class="names m-0 list-none p-0 font-mono">
								{#each data.vpn.tunnels as tunnel, i (`${tunnel.kind}-${tunnel.name}-${i}`)}
									<li class="menu-row">
										<span class="state-dot" class:on={tunnel.up} aria-hidden="true"></span>
										<span class="kind-pill"
											>{tunnel.kind === 'wireguard'
												? 'WG'
												: tunnel.kind === 'openvpn'
													? 'OVPN'
													: 'IPSEC'}</span
										>
										<span class="row-name">{tunnel.name}</span>
										{#if tunnel.detail}<span class="row-meta text-label">{tunnel.detail}</span>{/if}
									</li>
								{/each}
							</ul>
						</CardMenu>
					</li>
				{/if}
				{#if data.services?.items?.length && !hidden.has('services')}
					{@const stoppedN = data.services.stopped?.length ?? 0}
					<li>
						{#snippet svcTrigger()}
							<span class="text-label">{t('Services')}</span>
							<b class:ok={stoppedN === 0} class:warn={stoppedN > 0}
								>{data.services.running}/{data.services.total}</b
							>
							<span class="text-label"
								>{stoppedN
									? t({ one: '· {n} arrêté', other: '· {n} arrêtés' }, { n: stoppedN })
									: t('actifs')}</span
							>
						{/snippet}
						<CardMenu
							id="{uid}-services"
							label={t('Services')}
							title={t('{running}/{total} services du routeur', {
								running: data.services.running,
								total: data.services.total
							})}
							trigger={svcTrigger}
						>
							<ul class="names m-0 list-none p-0 font-mono">
								{#each data.services.items as svc, i (`${svc.id}-${i}`)}
									<li class="menu-row">
										<span class="state-dot" class:on={svc.running} aria-hidden="true"></span>
										<span class="row-name" class:warn={!svc.running}>{svc.name}</span>
										<span class="row-meta text-label">{svc.running ? t('actif') : t('arrêté')}</span
										>
									</li>
								{/each}
							</ul>
						</CardMenu>
					</li>
				{/if}
				{#if data.box && !hidden.has('box')}
					<li>
						<span class="text-label">{data.box.model || t('Box')}</span>
						{#if data.box.temp !== null}<b>{data.box.temp} °C</b>{/if}
						{#if data.box.uptime !== null}
							<span class="uptime text-label"
								>{t('· allumée depuis {uptime}', { uptime: formatUptime(data.box.uptime) })}</span
							>
						{/if}
					</li>
				{/if}
			</ul>
		</div>
	{/if}
</Panel>

<style>
	/* La carte se remplit : les tuiles de débit prennent la hauteur que la ligne et les infos laissent. */
	.box {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		font-size: 0.75rem;
	}
	.line {
		--c: var(--color-green);
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--c);
		letter-spacing: 0.08em;
	}
	.line[data-tone='warn'] {
		--c: var(--color-warn);
	}
	.wan-ip {
		margin-left: auto;
		font-size: 0.65rem;
		font-variant-numeric: tabular-nums;
	}
	.line[data-tone='down'] {
		--c: var(--color-red);
	}
	.line b {
		font-size: 0.9rem;
	}
	.dot {
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 50%;
		background: var(--c);
		box-shadow: var(--no-glow, 0 0 calc(0.5rem * var(--glow)) var(--c));
	}
	/* Côte à côte dès 2 × 6,5 rem : une carte étroite ne les empile pas. */
	.rates {
		flex: 1 1 auto;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
		gap: 0.4rem;
	}
	.rate {
		--c: var(--acc);
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
		padding: 0.35rem 0.5rem;
		border-left: 2px solid var(--c);
		background: rgb(0 0 0 / 0.35);
	}
	.rate[data-dir='up'] {
		--c: var(--color-bright);
	}
	/* Les dix dernières minutes en filigrane, sous la valeur. */
	.curve {
		position: absolute;
		inset: 35% 0 0 0;
		z-index: -1;
		width: 100%;
		height: 65%;
		opacity: 0.45;
	}
	.curve polygon {
		fill: var(--c);
		fill-opacity: 0.12;
	}
	.curve polyline {
		fill: none;
		stroke: var(--c);
		stroke-width: 1.25;
		vector-effect: non-scaling-stroke;
	}
	.value {
		display: flex;
		align-items: baseline;
		gap: 0.25rem;
		color: var(--c);
	}
	.value b {
		font-size: 1.35rem;
		font-weight: 600;
		line-height: 1.1;
	}
	.bar {
		height: 3px;
		background: var(--color-line);
	}
	.bar i {
		display: block;
		height: 100%;
		background: var(--c);
	}
	.facts {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.facts li,
	.facts :global(.trigger) {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.4rem;
	}
	.facts :global(.trigger:hover .text-label) {
		color: var(--color-bright);
		text-decoration: underline dotted;
	}
	.facts b {
		color: var(--color-bright);
		font-size: 0.95rem;
	}
	.band {
		color: var(--color-green);
	}
	.ok {
		color: var(--color-green);
	}
	.warn {
		color: var(--color-warn);
	}
	.off {
		color: var(--color-label);
		text-decoration: line-through;
	}
	.names {
		max-height: 16rem;
		min-width: 14rem;
		padding: 0.2rem 0.4rem;
		overflow-y: auto;
		font-size: 0.72rem;
		line-height: 1.6;
	}
	.menu-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
	}
	.state-dot {
		width: 0.42rem;
		height: 0.42rem;
		border-radius: 50%;
		flex-shrink: 0;
		background: var(--color-warn);
	}
	.state-dot.on {
		background: var(--color-green);
	}
	.kind-pill {
		font-size: 0.62rem;
		padding: 0 0.25rem;
		border: 1px solid var(--color-line);
		color: var(--sec);
		letter-spacing: 0.06em;
	}
	.row-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row-meta {
		margin-left: auto;
		font-size: 0.66rem;
		white-space: nowrap;
	}
	/* Haute, le débit s'écrit plus grand. */
	@container card (min-height: 21rem) {
		.value b {
			font-size: 1.9rem;
		}
	}
	/* Basse : l'essentiel seulement, la barre dit déjà la part de la capacité ; les infos se suivent sur
	   une ligne plutôt que de s'empiler. */
	@container card (max-height: 20.5rem) {
		.box {
			gap: 0.4rem;
		}
		/* L'étiquette et le débit sur une ligne, la barre dessous. */
		.rate {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: baseline;
			gap: 0.1rem 0.4rem;
			padding: 0.25rem 0.45rem;
		}
		.rate .bar {
			flex-basis: 100%;
		}
		.value b {
			font-size: 1.15rem;
		}
		.rate .cap,
		.uptime {
			display: none;
		}
		.facts {
			flex-direction: row;
			flex-wrap: wrap;
			gap: 0.15rem 1rem;
		}
	}
</style>
