<script>
	import { combineBars, formatRate, overallAvailability } from '#lib/history/uptime.js';
	import { t } from '#lib/i18n/t.js';
	import BlackBox from './BlackBox.svelte';
	import ReportView from './ReportView.svelte';
	import UptimeBars from './UptimeBars.svelte';
	import {
		EVENT_WORDS,
		STATE_WORDS,
		barSpan,
		barState,
		eventTime,
		lasted,
		spanWords,
		stepWords,
		timeTicks
	} from './history-format.js';

	/**
	 * L'historique en grand : la disponibilité de chaque tuile et invité, la pire d'abord, et le journal
	 * des alertes, sur 24 h, 7 jours, 30 jours ou un an ; BILANS, ceux de chaque période. Une fenêtre posée
	 * sur la page, comme le navigateur intégré ; Échap ou FERMER la referme.
	 * @type {{ onclose: () => void }}
	 */
	let { onclose } = $props();

	const RANGES = /** @type {const} */ ([
		['24h', t('24 H')],
		['7d', t('7 J')],
		['30d', t('30 J')],
		['1y', t('1 AN')]
	]);
	let range = $state(/** @type {string} */ ('24h'));
	/** @type {any} */
	let history = $state(null);
	let problem = $state('');
	let boxOpen = $state('');
	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();

	$effect(() => {
		dialog?.showModal();
	});
	$effect(() => {
		const wanted = range;
		if (wanted === 'report') return;
		const controller = new AbortController();
		problem = '';
		fetch(`/api/history?range=${wanted}`, { signal: controller.signal })
			.then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
			.then((value) => (history = value))
			.catch((error) => {
				if (!controller.signal.aborted) problem = t('historique illisible ({error})', { error });
			});
		return () => controller.abort();
	});

	const items = $derived(
		[.../** @type {any[]} */ (history?.items ?? [])].sort(
			(a, b) => (a.availability ?? 101) - (b.availability ?? 101) || a.name.localeCompare(b.name)
		)
	);
	const overall = $derived(overallAvailability(items));
	const label = $derived(RANGES.find(([id]) => id === range)?.[1] ?? '');
	const all = $derived(combineBars(items));
	const hours = $derived(history?.hours ?? 24);
	const now = $derived(history?.now ?? Date.now());
	const ticks = $derived(timeTicks(hours, now));
	/** Ce que couvre une barre : la durée partagée en autant de barres. */
	const step = $derived(all.length ? stepWords((hours * 3_600_000) / all.length) : '');

	/** @type {HTMLElement | undefined} */
	let grid = $state();
	/**
	 * La barre sous le pointeur : sa tranche, sur toutes les lignes (un trait vertical), et la ligne
	 * survolée pour l'infobulle.
	 * @type {{ index: number, line: number, x: number, y: number, below: boolean, item: any } | null}
	 */
	let hover = $state(null);

	/** @param {PointerEvent} event */
	function point(event) {
		const strip = grid?.querySelector('.bars');
		if (!grid || !strip || !all.length) return;
		const box = strip.getBoundingClientRect();
		const ratio = (event.clientX - box.left) / box.width;
		if (ratio < 0 || ratio >= 1) return (hover = null);
		const index = Math.floor(ratio * all.length);
		const row = /** @type {HTMLElement | null} */ (
			/** @type {Element} */ (event.target).closest?.('[data-item]')
		);
		hover = {
			index,
			// Le milieu de la barre, dans le repère de la grille.
			line: box.left - grid.getBoundingClientRect().left + ((index + 0.5) * box.width) / all.length,
			x: Math.min(Math.max(event.clientX, 140), innerWidth - 140),
			y: event.clientY,
			// Dans la moitié haute de l'écran, l'infobulle passe sous le pointeur : au-dessus, elle serait coupée.
			below: event.clientY < innerHeight / 2,
			item: row ? (items.find((item) => item.id === row.dataset.item) ?? null) : null
		};
	}

	/** Ce que montre l'infobulle : une ligne et son état, ou tout ce qui allait mal dans la tranche. */
	const tip = $derived.by(() => {
		if (!hover) return null;
		const { index, item } = hover;
		const span = spanWords(barSpan(index, all.length, hours, now), hours);
		if (item) return { span, title: item.name, state: barState(item.bars[index]), names: [] };
		const names = items
			.filter((one) => ['down', 'warn'].includes(barState(one.bars[index])))
			.map((one) => `${one.name} (${STATE_WORDS[barState(one.bars[index])]})`);
		return { span, title: t('Tout'), state: barState(all[index]), names };
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	class="history"
	aria-label={t('Historique des alertes et de la disponibilité')}
	{onclose}
	onclick={(event) => {
		// Un clic sur le voile, hors de la fenêtre, la referme.
		if (event.target === dialog) dialog?.close();
	}}
>
	<div class="bar">
		<span class="cw-tag"
			>{range === 'report' ? t('HISTORIQUE // BILANS') : t('HISTORIQUE // DISPONIBILITÉ')}</span
		>
		<div class="ranges" role="group" aria-label={t('Durée')}>
			{#each RANGES as [id, text] (id)}
				<button
					type="button"
					class="cw-card-action"
					aria-pressed={range === id}
					onclick={() => (range = id)}>{text}</button
				>
			{/each}
			<button
				type="button"
				class="cw-card-action"
				title={t(
					'Les bilans de chaque période : dispo, pannes, réseau et courant, sauvegardes et stockage'
				)}
				aria-pressed={range === 'report'}
				onclick={() => (range = 'report')}>{t('BILANS')}</button
			>
		</div>
		<!-- svelte-ignore a11y_autofocus -->
		<button type="button" class="cw-card-action close" autofocus onclick={() => dialog?.close()}
			>{t('FERMER')}</button
		>
	</div>

	{#if range === 'report'}
		<ReportView />
	{:else if problem}
		<p class="m-0 p-4 font-mono text-data cw-alert-text">{problem}</p>
	{:else if !history}
		<p class="m-0 p-4 font-mono text-data text-label">{t('Lecture de l’historique…')}</p>
	{:else}
		<div class="body">
			<section class="uptime" aria-label={t('Disponibilité')}>
				<div class="overall">
					<span class="rate font-mono">{formatRate(overall)}</span>
					<span class="font-mono text-micro text-label"
						>{t('DISPONIBILITÉ MOYENNE · {label}', { label })}{history.maintenance.length
							? t(' · MAINTENANCE EN COURS : {list}', { list: history.maintenance.join(', ') })
							: ''}</span
					>
				</div>
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class="grid"
					bind:this={grid}
					onpointermove={point}
					onpointerdown={point}
					onpointerleave={() => (hover = null)}
				>
					<div class="head">
						<div class="item total" data-item="">
							<span class="name font-mono text-micro text-label">{t('TOUT')}</span>
							<UptimeBars
								bars={all}
								label={t('Tout ce qui est surveillé, sur {label}', { label })}
							/>
							<span class="font-mono text-data text-bright">{formatRate(overall)}</span>
						</div>
						<div class="item axis font-mono text-micro text-label" aria-hidden="true">
							<span class="step">{t('1 barre : {step}', { step })}</span>
							<div class="ticks">
								{#each ticks as tick (tick.at)}
									<span style="left:{tick.left * 100}%">{tick.label}</span>
								{/each}
							</div>
							<span>{t('maintenant')}</span>
						</div>
					</div>
					<ul class="items m-0 list-none p-0">
						{#each items as item (item.id)}
							<li class="item" data-item={item.id}>
								<span class="name">
									<span class="min-w-0 [overflow-wrap:anywhere]">{item.name}</span>
									<span class="font-mono text-micro text-label"
										>{item.kind === 'guest' ? t('INVITÉ') : t('SERVICE')}</span
									>
								</span>
								<UptimeBars
									bars={item.bars}
									label={t('{name}, sur {label}', { name: item.name, label })}
								/>
								<span
									class="font-mono text-data"
									class:cw-alert-text={item.availability !== null && item.availability < 99}
									>{formatRate(item.availability)}</span
								>
							</li>
						{:else}
							<li class="font-mono text-data text-label">
								{t('Rien de surveillé pour l’instant.')}
							</li>
						{/each}
					</ul>
					{#if hover}<span class="cursor" style="left:{hover.line}px" aria-hidden="true"
						></span>{/if}
				</div>
				{#if hover && tip}
					<div
						class="tip font-mono"
						class:below={hover.below}
						style="left:{hover.x}px;top:{hover.y}px"
						aria-hidden="true"
					>
						<span class="text-bright">{tip.span}</span>
						<span>{tip.title} · <b class="state {tip.state}">{STATE_WORDS[tip.state]}</b></span>
						{#each tip.names.slice(0, 8) as name (name)}<span class="text-label">{name}</span
							>{/each}
						{#if tip.names.length > 8}<span class="text-label">+{tip.names.length - 8}</span>{/if}
					</div>
				{/if}
				<p class="legend m-0 font-mono text-micro text-label">
					<span class="key up"></span>{t('en marche')} <span class="key warn"></span>{t('dégradé')}
					<span class="key down"></span>{t('en panne')}
					<span class="key maint"></span>{t('maintenance')}
					<span class="key none"></span>{t(
						'non relevé · la maintenance ne compte pas · une barre : {step}, à son pire état',
						{ step }
					)}
				</p>
			</section>

			<section class="log" aria-label={t('Journal des alertes')}>
				<h3 class="m-0 font-mono text-micro text-label">
					{t(
						{ one: 'JOURNAL · {n} ÉVÉNEMENT', other: 'JOURNAL · {n} ÉVÉNEMENTS' },
						{ n: history.events.length }
					)}
				</h3>
				<ol class="m-0 list-none p-0">
					{#each history.events as event, i (i)}
						<li class="event">
							<span class="font-mono text-micro text-label">{eventTime(event.t)}</span>
							<span
								class="font-mono text-micro"
								class:cw-alert-text={event.kind !== 'resolved' && event.severity === 'critical'}
								class:cw-warn-text={event.kind !== 'resolved' && event.severity !== 'critical'}
								class:text-green={event.kind === 'resolved'}>{EVENT_WORDS[event.kind]}</span
							>
							<span class="min-w-0">
								<span class="block">{event.title}</span>
								{#if event.durationMs || event.meta}
									<span class="block font-mono text-micro text-label"
										>{event.durationMs
											? t('après {duration}', { duration: lasted(event.durationMs) })
											: event.meta}</span
									>
								{/if}
								{#if event.box}
									<button
										type="button"
										class="box-open"
										title={t('Ce que Preemdesk a figé à ce moment')}
										onclick={() => (boxOpen = event.box)}>{t('BOÎTE NOIRE')}</button
									>
								{/if}
							</span>
						</li>
					{:else}
						<li class="font-mono text-data text-label">
							{t('Aucune alerte sur {label}.', { label })}
						</li>
					{/each}
				</ol>
			</section>
		</div>
	{/if}
</dialog>
{#if boxOpen}<BlackBox id={boxOpen} onclose={() => (boxOpen = '')} />{/if}

<style>
	.history {
		position: fixed;
		inset: 5vh 5vw;
		width: auto;
		max-width: 90rem;
		height: auto;
		max-height: none;
		margin: auto;
		padding: 0;
		overflow: hidden;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
	}
	.history[open] {
		display: flex;
		flex-direction: column;
	}
	.history::backdrop {
		background: rgb(0 0 0 / 0.72);
	}
	/* BOÎTE NOIRE : cadre orange et bande de chantier, pour qu'on la trouve au milieu des lignes. */
	.box-open {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		margin-top: 0.3rem;
		min-height: var(--tag-h);
		padding-right: 0.8rem;
		border: 1px solid var(--color-warn);
		color: var(--color-warn);
		font-family: var(--font-mono);
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		white-space: nowrap;
	}
	.box-open::before {
		content: '';
		align-self: stretch;
		width: 1.1rem;
		background: repeating-linear-gradient(-45deg, var(--color-warn) 0 0.3rem, #000 0.3rem 0.6rem);
	}
	.box-open:hover {
		background: color-mix(in srgb, var(--color-warn) 16%, transparent);
		color: #fff;
	}
	@media (pointer: coarse) {
		.box-open {
			min-height: 44px;
		}
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
		padding: 0.6rem 0.8rem;
		border-bottom: 1px solid color-mix(in srgb, var(--acc) 30%, transparent);
	}
	.ranges {
		display: flex;
		gap: 0.3rem;
		margin-left: auto;
	}
	.ranges [aria-pressed='true'] {
		background: var(--acc);
		color: #000;
	}
	.body {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(16rem, 1fr);
		gap: 1.2rem;
		padding: 1rem;
	}
	section {
		min-height: 0;
		overflow-y: auto;
	}
	/* Les taux ne touchent pas le journal : un peu d'air, puis un filet. */
	.uptime {
		padding-right: 1rem;
	}
	.log {
		padding-left: 1.2rem;
		border-left: 1px solid color-mix(in srgb, var(--color-label) 20%, transparent);
	}
	.overall {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.8rem;
	}
	.rate {
		color: var(--color-bright);
		font-size: 2rem;
	}
	/* Les barres de toutes les lignes partagent une colonne : l'échelle et le trait du survol valent
	   pour toutes. */
	.grid {
		position: relative;
		margin-top: 0.6rem;
	}
	/* TOUT et l'échelle restent en haut quand la liste défile. */
	.head {
		position: sticky;
		top: 0;
		z-index: 1;
		padding-bottom: 0.4rem;
		margin-bottom: 0.3rem;
		background: #08080c;
		border-bottom: 1px solid color-mix(in srgb, var(--color-label) 20%, transparent);
	}
	.total > :global(.bars) {
		height: 1.6rem;
	}
	.axis {
		min-height: 1.4rem;
	}
	.axis > :last-child {
		text-align: right;
	}
	.ticks {
		position: relative;
		height: 1.4rem;
		border-top: 1px solid color-mix(in srgb, var(--color-label) 40%, transparent);
		container-type: inline-size;
	}
	/* Étroite, l'échelle garde un repère sur deux, puis un sur quatre : les heures ne se chevauchent pas. */
	@container (max-width: 30rem) {
		.ticks span:nth-child(even) {
			visibility: hidden;
		}
	}
	@container (max-width: 15rem) {
		.ticks span:not(:nth-child(4n + 1)) {
			visibility: hidden;
		}
	}
	/* Un repère : un petit trait, et son heure centrée dessous. */
	.ticks span {
		position: absolute;
		top: 0;
		padding-top: 0.3rem;
		transform: translateX(-50%);
		white-space: nowrap;
	}
	.ticks span::before {
		content: '';
		position: absolute;
		top: -1px;
		left: 50%;
		height: 0.25rem;
		border-left: 1px solid color-mix(in srgb, var(--color-label) 60%, transparent);
	}
	.step {
		color: var(--color-label);
	}
	.cursor {
		position: absolute;
		top: 0;
		bottom: 0;
		z-index: 2;
		width: 1px;
		background: var(--color-bright);
		opacity: 0.6;
		pointer-events: none;
	}
	.tip {
		position: fixed;
		z-index: 3;
		display: grid;
		gap: 0.15rem;
		max-width: 18rem;
		padding: 0.4rem 0.6rem;
		transform: translate(-50%, calc(-100% - 0.8rem));
		border: 1px solid color-mix(in srgb, var(--acc) 60%, transparent);
		background: #000;
		color: var(--color-ink);
		font-size: 0.72rem;
		pointer-events: none;
	}
	.tip.below {
		transform: translate(-50%, 1.2rem);
	}
	.state.up {
		color: var(--color-green);
	}
	.state.warn {
		color: var(--color-warn);
	}
	.state.down {
		color: var(--color-red);
	}
	.state.maint,
	.state.none {
		color: var(--color-label);
	}
	.item {
		display: grid;
		grid-template-columns: minmax(6rem, min(12rem, 30%)) minmax(0, 1fr) 5.5rem;
		align-items: center;
		gap: 0.8rem;
		min-height: 2rem;
	}
	.item > :global(.bars) {
		height: 1rem;
	}
	.item > :last-child {
		text-align: right;
	}
	.name {
		display: flex;
		flex-wrap: wrap;
		column-gap: 0.4rem;
		align-items: baseline;
		gap: 0.4rem;
		min-width: 0;
		color: var(--color-bright);
	}
	.legend {
		margin-top: 1rem;
		line-height: 2;
	}
	.key {
		display: inline-block;
		width: 0.6rem;
		height: 0.6rem;
		margin: 0 0.25rem 0 0.6rem;
		vertical-align: middle;
	}
	.key.up {
		background: var(--color-green);
	}
	.key.warn {
		background: var(--color-warn);
	}
	.key.down {
		background: var(--color-red);
	}
	.key.maint {
		background: repeating-linear-gradient(135deg, var(--color-label) 0 2px, transparent 2px 4px);
	}
	.key.none {
		background: color-mix(in srgb, var(--color-label) 25%, transparent);
	}
	.log {
		container-type: inline-size;
	}
	/* Journal étroit : l'heure et le mot sur une ligne, le titre dessous, en entier. */
	@container (max-width: 26rem) {
		.event {
			grid-template-columns: auto minmax(0, 1fr);
		}
		.event > :last-child {
			grid-column: 1 / -1;
		}
	}
	.log h3 {
		margin-bottom: 0.6rem;
		letter-spacing: 0.08em;
	}
	.event {
		display: grid;
		grid-template-columns: 5.5rem 5rem minmax(0, 1fr);
		gap: 0.5rem;
		padding: 0.35rem 0;
		border-bottom: 1px solid color-mix(in srgb, var(--color-label) 15%, transparent);
	}
	@media (max-width: 760px) {
		.history {
			inset: 0;
		}
		.body {
			grid-template-columns: minmax(0, 1fr);
			overflow-y: auto;
		}
		section {
			overflow: visible;
		}
		.item {
			grid-template-columns: minmax(0, 1fr) 4.5rem;
		}
		.item > :global(.bars),
		.axis .ticks {
			grid-column: 1 / -1;
			grid-row: 2;
		}
		.axis > span {
			display: none;
		}
	}
</style>
