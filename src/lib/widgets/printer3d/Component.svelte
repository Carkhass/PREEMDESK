<script>
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Imprimantes 3D (Bambu Lab LAN MQTT, Klipper/Moonraker, OctoPrint) : état d'impression,
	 * barre d'avancement, températures buse/plateau/chambre, bobines AMS et aperçu webcam éventuel.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading'
	 * }}
	 */
	let { data, status } = $props();

	const printers = $derived(/** @type {any[]} */ (data?.printers ?? []));
	const printingCount = $derived(data?.printing ?? 0);

	/** Aperçus vidéo dépliés à la demande (fermés par défaut pour préserver les connexions LAN). @type {Record<string, boolean>} */
	let openCams = $state({});
	/** @type {Record<string, boolean>} */
	let camErrors = $state({});
	/** @type {Record<string, number>} */
	let camNonce = $state({});

	/** @param {string} id */
	function toggleCam(id) {
		const next = !openCams[id];
		openCams = { ...openCams, [id]: next };
		camErrors = { ...camErrors, [id]: false };
		if (next) camNonce = { ...camNonce, [id]: (camNonce[id] ?? 0) + 1 };
	}

	/** @param {string} id */
	function retryCam(id) {
		camErrors = { ...camErrors, [id]: false };
		camNonce = { ...camNonce, [id]: (camNonce[id] ?? 0) + 1 };
	}

	/** @param {string} state */
	const stateLabel = (state) => {
		if (state === 'printing') return t('EN COURS');
		if (state === 'paused') return t('EN PAUSE');
		if (state === 'error') return t('ERREUR');
		return t('PRÊTE');
	};

	/** @param {number | null | undefined} min */
	const formatEta = (min) => {
		if (min === null || min === undefined || min <= 0) return '—';
		const h = Math.floor(min / 60);
		const m = min % 60;
		return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
	};

	/** @param {number | null | undefined} actual @param {number | null | undefined} target */
	const formatTemp = (actual, target) => {
		if (actual === null || actual === undefined) return '—';
		return target !== null && target !== undefined && target > 0
			? `${actual}° / ${target}°C`
			: `${actual}°C`;
	};
</script>

<Panel
	tag={t('IMPRESSION 3D')}
	source={printers.length === 1 ? printers[0].name : undefined}
	{status}
	hasData={!!data}
