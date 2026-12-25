<script>
	import { formatBytes } from '#lib/format.js';
	import { locale, t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * IA : budget jetons de l'assistant + modèles locaux Ollama / Open WebUI chargés en VRAM.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	let tab = $state(/** @type {'assistant' | 'local'} */ ('assistant'));

	const hasAssistant = $derived(typeof data?.budget === 'number');
	const hasLocal = $derived(Boolean(data?.local));
	const effectiveTab = $derived(
		hasLocal && !hasAssistant ? 'local' : hasAssistant && !hasLocal ? 'assistant' : tab
	);
	const vramPct = $derived(
		data?.local?.totalVramBytes
			? Math.min(100, Math.round((data.local.usedVramBytes / data.local.totalVramBytes) * 100))
			: 0
	);

	const LEVELS = /** @type {Record<string, string>} */ ({
		get facts() {
			return t('FAITS');
		},
		get logs() {
			return t('JOURNAUX');
		},
		get all() {
			return t('TOUT');
		}
	});
	const pct = $derived(data?.budget ? Math.min(100, (data.used / data.budget) * 100) : 0);
	const left = $derived(data ? Math.max(0, data.budget - data.used) : 0);
	/** @param {number} n */
	const count = (n) => n.toLocaleString(locale());
	/** @param {number} n */
	const short = (n) => (n ?? 0).toLocaleString(locale(), { notation: 'compact' });
	const PERIODS = /** @type {const} */ ([
		['week', t('SEMAINE')],
		['month', t('MOIS')],
		['year', t('ANNÉE')]
	]);
</script>

<Panel
	tag={effectiveTab === 'local' ? t('IA // LOCAL') : t('IA')}
	source={data?.source}
	{status}
	hasData={!!data}
>
	{#snippet aside()}
		{#if effectiveTab === 'local' && data?.local}
			<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
				<b class="text-bright">{data.local.runningCount}</b>
				{t('chargé(s)')}
				{#if data.local.installedCount}· {data.local.installedCount} {t('disp.')}{/if}
			</span>
		{:else if hasAssistant}
			<span class="font-mono text-[.7rem] whitespace-nowrap text-label"
				>{t('NIVEAU')} <b class="text-bright">{LEVELS[data.level] ?? data.level}</b></span
			>
		{/if}
	{/snippet}

	{#if hasAssistant && hasLocal}
		<div class="tabs font-mono">
			<button
				type="button"
				class:active={effectiveTab === 'assistant'}
				onclick={() => (tab = 'assistant')}
			>
				{t('ASSISTANT')}
			</button>
			<button type="button" class:active={effectiveTab === 'local'} onclick={() => (tab = 'local')}>
				LOCAL ({data.local.runningCount})
			</button>
		</div>
	{/if}

	{#if effectiveTab === 'local' && data?.local}
		<div class="local font-mono">
			<div class="vram-head">
				<span class="text-label">{t('VRAM UTILISÉE')}</span>
				<b class="text-bright">
					{formatBytes(data.local.usedVramBytes, { short: true })}
					{#if data.local.totalVramBytes}
						/ {formatBytes(data.local.totalVramBytes, { short: true })} ({vramPct}%)
					{/if}
				</b>
			</div>
			{#if data.local.totalVramBytes}
				<span class="cw-seg"><span style="width:{vramPct}%"></span></span>
			{/if}
			{#if !data.local.running?.length}
				<p class="text-label">{t('Aucun modèle chargé en VRAM actuellement.')}</p>
			{:else}
				<ul class="models">
					{#each data.local.running as m (`${m.source}:${m.name}`)}
						<li class="m-row" data-search>
							<span class="m-name">{m.name}</span>
							<span class="m-meta">
								{#if m.params}<span>{m.params}</span>{/if}
								{#if m.quant}<span>{m.quant}</span>{/if}
								{#if m.contextLength}<span>ctx {Math.round(m.contextLength / 1024)}k</span>{/if}
							</span>
							<span class="m-vram">{formatBytes(m.vramBytes, { short: true })}</span>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{:else}
		<div class="ai font-mono" class:warn={pct >= 80} class:full={pct >= 100}>
			<p class="spent">
				<b class="text-bright">{count(data.used)}</b>
				<span class="text-label"
					>{t('/ {budget} jetons aujourd’hui', { budget: count(data.budget) })}</span
				>
			</p>
			<span
				class="cw-seg"
				role="img"
				aria-label={t('{n} % du plafond du jour', { n: Math.round(pct) })}
			>
				<span style="width:{pct}%"></span>
			</span>
			<p class="text-label">
				{#if !data.ready}
					<span class="note">{data.message}</span>
				{:else if pct >= 100}
					<span class="note">{t('Plafond atteint : l’assistant reprend demain.')}</span>
				{:else}
					{t('reste')} <b class="text-bright">{count(left)}</b> · {Math.round(pct)} %
				{/if}
			</p>
			<dl class="periods">
				{#each PERIODS as [key, label] (key)}
					<div>
						<dt class="text-label">{label}</dt>
						<dd class="text-bright">{short(data[key])}</dd>
					</div>
				{/each}
			</dl>
			<p class="model text-label">
				{data.format === 'anthropic' ? 'ANTHROPIC' : 'OPENAI'} ·
				<span class="text-bright">{data.model}</span>
			</p>
		</div>
	{/if}
</Panel>

<style>
	/* Étirée, la carte grossit son chiffre ; courte, le modèle passe à la ligne sans rien couper. */
	.ai {
		--c: var(--sec);
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: clamp(0.2rem, 2cqh, 0.6rem);
		height: 100%;
		font-size: clamp(0.72rem, 6cqh, 0.95rem);
	}
	.ai.warn {
		--c: var(--color-warn);
	}
	.ai.full {
		--c: var(--color-red);
	}
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.spent b {
		font-family: var(--font-display);
		font-size: clamp(1.6rem, 15cqh, 3.2rem);
		font-weight: 700;
		line-height: 1;
		color: var(--c);
	}
	.note {
		color: var(--c);
	}
	.periods {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.5rem;
		margin: 0;
	}
	.periods dt {
		font-size: 0.7em;
		letter-spacing: 0.08em;
	}
	.periods dd {
		margin: 0;
	}
	.model {
		font-size: 0.8em;
	}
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
	.local {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		font-size: 0.72rem;
		min-height: 0;
		overflow-y: auto;
	}
	.vram-head {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.models {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.m-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		gap: 0.45rem;
		align-items: center;
		padding: 0.28rem 0.2rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 50%, transparent);
	}
	.m-name {
		color: var(--color-ink);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.m-meta {
		display: inline-flex;
		gap: 0.3rem;
		font-size: 0.6rem;
		color: var(--color-label);
	}
	.m-vram {
		color: var(--sec);
		font-variant-numeric: tabular-nums;
	}
</style>
