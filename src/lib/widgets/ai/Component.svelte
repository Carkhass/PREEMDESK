<script>
	import { locale, t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Ce que l'assistant de Preemdesk a dépensé aujourd'hui : ses jetons face à son plafond (`assistant.budget`),
	 * son modèle et ce qu'il peut lire. Lu en mémoire par le serveur ; ni la clé, ni les conversations.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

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

<Panel tag={t('IA')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label"
			>{t('NIVEAU')} <b class="text-bright">{LEVELS[data.level] ?? data.level}</b></span
		>
	{/snippet}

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
</style>