>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if printingCount}
				<b class="active-count">{printingCount}</b>
				{t({ one: 'impression', other: 'impressions' }, { n: printingCount })}
			{:else}
				{t({ one: '{n} imprimante', other: '{n} imprimantes' }, { n: printers.length })}
			{/if}
		</span>
	{/snippet}

	{#if !printers.length}
		<p class="empty font-mono">{t('Aucune imprimante 3D configurée.')}</p>
	{:else}
		<ul class="printers font-mono">
			{#each printers as p (p.id)}
				<li
					class="printer"
					class:printing={p.state === 'printing'}
					class:paused={p.state === 'paused'}
					class:error={p.state === 'error' || p.online === false}
					data-search
				>
					<div class="head">
						<span class="title">
							<span class="dot" aria-hidden="true"></span>
							{#if p.href}
								<a href={p.href} target="_blank" rel="noopener noreferrer">{p.name} ↗</a>
							{:else}
								<b>{p.name}</b>
							{/if}
							<span class="chip">{p.engine}</span>
						</span>
						<span class="state">
							{#if !p.online}
								{t('HORS LIGNE')}
							{:else}
								{stateLabel(p.state)}{#if p.progress !== null && p.state !== 'idle'}
									· {p.progress} %{/if}
							{/if}
						</span>
					</div>

					{#if p.online}
						{#if p.file || (p.progress !== null && p.state !== 'idle')}
							<div class="job">
								<span class="file" title={p.file || undefined}>{p.file || t('Tâche active')}</span>
								<span class="eta">
									{#if p.layer !== null && p.totalLayers}{t('Couche')} {p.layer}/{p.totalLayers} ·
									{/if}
									{#if p.remainingMin}{t('Reste')}
										<b class="text-bright">{formatEta(p.remainingMin)}</b>{/if}
								</span>
							</div>
							{#if p.progress !== null}
								<span class="cw-seg" role="img" aria-label="{p.progress} %">
									<span style="width:{Math.min(100, Math.max(0, p.progress))}%"></span>
								</span>
							{/if}
						{/if}

						<div class="specs">
							<span class="spec">
								<small>{t('BUSE')}</small>
								<b class="hot">{formatTemp(p.nozzle, p.nozzleTarget)}</b>
							</span>
							<span class="spec">
								<small>{t('PLATEAU')}</small>
								<b class="bed">{formatTemp(p.bed, p.bedTarget)}</b>
							</span>
							{#if p.chamber !== null}
								<span class="spec">
									<small>{t('CHAMBRE')}</small>
									<b>{p.chamber}°C</b>
								</span>
							{:else if p.fanPct !== null}
								<span class="spec">
									<small>{t('VENTILO')}</small>
									<b>{p.fanPct} %</b>
								</span>
							{/if}
							{#if p.hasSnapshot}
								<span class="snap-actions">
									<button
										type="button"
										class="snap-link"
										class:active={Boolean(openCams[p.id])}
										aria-expanded={Boolean(openCams[p.id])}
										onclick={() => toggleCam(p.id)}
										title={t('Aperçu caméra')}
									>
										{openCams[p.id] ? t('MASQUER') : t('CAMÉRA')}
									</button>
									<a
										class="snap-link"
										href="/api/hardware/snapshot?kind=printer3d&source={encodeURIComponent(
											p.id
										)}&stream=1"
										target="_blank"
										rel="noopener noreferrer"
										title={t('Ouvrir le flux dans un onglet')}
									>
										↗
									</a>
								</span>
							{/if}
						</div>

						{#if p.hasSnapshot && openCams[p.id]}
							<div class="cam-box">
								{#if camErrors[p.id]}
									<div class="cam-err">
										<span>{t('Caméra indisponible')}</span>
										<button type="button" class="snap-link" onclick={() => retryCam(p.id)}>
											{t('RÉESSAYER')}
										</button>
									</div>
								{:else}
									<img
										class="cam-img"
										src="/api/hardware/snapshot?kind=printer3d&source={encodeURIComponent(
											p.id
										)}&stream=1&n={camNonce[p.id] ?? 0}"
										alt="{p.name} · {t('Caméra')}"
										onerror={() => (camErrors = { ...camErrors, [p.id]: true })}
									/>
								{/if}
							</div>
						{/if}

						{#if p.filaments?.length}
							<div class="ams">
								{#each p.filaments as f (f.slot)}
									<span class="spool" title="{f.slot} · {f.material}">
										<i style="background:{f.color}" aria-hidden="true"></i>
										<span>{f.material}</span>
									</span>
								{/each}
							</div>
						{/if}

						{#if p.error}
							<p class="err">{p.error}</p>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</Panel>

<style>
	.active-count {
		color: var(--sec);
	}
	.empty {
		margin: 0;
		padding: 0.4rem 0;
		color: var(--color-label);
		font-size: 0.72rem;
	}
	.printers {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		font-size: 0.72rem;
	}
	.printer {
		display: flex;
		flex-direction: column;
		gap: 0.38rem;
		padding: 0.48rem 0.6rem;
		border: 1px solid var(--color-line-soft);
		background: rgb(255 255 255 / 0.02);
		border-left: 3px solid var(--color-line);
	}
	.printer.printing {
		border-left-color: var(--sec);
	}
	.printer.paused {
		border-left-color: var(--color-warn);
	}
	.printer.error {
		border-left-color: var(--color-red);
		background: rgb(255 26 26 / 0.08);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.title {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}
	.title a,
	.title b {
		color: var(--color-bright);
		font-weight: 700;
		text-decoration: none;
	}
	.title a:hover {
		color: var(--acc);
	}
	.dot {
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 999px;
		background: var(--color-green);
		flex: none;
	}
	.printer.printing .dot {
		background: var(--sec);
	}
	.printer.paused .dot {
		background: var(--color-warn);
	}
	.printer.error .dot {
		background: var(--color-red);
	}
	.chip {
		padding: 0.05rem 0.35rem;
		border: 1px solid var(--color-line);
		color: var(--color-label);
		font-size: 0.6rem;
		letter-spacing: 0.08em;
	}
	.state {
		color: var(--color-label);
		font-weight: 700;
		font-size: 0.66rem;
		white-space: nowrap;
	}
	.printer.printing .state {
		color: var(--sec);
	}
	.printer.paused .state {
		color: var(--color-warn);
	}
	.printer.error .state {
		color: var(--color-red);
	}
	.job {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.35rem;
	}
	.file {
		color: var(--color-bright);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		max-width: 100%;
	}
	.eta {
		color: var(--color-label);
		font-size: 0.65rem;
	}
	.specs {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem 0.85rem;
	}
	.spec {
		display: inline-flex;
		align-items: baseline;
		gap: 0.3rem;
	}
	.spec small {
		color: var(--color-label);
		font-size: 0.6rem;
		letter-spacing: 0.08em;
	}
	.spec .hot {
		color: var(--color-warn);
	}
	.spec .bed {
		color: var(--acc);
	}
	.snap-actions {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}
	.snap-link {
		padding: 0.12rem 0.4rem;
		border: 1px solid var(--color-line);
		background: transparent;
		color: var(--color-ink);
		text-decoration: none;
		font-size: 0.62rem;
		cursor: pointer;
	}
	.snap-link:hover,
	.snap-link.active {
		border-color: var(--acc);
		color: var(--acc);
	}
	.cam-box {
		width: fit-content;
		max-width: 100%;
		margin-inline: auto;
		border: 1px solid var(--color-line-soft);
		background: #050508;
		overflow: hidden;
	}
	.cam-box:has(.cam-err) {
		width: 100%;
	}
	.cam-img {
		display: block;
		max-width: 100%;
		max-height: 22rem;
		width: auto;
		height: auto;
		background: #050508;
	}
	.cam-err {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.45rem 0.55rem;
		color: var(--color-label);
		font-size: 0.66rem;
	}
	.ams {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		padding-top: 0.15rem;
	}
	.spool {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.08rem 0.35rem;
		border: 1px solid var(--color-line-soft);
		background: rgb(0 0 0 / 0.35);
		font-size: 0.62rem;
		color: var(--color-ink);
	}
	.spool i {
		width: 0.55rem;
		height: 0.55rem;
		border: 1px solid rgb(255 255 255 / 0.3);
	}
	.err {
		margin: 0;
		color: var(--color-red);
		font-size: 0.68rem;
	}
</style>
