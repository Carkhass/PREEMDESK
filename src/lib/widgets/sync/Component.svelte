<script>
	import { formatBytes } from '#lib/format.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Stockage & Fichiers (Syncthing + MinIO / Garage S3) : dossiers synchronisés,
	 * pairs actifs, conflits, quota objet et santé des nœuds/disques.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	let tab = $state(/** @type {'all' | 'syncthing' | 's3'} */ ('all'));

	const syncthingSources = $derived(/** @type {any[]} */ (data?.syncthing ?? []));
	const folders = $derived(/** @type {any[]} */ (data?.folders ?? []));
	const s3 = $derived(/** @type {any[]} */ (data?.s3 ?? []));
	const hasBoth = $derived(syncthingSources.length > 0 && s3.length > 0);
	const effectiveTab = $derived(
		hasBoth ? tab : s3.length && !syncthingSources.length ? 's3' : 'all'
	);

	const peersSummary = $derived.by(() => {
		const online = syncthingSources.reduce((s, item) => s + (item.onlinePeers ?? 0), 0);
		const total = syncthingSources.reduce((s, item) => s + (item.totalPeers ?? 0), 0);
		return { online, total };
	});
</script>

<Panel tag={t('FICHIERS // SYNC & S3')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if data?.errorCount}
				<b class="warn">{t('{n} alerte(s)', { n: data.errorCount })}</b>&nbsp;·&nbsp;
			{/if}
			{#if folders.length}
				<b class="text-bright">{folders.length}</b> {t('dossiers')}
			{:else if s3.length}
				<b class="text-bright">{s3.reduce((s, c) => s + (c.bucketsCount ?? 0), 0)}</b>
				{t('buckets')}
			{/if}
		</span>
	{/snippet}

	{#if hasBoth}
		<div class="tabs font-mono">
			<button type="button" class:active={tab === 'all'} onclick={() => (tab = 'all')}
				>{t('TOUT')}</button
			>
			<button type="button" class:active={tab === 'syncthing'} onclick={() => (tab = 'syncthing')}>
				SYNCTHING
			</button>
			<button type="button" class:active={tab === 's3'} onclick={() => (tab = 's3')}
				>S3 // MINIO</button
			>
		</div>
	{/if}

	<div class="scroll font-mono">
		{#if !folders.length && !s3.length}
			<p class="empty">{t('Aucune source Syncthing ou S3 configurée.')}</p>
		{:else}
			{#if (effectiveTab === 'all' || effectiveTab === 'syncthing') && syncthingSources.length}
				<section class="block">
					<header class="sec-head">
						<span class="cw-label">SYNCTHING</span>
						<span class="sec-meta">
							<b class="text-bright">{peersSummary.online}</b> / {peersSummary.total}
							{t('pairs')}
						</span>
					</header>
					<ul class="list">
						{#each folders as f (`${f.source}:${f.id}`)}
							<li class="folder" data-state={f.state} data-search>
								<div class="frow">
									<span class="dot" aria-hidden="true"></span>
									<span class="name">{f.name}</span>
									{#if f.state === 'error'}
										<span class="badge err">{t('{n} err.', { n: f.errors || 1 })}</span>
									{:else if f.state === 'paused'}
										<span class="badge muted">{t('PAUSE')}</span>
									{:else if f.state === 'syncing'}
										<span class="badge syncing">{f.pct ?? 0}%</span>
									{:else}
										<span class="badge ok">100%</span>
									{/if}
									<span class="size">{formatBytes(f.globalBytes, { short: true })}</span>
								</div>
								{#if f.state === 'syncing' && f.pct !== null}
									<div class="bar"><div class="fill" style="width:{f.pct}%"></div></div>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if (effectiveTab === 'all' || effectiveTab === 's3') && s3.length}
				<section class="block">
					{#each s3 as cluster (cluster.source)}
						{@const pct = cluster.totalBytes
							? Math.min(100, Math.round((cluster.usedBytes / cluster.totalBytes) * 100))
							: 0}
						<div class="s3-card" class:bad={!cluster.online} data-search>
							<header class="sec-head">
								<span class="title">
									<span class="dot" aria-hidden="true"></span>
									{#if cluster.href}
										<a href={cluster.href} target="_blank" rel="noopener noreferrer">
											{cluster.source} ↗
										</a>
									{:else}
										<b>{cluster.source}</b>
									{/if}
									<span class="chip">{cluster.engine}</span>
								</span>
								<span class="sec-meta">
									<b class="text-bright">{cluster.bucketsCount}</b>
									{t('buckets')} ·
									{cluster.drivesOnline}/{cluster.drivesOnline + cluster.drivesOffline}
									{t('disques')}
								</span>
							</header>
							<div class="quota-row">
								<span class="text-label">
									{formatBytes(cluster.usedBytes, { short: true })}
									{#if cluster.totalBytes}
										/ {formatBytes(cluster.totalBytes, { short: true })} ({pct}%)
									{/if}
								</span>
							</div>
							{#if cluster.totalBytes > 0}
								<div class="bar">
									<div class="fill" class:warn={pct >= 90} style="width:{pct}%"></div>
								</div>
							{/if}
							{#if cluster.buckets?.length}
								<div class="buckets">
									{#each cluster.buckets.slice(0, 4) as b (b.name)}
										<span class="bucket">
											<b>{b.name}</b>
											<span class="text-label">{formatBytes(b.bytes, { short: true })}</span>
										</span>
									{/each}
								</div>
							{/if}
						</div>
					{/each}
				</section>
			{/if}
		{/if}
	</div>
</Panel>

<style>
	.tabs {
		display: flex;
		gap: 0.35rem;
		margin-bottom: 0.45rem;
	}
	.tabs button {
		padding: 0.14rem 0.45rem;
		border: 1px solid var(--color-line);
		background: transparent;
		color: var(--color-label);
		font-size: 0.62rem;
		cursor: pointer;
	}
	.tabs button.active {
		border-color: var(--pri);
		color: var(--pri);
	}
	.scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		font-size: 0.72rem;
	}
	.block {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.sec-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding-bottom: 0.2rem;
		border-bottom: 1px solid var(--color-line);
	}
	.sec-meta {
		font-size: 0.64rem;
		color: var(--color-label);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.folder {
		padding: 0.28rem 0.2rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 50%, transparent);
	}
	.frow {
		display: grid;
		grid-template-columns: 0.45rem minmax(0, 1fr) auto 6.5ch;
		gap: 0.5rem;
		align-items: center;
	}
	.dot {
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 50%;
		background: var(--color-green);
	}
	.folder[data-state='syncing'] .dot {
		background: var(--sec);
	}
	.folder[data-state='error'] .dot,
	.s3-card.bad .dot {
		background: var(--color-warn);
		box-shadow: 0 0 0.35rem var(--color-warn);
	}
	.folder[data-state='paused'] .dot {
		background: var(--color-label);
	}
	.name {
		color: var(--color-ink);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.badge {
		font-size: 0.6rem;
		padding: 0.05rem 0.3rem;
		border: 1px solid var(--color-line);
	}
	.badge.ok {
		color: var(--color-green);
	}
	.badge.syncing {
		color: var(--sec);
		border-color: var(--sec);
	}
	.badge.err {
		color: var(--color-warn);
		border-color: var(--color-warn);
	}
	.badge.muted {
		color: var(--color-label);
	}
	.size {
		color: var(--color-bright);
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.bar {
		height: 3px;
		margin-top: 0.25rem;
		background: color-mix(in srgb, var(--color-line) 65%, transparent);
	}
	.fill {
		height: 100%;
		background: var(--sec);
	}
	.fill.warn {
		background: var(--color-warn);
	}
	.s3-card {
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
		padding: 0.35rem 0.4rem;
		border: 1px solid var(--color-line);
	}
	.title {
		display: inline-flex;
		align-items: center;
		gap: 0.38rem;
	}
	.title a {
		color: var(--color-bright);
		text-decoration: none;
	}
	.chip {
		font-size: 0.56rem;
		padding: 0.04rem 0.28rem;
		border: 1px solid var(--color-line);
		color: var(--sec);
	}
	.quota-row {
		font-size: 0.66rem;
	}
	.buckets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.6rem;
		margin-top: 0.15rem;
		font-size: 0.62rem;
	}
	.bucket {
		display: inline-flex;
		gap: 0.3rem;
		padding: 0.08rem 0.3rem;
		background: color-mix(in srgb, var(--color-line) 35%, transparent);
	}
	.warn {
		color: var(--color-warn);
	}
	.empty {
		margin: 0;
		color: var(--color-label);
	}
</style>
