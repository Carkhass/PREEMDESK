<script>
	import { askAboutAlert, assistantPanel } from '#lib/assistant/panel.svelte.js';
	import { t } from '#lib/i18n/t.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import {
		MUTE_DURATIONS as DURATIONS,
		muteEnd as endOf,
		muteUntil as untilOf
	} from '#lib/providers/mute.js';
	import Panel from '#lib/ui/Panel.svelte';
	import { combineBars, formatRate, overallAvailability } from '#lib/history/uptime.js';
	import BlackBox from './BlackBox.svelte';
	import HistoryDialog from './HistoryDialog.svelte';
	import UptimeBars from './UptimeBars.svelte';
	import { watchBoxes } from './boxes.svelte.js';
	import { EVENT_WORDS, eventTime } from './history-format.js';

	/**
	 * Les alertes en cours. Celles en sourdine (`muted` : sa fin) restent listées, en gris et en dernier :
	 * elles ne montent plus en bandeau et ne partent plus en notification. SOURDINE ▾ les coupe toutes ;
	 * la cloche d'une ligne, elle seule. Une alerte en maintenance (`maintenance` : son nom) se tait de
	 * même, jusqu'à la fin de la maintenance, sans cloche. Sous la liste, la disponibilité des dernières
	 * 24 h et les derniers événements (`options.history: false` les retire) ; HISTORIQUE ouvre le détail.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   onmute?: (id: string, until: number | null) => Promise<string>,
	 *   onoff?: (id: string) => Promise<string | null>,
	 *   options?: { history?: boolean }
	 * }}
	 */
	let { data, status, onmute, onoff, options } = $props();

	const showHistory = $derived(options?.history !== false);
	/** Le résumé des dernières 24 h, relu chaque minute. @type {any} */
	let recent = $state(null);
	let historyOpen = $state(false);
	$effect(() => {
		if (!showHistory) return;
		const controller = new AbortController();
		const load = () =>
			fetch('/api/history?range=24h', { signal: controller.signal })
				.then((response) => (response.ok ? response.json() : null))
				.then((value) => {
					if (value) recent = value;
				})
				.catch(() => {});
		load();
		const timer = setInterval(load, 60_000);
		return () => {
			controller.abort();
			clearInterval(timer);
		};
	});
	const recentItems = $derived(/** @type {any[]} */ (recent?.items ?? []));
	const byRate = $derived(
		[...recentItems].sort(
			(a, b) => (a.availability ?? 101) - (b.availability ?? 101) || a.name.localeCompare(b.name)
		)
	);

	const uid = $props.id();
	const alerts = $derived(/** @type {any[]} */ (data?.alerts ?? []));
	const active = $derived(alerts.filter((alert) => !alert.muted));
	const hushed = $derived(alerts.filter((alert) => alert.muted));
	/** La capture de chaque alerte, et celle qu'on a ouverte. */
	const boxes = watchBoxes(() => alerts.length > 0);
	let boxOpen = $state('');
	const muteAll = $derived(/** @type {number} */ (data?.muteAll ?? 0));

	// Neutre à zéro, orange pour ce qui se dégrade, rouge dès que quelque chose est tombé.
	const tagColor = $derived.by(() => {
		if (!active.length) return undefined;
		return active.some((alert) => !alert.warn) ? 'var(--color-red)' : 'var(--color-warn)';
	});

	let problem = $state('');
	let offBusy = $state('');
	/** @param {any} alert */
	const canSwitchOff = (alert) =>
		!!onoff &&
		!alert.warn &&
		!alert.maintenance &&
		typeof alert.id === 'string' &&
		(alert.id.startsWith('service:') || alert.id.startsWith('incident:'));
	/** @param {string} id */
	async function markOff(id) {
		if (!onoff || offBusy) return;
		offBusy = id;
		problem = (await onoff(id)) ?? '';
		offBusy = '';
	}
	/**
	 * Le menu se ferme au choix ; un refus s'y affiche.
	 * @param {MouseEvent} event
	 * @param {string} id
	 * @param {number | null} until
	 */
	async function choose(event, id, until) {
		if (!onmute) return;
		const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]');
		problem = await onmute(id, until);
		if (!problem) /** @type {HTMLElement | null} */ (menu)?.hidePopover();
	}
</script>

