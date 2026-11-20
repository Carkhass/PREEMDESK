<script>
	import { sparkPoints } from '#lib/format.js';
	import { elapsedLabel } from '#lib/freshness.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';
	import { LOSS_PERCENT, SLOW_MS } from './meta.js';

	/**
	 * Débit et latence. La latence, Preemdesk la mesure lui-même deux fois par minute (une connexion TCP
	 * chronométrée vers chaque cible) : le chiffre du moment, la gigue, les pertes, et la courbe des 24 h (moins
	 * tant que l'historique est plus jeune). Le débit, seulement avec `speedtest:` dans le YAML : le dernier test,
	 * la tendance sur 30 jours, et TESTER pour en lancer un.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', tabs?: import('svelte').Snippet, options?: { hide?: string[] }, onhide?: (hide: string[]) => Promise<string> }}
	 */
	let { data, status, tabs, options = {}, onhide } = $props();
	const hidden = $derived(hiddenOf('speed', options.hide));

	const WIDTH = 300;

	const targets = $derived(/** @type {any[]} */ (data?.targets ?? []));

	/** @param {number | null | undefined} ms */
	const msLabel = (ms) =>
		ms === null || ms === undefined ? '—' : ms < 10 ? ms.toFixed(1) : String(Math.round(ms));

	/** L'état d'une cible : pas encore mesurée, injoignable, lente ou avec des pertes, ou normale. @param {any} now */
	const levelOf = (now) =>
		!now
			? 'wait'
			: now.ms === null
				? 'down'
				: now.ms > SLOW_MS || now.loss >= LOSS_PERCENT
					? 'warn'
					: 'ok';

	const test = $derived(data?.speedtest ?? null);
	const trend = $derived(test ? sparkPoints(test.down ?? [], WIDTH) : { line: '', area: '' });

	/** En Mb/s, ou en Gb/s au-delà de 1000. @param {number | null | undefined} mbps */
	const rate = (mbps) =>
		mbps === null || mbps === undefined
			? { value: '—', unit: 'Mb/s' }
			: mbps >= 1000
				? { value: (mbps / 1000).toFixed(2), unit: 'Gb/s' }
				: { value: String(Math.round(mbps)), unit: 'Mb/s' };

	/** Le bouton TESTER : le serveur répond tout de suite, le résultat arrive avec un prochain relevé. */
	let asked = $state('');
	async function testNow() {
		asked = 'lancé…';
		const response = await fetch('/api/speedtest', { method: 'POST' }).catch(() => null);
		asked = response?.ok
			? 'test en cours, résultat dans une minute'
			: response?.status === 403
				? 'pas d’ici : lecture seule ou extérieur'
				: 'impossible de lancer le test';
	}
	// Le résultat arrivé, le message s'efface.
	$effect(() => {
		void test?.last?.at;
		if (!test?.running) asked = '';
	});

	/** Les tranches où des connexions se sont perdues : un trait rouge au pied de la courbe. @param {any} target */
	const lossMarks = (target) =>
		/** @type {(number | null)[]} */ (target.loss ?? []).flatMap((loss, i, all) =>
			loss ? [{ x: (i / Math.max(1, all.length - 1)) * 100, strong: loss >= 50 }] : []
		);
</script>

