<script>
	import { formatBytes, NO_VALUE } from '#lib/format.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';
	import ContainerLogs from './ContainerLogs.svelte';

	/**
	 * Chaque conteneur : ceux en défaut d'abord, avec leur raison, puis ceux qui tournent, les plus
	 * gourmands en tête, puis les arrêtés. Le CPU se lit comme `docker stats` : 100 % par cœur occupé.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', source?: string }}
	 */
	let { data, status, source } = $props();

	/** Bouton LOGS masqué en démo et hors du réseau local (`screenWidget` pose `logs: false`). */
	const canLogs = $derived(source !== 'mock' && !!data?.source && data?.logs !== false);
	let logsFor = $state('');
	/** @type {'all' | 'failing' | 'stopped' | 'heavy'} */
	let filter = $state('all');
	let search = $state('');

	const counts = $derived.by(() => {
		const rows = data?.rows ?? [];
		return {
			all: rows.length,
			failing: rows.filter((/** @type {any} */ r) => r.state === 'failing').length,
			stopped: rows.filter((/** @type {any} */ r) => r.state === 'stopped').length,
			heavy: rows.filter((/** @type {any} */ r) => r.state === 'running').length
		};
	});

	const visibleRows = $derived.by(() => {
		const rows = /** @type {any[]} */ (data?.rows ?? []);
		const needle = search.trim().toLocaleLowerCase('fr');
		let list = rows.filter((row) => {
			if (
				needle &&
				!String(row.name ?? '')
					.toLocaleLowerCase('fr')
					.includes(needle)
			)
				return false;
			if (filter === 'failing') return row.state === 'failing';
			if (filter === 'stopped') return row.state === 'stopped';
			if (filter === 'heavy') return row.state === 'running';
			return true;
		});
		if (filter === 'heavy') {
			list = [...list].sort(
				(a, b) =>
					(b.cpu ?? -1) - (a.cpu ?? -1) ||
					(b.mem ?? -1) - (a.mem ?? -1) ||
					String(a.name).localeCompare(String(b.name))
			);
		}
		return list;
	});

	/** @param {number | null} cpu */
	const cpuText = (cpu) =>
		cpu === null || cpu === undefined
			? NO_VALUE
			: `${cpu < 10 ? cpu.toFixed(1) : Math.round(cpu)} %`;
	/** @param {number | null} cpu */
	const cpuPct = (cpu) => (cpu === null || cpu === undefined ? 0 : Math.min(100, Math.max(0, cpu)));
	/** @param {number | null} mem */
	const memText = (mem) =>
		mem === null || mem === undefined ? NO_VALUE : formatBytes(mem, { short: true });
	/** @param {any} row */
	const memPct = (row) => {
		if (row.mem === null || row.mem === undefined) return 0;
		const cap = row.limit && row.limit > 0 ? row.limit : 4 * 1024 ** 3;
		return Math.min(100, Math.max(0, (row.mem / cap) * 100));
	};
	/** @param {any} row */
	const hint = (row) =>
		row.mem !== null && row.limit
			? t('{name} · RAM {used} sur {limit}', {
					name: row.name,
					used: formatBytes(row.mem),
					limit: formatBytes(row.limit)
				})
			: row.name;
</script>