{#snippet choices(/** @type {string} */ id, /** @type {number} */ muted)}
	{#each DURATIONS as [label, choice] (label)}
		<button
			type="button"
			class="cw-card-action text-left"
			onclick={(event) => choose(event, id, untilOf(choice))}>{t(label)}</button
		>
	{/each}
	{#if muted}
		<button
			type="button"
			class="cw-card-action text-left"
			onclick={(event) => choose(event, id, null)}
			>{id === '*' ? t('TOUT RÉACTIVER') : t('RÉACTIVER')}</button
		>
	{/if}
	{#if problem}<p class="problem m-0 font-mono text-micro">{problem}</p>{/if}
{/snippet}

{#snippet sourdine()}
	<CardMenu
		id="{uid}-all"
		label={muteAll ? t('SOURDINE · {until}', { until: endOf(muteAll) }) : t('SOURDINE')}
		title={muteAll
			? t('Toutes les alertes en sourdine jusqu’à {until}', { until: endOf(muteAll) })
			: t('Mettre toutes les alertes en sourdine (ni bandeau, ni notification)')}
		onopen={() => (problem = '')}
	>
		{@render choices('*', muteAll || hushed.length)}
	</CardMenu>
{/snippet}

{#snippet bell(/** @type {any} */ alert)}
	<CardMenu
		id="{uid}-{alert.id}"
		label=""
		title={alert.muted
			? t('{title} : en sourdine jusqu’à {until}', {
					title: alert.title,
					until: endOf(alert.muted)
				})
			: t('Mettre en sourdine : {title}', { title: alert.title })}
		onopen={() => (problem = '')}
	>
		{#snippet trigger()}
			<span class="bell" class:on={alert.muted}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />
					{#if alert.muted}<path d="M3 3l18 18" />{/if}
				</svg>
			</span>
		{/snippet}
		{@render choices(alert.id, alert.muted)}
	</CardMenu>
{/snippet}

<Panel
	tag={t('ALERTES // {n}', { n: data ? active.length : '—' })}
	{tagColor}
	{status}
	hasData={!!data}
	tagAction={onmute ? sourdine : undefined}
>
	{#if alerts.length}
		<ul class="m-0 flex list-none flex-col gap-1 p-0">
			{#each [...active, ...hushed] as alert (alert.id ?? alert.title)}
				<li class="row" class:muted={alert.muted} data-search>
					<svelte:element
						this={alert.href ? 'a' : 'div'}
						class="alert"
						href={alert.href}
						target={alert.href ? '_blank' : undefined}
						rel={alert.href ? 'noopener noreferrer' : undefined}
					>
						<span
							class="font-mono text-[.8rem] {alert.muted
								? 'text-label'
								: alert.warn
									? 'cw-warn-text'
									: 'cw-alert-text'}"
							aria-hidden="true">!</span
						>
						<span class="min-w-0">
							<span class="title block leading-tight">
								{#if alert.severity === 'critical' && !alert.muted}<span
										class="cw-alert-text font-mono text-micro">{t('CRITIQUE')}</span
									>{/if}
								{alert.title}
							</span>
							<span class="block font-mono text-micro [overflow-wrap:anywhere] text-label"
								>{alert.maintenance
									? alert.maintenanceEnd
										? t('maintenance « {name} » jusqu’à {until} · ', {
												name: alert.maintenance,
												until: endOf(alert.maintenanceEnd)
											})
										: t('maintenance « {name} » · ', { name: alert.maintenance })
									: alert.muted
										? t('en sourdine jusqu’à {until} · ', { until: endOf(alert.muted) })
										: ''}{alert.meta}</span
							>
						</span>
					</svelte:element>
					{#if boxes.latest[alert.id]}
						<button
							type="button"
							class="box"
							title={t('Boîte noire : ce que Preemdesk a figé à la naissance de l’alerte')}
							aria-label={t('Boîte noire : {title}', { title: alert.title })}
							onclick={() => (boxOpen = boxes.latest[alert.id])}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="M4 8h16v9H4zM8 8V5h8v3M4 12.5h4M16 12.5h4" />
								<circle cx="12" cy="12.5" r="2" />
							</svg>
							<span class="box-name font-mono text-micro">{t('BOÎTE NOIRE')}</span>
						</button>
					{/if}
					{#if assistantPanel.available}
						<!-- ENVOYER À L'IA : discret comme la cloche, une nouvelle conversation sur cette alerte. -->
						<button
							type="button"
							class="bell"
							title={t('Envoyer à l’IA')}
							aria-label={t('Envoyer à l’IA : {title}', { title: alert.title })}
							onclick={() => askAboutAlert(alert, boxes.latest[alert.id])}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="M4 5h16v11h-9l-5 4v-4H4z" />
							</svg>
						</button>
					{/if}
					{#if canSwitchOff(alert)}
						<button
							type="button"
							class="bell"
							disabled={offBusy === alert.id}
							title={t('Déclarer éteint')}
							aria-label={t('Déclarer éteint {name}', { name: alert.title })}
							onclick={() => markOff(alert.id)}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<path d="M12 3v9M6.5 7a8 8 0 1 0 11 0" />
							</svg>
						</button>
					{/if}
					{#if onmute && alert.id && !alert.maintenance}{@render bell(alert)}{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 font-mono text-data text-green">{t('Rien à signaler.')}</p>
	{/if}
	{#if showHistory && recent}
		<section class="recent" aria-label={t('Disponibilité des dernières 24 h')}>
			<div class="head font-mono text-micro text-label">
				<span>{t('DISPO 24 H')} · <b>{formatRate(overallAvailability(recentItems))}</b></span>
				<button
					type="button"
					class="cw-card-action"
					title={t('La disponibilité de chaque service et invité, et le journal des alertes')}
					onclick={() => (historyOpen = true)}>{t('HISTORIQUE')}</button
				>
			</div>
			<div class="strip">
				<UptimeBars
					bars={combineBars(recentItems)}
					label={t('Disponibilité de tout ce qui est surveillé, dernières 24 h')}
				/>
			</div>
			{#each recent.events.slice(0, 8) as event, i (i)}
				<p class="event m-0 font-mono text-micro text-label" class:more={i >= 3}>
					{eventTime(event.t)}
					<span class:text-green={event.kind === 'resolved'}>{EVENT_WORDS[event.kind]}</span>
					<span class="text-ink">{event.title}</span>
				</p>
			{/each}
			<!-- Carte haute (l'onglet de POULS) : la dispo de chaque service, le moins disponible en tête. -->
			<ul
				class="items m-0 list-none p-0"
				aria-label={t('Disponibilité de chaque service, dernières 24 h')}
			>
				{#each byRate as item (item.id)}
					<li class="item">
						<span class="min-w-0 [overflow-wrap:anywhere]">{item.name}</span>
						<UptimeBars bars={item.bars} label={t('{name}, dernières 24 h', { name: item.name })} />
						<span
							class="font-mono text-micro"
							class:cw-alert-text={item.availability !== null && item.availability < 99}
							>{formatRate(item.availability)}</span
						>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</Panel>

{#if historyOpen}<HistoryDialog onclose={() => (historyOpen = false)} />{/if}
{#if boxOpen}<BlackBox id={boxOpen} onclose={() => (boxOpen = '')} />{/if}

<style>
	.row {
		display: flex;
		align-items: flex-start;
		gap: 0.3rem;
	}
	.alert {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: flex-start;
		gap: 0.7rem;
		min-height: var(--hit);
		padding: 0.2rem 0;
		color: var(--color-ink);
	}
	.title {
		color: var(--color-bright);
	}
	.alert:hover span {
		color: #fff;
	}
	/* En sourdine : en gris, rien ne crie. */
	.muted .title {
		color: var(--color-label);
	}
	/* La cloche : discrète jusqu'au survol de la ligne, toujours là au doigt et au clavier. */
	.bell {
		display: grid;
		place-items: center;
		width: 2rem;
		min-height: var(--hit);
		color: var(--color-label);
		opacity: 0.45;
	}
	.row:hover .bell,
	.bell.on,
	.row:focus-within .bell {
		opacity: 1;
	}
	.bell:hover {
		color: var(--acc);
	}
	/* La boîte noire : son dessin, et son nom quand la carte est large. */
	.box {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		min-width: 2rem;
		min-height: var(--hit);
		color: var(--acc);
	}
	.box:hover {
		color: #fff;
	}
	.box-name {
		display: none;
	}
	@container card (min-width: 34rem) {
		.box-name {
			display: inline;
		}
	}
	.box svg,
	.bell svg {
		width: 1rem;
		height: 1rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
	}
	@media (pointer: coarse) {
		.bell {
			width: 44px;
			opacity: 1;
		}
	}
	.recent {
		margin-top: 0.6rem;
		padding-top: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--color-label) 20%, transparent);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.head b {
		color: var(--color-bright);
		font-weight: 400;
	}
	.strip {
		height: 0.9rem;
		margin: 0.35rem 0;
	}
	/* Rien de coupé : un événement trop long passe à la ligne. */
	.event {
		overflow-wrap: anywhere;
	}
	.event.more,
	.items {
		display: none;
	}
	/* Haute (l'onglet ALERTES de POULS), la carte comble sa place : plus d'événements, puis chaque service. */
	@container card (min-height: 28rem) {
		.recent {
			flex: 1;
			min-height: 0;
			display: flex;
			flex-direction: column;
		}
		.strip {
			height: 1.4rem;
			flex: none;
		}
		.event.more {
			display: block;
		}
		.items {
			flex: 1;
			min-height: 0;
			display: flex;
			flex-direction: column;
			gap: 0.35rem;
			margin-top: 0.7rem;
			padding-top: 0.6rem;
			overflow-y: auto;
			border-top: 1px solid color-mix(in srgb, var(--color-label) 20%, transparent);
			scrollbar-width: thin;
		}
		.item {
			display: grid;
			grid-template-columns: minmax(6rem, 13rem) minmax(0, 1fr) 4.2rem;
			align-items: center;
			gap: 0.8rem;
			font-size: 0.8rem;
		}
		.item > :last-child {
			text-align: right;
		}
	}
	.problem {
		max-width: 14rem;
		padding: 0.3rem 0.5rem;
		color: var(--color-red);
	}
</style>