{#snippet gear()}
	<CardGear title="Débit" fields={CARD_FIELDS['speed']} {hidden} {onhide} />
{/snippet}

<Panel
	tagAction={onhide ? gear : undefined}
	tag="DÉBIT"
	source="LATENCE"
	{status}
	hasData={!!data}
	{tabs}
>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">{data?.hours ?? 24} h</span>
	{/snippet}

	{#if test && !hidden.has('test')}
		{@const down = rate(test.last?.down)}
		{@const up = rate(test.last?.up)}
		<section class="speed font-mono" data-search>
			<div class="rates">
				<span class="rate"
					><span class="arrow" aria-label="descente">↓</span><b>{down.value}</b><small
						>{down.unit}</small
					></span
				>
				<span class="rate up"
					><span class="arrow" aria-label="montée">↑</span><b>{up.value}</b><small>{up.unit}</small
					></span
				>
				{#if trend.line}
					<svg
						class="trend"
						viewBox="0 0 {WIDTH} 100"
						preserveAspectRatio="none"
						aria-hidden="true"
					>
						<polyline points={trend.line} />
					</svg>
				{/if}
			</div>
			<p class="about m-0 text-label">
				{#if test.running}
					<span>test en cours…</span>
				{:else if test.last}
					{#if test.origin}<span>{test.origin}</span><span aria-hidden="true">·</span>{/if}
					<span>{test.last.server}</span><span aria-hidden="true">·</span><span
						>il y a {elapsedLabel(Date.now() - test.last.at)}</span
					>
				{:else if test.every}
					<span>premier test dans quelques minutes</span>
				{:else}
					<span>{test.origin ?? 'outil de test'} : aucun test réussi</span>
				{/if}
				{#if test.error && !test.running}<span class="bad">· {test.error}</span>{/if}
				{#if asked}<span>· {asked}</span>{/if}
				<!-- Seulement pour le test de Preemdesk : celui d'un outil se lance dans l'outil. -->
				{#if test.every}
					<button
						type="button"
						class="cw-card-action test"
						disabled={test.running || !!asked}
						onclick={testNow}
						title="Lancer un test de débit maintenant (consomme du débit)">TESTER</button
					>
				{/if}
			</p>
		</section>
	{/if}

	{#if targets.length}
		<ul class="targets m-0 list-none p-0">
			{#each targets as target (target.name)}
				{@const level = levelOf(target.now)}
				{@const curve = sparkPoints(target.ms ?? [], WIDTH)}
				<li class="target {level}" data-search>
					<div class="head font-mono">
						<b class="name">{target.name}</b>
						<span class="host text-label">{target.host}</span>
						<span class="value">
							<span class="ms">{msLabel(target.now?.ms)}</span><span class="unit">ms</span>
						</span>
					</div>
					{#if !hidden.has('meta')}
						<div class="meta font-mono text-label">
							{#if target.now && target.now.ms !== null}
								<span>gigue {msLabel(target.now.jitter)} ms</span>
								<span aria-hidden="true">·</span>
								<span class:bad={target.now.loss > 0}>pertes {target.now.loss} %</span>
							{:else if target.now}
								<span class="bad">injoignable</span>
							{:else}
								<span>première mesure dans 30 s</span>
							{/if}
						</div>
					{/if}
					{#if !hidden.has('curves')}
						<div class="plot" aria-hidden="true">
							{#if curve.line}
								<svg viewBox="0 0 {WIDTH} 100" preserveAspectRatio="none">
									<polygon points={curve.area} />
									<polyline points={curve.line} />
								</svg>
							{/if}
							{#each lossMarks(target) as mark (mark.x)}
								<span class="loss" class:strong={mark.strong} style="left:{mark.x}%"></span>
							{/each}
						</div>
					{/if}
				</li>
			{/each}
		</ul>
		{#if !hidden.has('curves')}
			<div class="axis font-mono text-micro text-label">
				<span>−{data?.hours ?? 24} h</span><span>maintenant</span>
			</div>
		{/if}
	{:else}
		<p class="cw-label m-0">Aucune cible de latence.</p>
	{/if}
</Panel>

<style>
	.targets {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 0.6rem;
		min-height: 0;
		/* Le trait de la courbe dépasse d'un demi-pixel sur les bords : pas de défilement de côté pour lui. */
		overflow: hidden auto;
	}
	/* Chaque cible reçoit une part égale de la hauteur : étirée, sa courbe grandit ; serrée, elle perd sa
	   courbe, puis sa ligne gigue et pertes, et garde son nom et sa latence. */
	.target {
		--c: var(--acc);
		display: flex;
		flex: 1 1 0;
		flex-direction: column;
		gap: 0.15rem;
		min-height: 1.6rem;
		padding-left: 0.5rem;
		border-left: 2px solid var(--c);
		container: target / size;
	}
	@container target (max-height: 4.6rem) {
		.target .plot {
			display: none;
		}
	}
	@container target (max-height: 2.6rem) {
		.target .meta {
			display: none;
		}
	}
	/* Basse, les cibles n'ont plus de courbe : l'axe de leurs courbes s'en va avec elles (approché : deux
	   cibles perdent leur courbe sous cette hauteur). */
	@container card (max-height: 20.5rem) {
		div.axis {
			display: none;
		}
	}
	/* Empilée (écran étroit), la carte suit son contenu : chaque cible garde sa courbe. */
	@media (max-width: 1180px) {
		.target {
			flex: none;
			min-height: 4.2rem;
			container-type: normal;
		}
	}
	.target.wait {
		--c: var(--color-label);
	}
	.target.warn {
		--c: var(--color-warn);
	}
	.target.down {
		--c: var(--color-red);
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.6rem;
	}
	.name {
		color: var(--color-bright);
		font-size: 0.78rem;
		letter-spacing: 0.08em;
	}
	.host {
		min-width: 0;
		font-size: 0.65rem;
	}
	.value {
		margin-left: auto;
		color: var(--c);
	}
	.ms {
		font-size: 1.35rem;
		font-weight: 600;
		line-height: 1;
	}
	.unit {
		margin-left: 0.2rem;
		font-size: 0.7rem;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.4rem;
		font-size: 0.66rem;
	}
	.bad {
		color: var(--color-red);
	}
	.plot {
		position: relative;
		flex: 1;
		min-height: 1.6rem;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	polygon {
		fill: var(--c);
		fill-opacity: 0.1;
	}
	polyline {
		fill: none;
		stroke: var(--c);
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}
	.loss {
		position: absolute;
		bottom: 0;
		width: 2px;
		height: 30%;
		background: var(--color-warn);
		translate: -50% 0;
	}
	.loss.strong {
		background: var(--color-red);
		height: 60%;
	}
	/* Le débit du dernier test, en grand, et sa tendance sur 30 jours en filigrane à droite. */
	.speed {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding-bottom: 0.5rem;
		margin-bottom: 0.5rem;
		border-bottom: 1px solid var(--color-line);
	}
	.rates {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 1.2rem;
	}
	.rate {
		position: relative;
		z-index: 1;
		color: var(--acc);
	}
	.rate.up {
		color: var(--sec);
	}
	.arrow {
		margin-right: 0.25rem;
		font-size: 0.9rem;
	}
	.rate b {
		font-size: 1.6rem;
		font-weight: 600;
		line-height: 1;
	}
	.rate small {
		margin-left: 0.2rem;
		font-size: 0.7rem;
	}
	.trend {
		position: absolute;
		inset: 0 0 0 auto;
		width: 40%;
		height: 100%;
		opacity: 0.5;
	}
	.trend polyline {
		stroke: var(--acc);
	}
	.about {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 0.4rem;
		font-size: 0.66rem;
	}
	.test {
		margin-left: auto;
	}
	.axis {
		display: flex;
		justify-content: space-between;
		padding-left: calc(0.5rem + 2px);
	}
</style>