<Panel tag={t('CONTENEURS')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if data.failing}<b class="bad">{t('{n} en défaut', { n: data.failing })}</b
				>&nbsp;·&nbsp;{/if}<b class="text-bright">{data.running}</b>
			{t('/ {total} en marche', { total: data.total })}
		</span>
	{/snippet}

	<div class="wrap font-mono" class:with-logs={canLogs}>
		<div class="toolbar">
			<div class="pills cw-chain" role="group" aria-label={t('Filtrer les conteneurs')}>
				<button
					type="button"
					class="pill cw-chain-item"
					aria-pressed={filter === 'all'}
					onclick={() => (filter = 'all')}>{t('TOUS')} <span>{counts.all}</span></button
				>
				{#if counts.failing > 0}
					<button
						type="button"
						class="pill warn cw-chain-item"
						aria-pressed={filter === 'failing'}
						onclick={() => (filter = filter === 'failing' ? 'all' : 'failing')}
						>{t('EN DÉFAUT')} <span>{counts.failing}</span></button
					>
				{/if}
				{#if counts.stopped > 0}
					<button
						type="button"
						class="pill cw-chain-item"
						aria-pressed={filter === 'stopped'}
						onclick={() => (filter = filter === 'stopped' ? 'all' : 'stopped')}
						>{t('ARRÊTÉS')} <span>{counts.stopped}</span></button
					>
				{/if}
				<button
					type="button"
					class="pill cw-chain-item"
					aria-pressed={filter === 'heavy'}
					onclick={() => (filter = filter === 'heavy' ? 'all' : 'heavy')}>{t('GOURMANDS')}</button
				>
			</div>
			<label class="search">
				<span class="sr-only">{t('Filtrer par nom')}</span>
				<input
					type="search"
					class="cw-input"
					placeholder={t('FILTRER…')}
					bind:value={search}
					onkeydown={(e) => {
						if (e.key === 'Escape' && search) {
							e.stopPropagation();
							search = '';
						}
					}}
				/>
			</label>
		</div>
		<div class="row head cw-label" aria-hidden="true">
			<span></span><span>{t('NOM')}</span><span class="num">CPU</span><span class="num">RAM</span
			><span class="num since">{t('DEPUIS')}</span>{#if canLogs}<span></span>{/if}
		</div>
		<ul class="list">
			<!-- Deux hôtes de Portainer peuvent avoir chacun leur « caddy » : le rang départage. -->
			{#each visibleRows as row, i (`${row.name}|${i}`)}
				<li class="row" data-state={row.state} data-search title={hint(row)}>
					<span class="dot" aria-hidden="true"></span>
					<span class="name cw-clip" use:autoScroll={row.name}><span>{row.name}</span></span>
					{#if row.state === 'failing'}
						<span class="reason cw-clip" use:autoScroll={row.reason}><span>{row.reason}</span></span
						>
					{:else if row.state === 'running'}
						<span class="num metric" class:hot={(row.cpu ?? 0) >= 80}>
							<span>{cpuText(row.cpu)}</span>
							{#if row.cpu !== null && row.cpu !== undefined}
								<span class="track" aria-hidden="true"
									><i class="fill cpu" style="width:{cpuPct(row.cpu)}%"></i></span
								>
							{/if}
						</span>
						<span class="num metric" class:hot={!!row.limit && memPct(row) >= 85}>
							<span>{memText(row.mem)}</span>
							{#if row.mem !== null && row.mem !== undefined}
								<span class="track" aria-hidden="true"
									><i class="fill mem" style="width:{memPct(row)}%"></i></span
								>
							{/if}
						</span>
						<span class="num since">{row.status}</span>
					{:else}
						<span class="num"></span>
						<span class="num"></span>
						<span class="num since">{row.status}</span>
					{/if}
					{#if canLogs}
						<button
							type="button"
							class="logs-btn cw-card-action font-mono"
							aria-label={t('Journal de {name}', { name: row.name })}
							onclick={() => (logsFor = row.name)}>LOGS</button
						>
					{/if}
					<span class="sr-only">
						{row.state === 'running'
							? t('en marche')
							: row.state === 'failing'
								? t('en défaut')
								: t('arrêté')}
					</span>
				</li>
			{:else}
				<li class="empty font-mono">{t('Aucun conteneur ne correspond.')}</li>
			{/each}
		</ul>
	</div>
</Panel>

{#if logsFor && canLogs}
	<ContainerLogs source={data.source} name={logsFor} onclose={() => (logsFor = '')} />
{/if}

<style>
	.wrap {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
		container-type: inline-size;
	}
	.toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.45rem;
		flex-wrap: wrap;
		padding-bottom: 0.4rem;
	}
	.pills {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		flex-wrap: wrap;
	}
	.pill {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		padding: 0.16rem 0.45rem;
		border: 1px solid var(--color-line);
		background: transparent;
		color: var(--color-label);
		font: inherit;
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		cursor: pointer;
	}
	.pill:hover {
		border-color: var(--color-bright);
		color: var(--color-bright);
	}
	.pill[aria-pressed='true'] {
		border-color: var(--acc);
		background: color-mix(in srgb, var(--acc) 14%, transparent);
		color: var(--acc);
	}
	.pill.warn {
		border-color: color-mix(in srgb, var(--color-warn) 55%, transparent);
		color: var(--color-warn);
	}
	.pill.warn[aria-pressed='true'] {
		border-color: var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 18%, transparent);
	}
	.search {
		flex: 0 1 8.5rem;
		min-width: 5.5rem;
		margin-left: auto;
	}
	.search input {
		width: 100%;
		padding: 0.14rem 0.4rem;
		font-size: 0.62rem;
		letter-spacing: 0.06em;
	}
	.empty {
		padding: 1rem 0.25rem;
		color: var(--color-label);
		font-size: 0.7rem;
		text-align: center;
	}
	.list {
		flex: 1;
		min-height: 0;
		margin: 0;
		padding: 0;
		list-style: none;
		overflow-y: auto;
	}
	/* Pastille, nom, puis les chiffres alignés à droite, chacun à sa largeur en chasse fixe. */
	/* `relative` : l'étiquette pour lecteur d'écran (`sr-only`, absolue) reste dans sa ligne. */
	.row {
		position: relative;
		display: grid;
		grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch 6ch;
		gap: 0.6rem;
		align-items: center;
		min-height: 1.55rem;
		padding-inline: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
		font-size: 0.72rem;
	}
	.with-logs .row {
		grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch 6ch auto;
	}
	.logs-btn {
		padding: 0 0.35rem;
		min-height: 1.25rem;
		color: var(--color-label);
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		line-height: 1;
	}
	.row:hover .logs-btn,
	.row[data-state='failing'] .logs-btn,
	.logs-btn:focus-visible {
		color: var(--color-bright);
	}
	/* La grille garde la taille des lignes (ses colonnes sont en `ch`) : seul le texte rapetisse. */
	.head {
		min-height: 1.2rem;
		border-bottom-color: var(--color-line);
	}
	.head > span {
		font-size: 0.58rem;
	}
	.dot {
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 50%;
		background: var(--color-green);
	}
	.name {
		color: var(--color-ink);
	}
	.num {
		color: var(--color-bright);
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.metric {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.16rem;
		line-height: 1.05;
	}
	.metric.hot {
		color: var(--color-warn);
	}
	.track {
		width: 100%;
		height: 2px;
		background: color-mix(in srgb, var(--color-line) 55%, transparent);
		overflow: hidden;
	}
	.fill {
		display: block;
		height: 100%;
	}
	.fill.cpu {
		background: var(--acc);
	}
	.fill.mem {
		background: var(--sec, var(--acc));
	}
	.metric.hot .fill {
		background: var(--color-warn);
	}
	.since {
		color: var(--color-label);
	}
	.reason {
		grid-column: 3 / span 3;
		color: var(--color-warn);
		text-align: right;
	}
	.row[data-state='failing'] .dot {
		background: var(--color-warn);
		box-shadow: 0 0 0.35rem var(--color-warn);
	}
	.row[data-state='stopped'] .dot {
		background: var(--color-label);
	}
	.row[data-state='stopped'] .name {
		color: var(--color-label);
	}
	.bad {
		color: var(--color-warn);
	}
	/* Étroite : la durée laisse sa place au nom. */
	@container (max-width: 20rem) {
		.row {
			grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch;
		}
		.with-logs .row {
			grid-template-columns: 0.45rem minmax(0, 1fr) 6ch 6ch auto;
		}
		.since {
			display: none;
		}
		.reason,
		.row[data-state='stopped'] .since {
			display: block;
			grid-column: 3 / span 2;
		}
	}
	@media (pointer: coarse) {
		.logs-btn {
			min-height: var(--hit);
			padding-inline: 0.6rem;
		}
	}
</style>
