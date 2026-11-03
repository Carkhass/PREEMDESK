<script>
	import { onMount, tick } from 'svelte';
	import { version } from '../../package.json';
	import { invalidateAll } from '$app/navigation';
	import { elapsedLabel, isFrozen } from '#lib/freshness.js';
	import { applySearch } from '#lib/fx/search.js';
	import { createMockLive } from '#lib/live.svelte.js';
	import { cardVars } from '#lib/theme/appearance.js';
	import { themeVars } from '#lib/theme/themes.js';
	import Background from '#lib/theme/Background.svelte';
	import AlertTab from '#lib/ui/AlertTab.svelte';
	import AppearancePanel from '#lib/ui/AppearancePanel.svelte';
	import CenterTabs from '#lib/ui/CenterTabs.svelte';
	import Header from '#lib/ui/Header.svelte';
	import ServicesControls from '#lib/ui/ServicesControls.svelte';
	import { WIDGETS } from '#lib/widgets/registry.js';
	import { filterServices, sortServices } from '#lib/widgets/services/filter.js';
	import Ticker from '#lib/widgets/ticker/Component.svelte';

	const CONFIG_CHECK_MS = 5000;
	const MAX_STREAM_LINES = 200;
	const FRESHNESS_TICK_MS = 5000;
	const SETTLE_MS = 8000;
	const LOST_AFTER_FAILURES = 2;

	let { data } = $props();

	const appearance = $derived(data.appearance);
	let query = $state('');
	/** @type {number | null} */
	let searchCount = $state(null);
	/** @type {HTMLElement | undefined} */
	let root = $state();

	// Le journal et les vues changent le contenu : la recherche se réapplique après chaque rendu.
	$effect(() => {
		const needle = query;
		void [data, fresh, live.state.lines, streamLines];
		tick().then(() => {
			if (!root) return;
			const count = applySearch(root, needle);
			searchCount = needle.trim() ? count : null;
		});
	});

	const terminal = () => data.widgets.terminal?.data;
	const live = createMockLive(terminal()?.feed ?? []);
	onMount(() => live.start(terminal()?.lines ?? []));

	/** Dernières données reçues, par widget. @type {Record<string, any>} */
	let fresh = $state({});

	/** @param {string} type */
	async function poll(type) {
		if (document.hidden) return;
		try {
			const response = await fetch(`/api/widgets/${type}${location.search}`);
			if (response.ok) fresh[type] = { ...(await response.json()), receivedAt: Date.now() };
		} catch {
			// Serveur injoignable : `frozenFor` et l'onglet ALERTE le signalent, sans vider l'écran.
		}
	}

	/** Horloge de la fraîcheur. @type {number} */
	let now = $state(Date.now());
	let watching = $state(false);
	/** Jusqu'à cet instant, pas de verdict : l'onglet vient de se réveiller et se remet à jour. */
	let settlingUntil = $state(0);

	// Date de chargement des données de la page, pour situer leur âge dans le temps du navigateur.
	const loadedAt = $derived.by(() => {
		void data;
		return Date.now();
	});

	/**
	 * Depuis quand un widget n'a plus rien reçu, en clair, ou `null` s'il est à jour.
	 * @param {string} type
	 */
	function frozenFor(type) {
		if (!watching || now < settlingUntil) return null;
		const latest = fresh[type];
		const widget = latest ?? data.widgets[type];
		if (!widget?.data || typeof widget.age !== 'number') return null;
		const updatedAt = (latest ? latest.receivedAt : loadedAt) - widget.age;
		return isFrozen(updatedAt, data.refresh[type], now) ? elapsedLabel(now - updatedAt) : null;
	}

	// Un onglet endormi ne relève rien : à son réveil, il se met à jour avant de juger.
	onMount(() => {
		watching = true;
		let last = Date.now();
		const wake = () => {
			settlingUntil = Date.now() + SETTLE_MS;
			Object.keys(data.refresh).forEach((type) => poll(type));
		};
		const onVisible = () => {
			if (!document.hidden) wake();
		};
		const timer = setInterval(() => {
			const current = Date.now();
			if (current - last > FRESHNESS_TICK_MS * 3) wake();
			last = current;
			now = current;
		}, FRESHNESS_TICK_MS);
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});

	// Chaque widget à source réelle suit son propre rythme, fixé par la config.
	$effect(() => {
		const timers = Object.entries(data.refresh).map(([type, seconds]) =>
			setInterval(() => poll(type), Number(seconds) * 1000)
		);
		return () => timers.forEach(clearInterval);
	});

	/** Journal reçu en direct. @type {{ ts: string, kind: string, text: string }[] | null} */
	let streamLines = $state(null);
	let streamUp = $state(true);

	onMount(() => {
		if (data.widgets.terminal?.source !== 'live') return;
		const source = new EventSource('/api/stream');
		source.onopen = () => (streamUp = true);
		source.onerror = () => (streamUp = false);
		source.onmessage = (event) => {
			const { reset, lines } = JSON.parse(event.data);
			streamLines = reset ? lines : [...(streamLines ?? []), ...lines].slice(-MAX_STREAM_LINES);
		};
		return () => source.close();
	});

	let lost = $state(false);
	let lastContact = $state(Date.now());

	// Config modifiée à chaud : la page se recharge d'elle-même. Ce relevé sert aussi de pouls :
	// s'il échoue plusieurs fois de suite, le serveur ne répond plus.
	onMount(() => {
		let failures = 0;
		const timer = setInterval(async () => {
			if (document.hidden) return;
			try {
				const { revision } = await (await fetch('/api/version')).json();
				failures = 0;
				lastContact = Date.now();
				lost = false;
				if (revision !== data.configRevision) {
					fresh = {};
					await invalidateAll();
				}
			} catch {
				failures += 1;
				if (failures >= LOST_AFTER_FAILURES) lost = true;
			}
		}, CONFIG_CHECK_MS);
		return () => clearInterval(timer);
	});

	/** Test demandé depuis les réglages : un incident fictif, sans rien écrire. */
	let alertTest = $state(false);
	let alertTestSince = 0;
	function toggleAlertTest() {
		alertTestSince = Date.now();
		seenHere = seenHere.filter((id) => id !== 'test');
		alertTest = !alertTest;
	}
	/** Vus dans cette page, en attendant la réponse du serveur. @type {string[]} */
	let seenHere = $state([]);

	/** @param {string} id */
	async function seeIncident(id) {
		seenHere = [...seenHere, id];
		if (id === 'test') {
			return;
		}
		await fetch('/api/alerts/see', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ id })
		}).catch(() => {});
		await poll('alerts');
		// Le serveur fait foi : si l'alerte revient plus tard, elle doit se manifester à nouveau.
		seenHere = seenHere.filter((other) => other !== id);
	}

	const alertsWidget = $derived(fresh.alerts ?? data.widgets.alerts);
	const alertList = $derived(alertsWidget?.data?.alerts ?? []);

	// Les incidents critiques réels, plus le serveur coupé et le test éventuel.
	const incidents = $derived.by(() => {
		const base = alertsWidget?.receivedAt ?? loadedAt;
		const list = alertList
			.filter((/** @type {any} */ alert) => alert.severity === 'critique')
			.map((/** @type {any} */ alert) => ({
				...alert,
				seen: alert.seen || seenHere.includes(alert.id),
				since: base - (alertsWidget?.age ?? 0) - (alert.ageMs ?? 0)
			}));
		if (lost) {
			list.unshift({
				id: 'server',
				title: 'Preemdesk ne répond plus',
				meta: 'les données affichées ne sont plus à jour',
				since: lastContact,
				fixed: true
			});
		}
		if (alertTest) {
			list.push({
				id: 'test',
				title: "Test de l'alerte",
				meta: 'incident fictif, lancé depuis les réglages',
				since: alertTestSince,
				seen: seenHere.includes('test')
			});
		}
		return list;
	});

	// En mode « lié à l'état », le logo ne s'anime que pour signaler un incident non vu.
	const calm = $derived(
		appearance.effects === 'state' && !incidents.some((/** @type {any} */ i) => !i.seen)
	);

	const sources = $derived(
		Object.values(data.widgets).map((widget) => /** @type {any} */ (widget).source)
	);
	const demoLabel = $derived(
		sources.every((source) => source === 'mock')
			? 'DONNÉES FACTICES'
			: sources.includes('mock')
				? 'EN PARTIE FACTICE'
				: null
	);

	/**
	 * Données d'un widget : les plus récentes, avec les valeurs simulées des widgets factices.
	 * @param {string} type
	 */
	function widgetProps(type) {
		const props = baseProps(type);
		return type === 'terminal' ? { ...props, linkUp: streamUp && !lost } : props;
	}

	/** @param {string} type */
	function baseProps(type) {
		const widget = fresh[type] ?? data.widgets[type];
		if (!widget?.data) return widget ?? { data: null, status: 'down' };
		if (type === 'node' && widget.source === 'mock' && live.state.cpu !== null) {
			return { ...widget, data: { ...widget.data, cpu: live.state.cpu } };
		}
		if (type === 'terminal' && streamLines) {
			return { ...widget, data: { ...widget.data, lines: streamLines } };
		}
		if (type === 'terminal' && live.state.lines) {
			return { ...widget, data: { ...widget.data, lines: live.state.lines } };
		}
		if (type === 'cameras' && widget.source === 'mock') {
			return { ...widget, data: { ...widget.data, event: live.state.cameraEvent } };
		}
		return widget;
	}

	/** Entrée dans la recherche : ouvre le premier service trouvé. */
	function openFirstMatch() {
		const services = data.widgets.services?.data?.services ?? [];
		const matches = filterServices(services, { query });
		const [first] = sortServices(matches, appearance.serviceSort);
		if (query.trim() && first) location.assign(first.href);
	}

	const rootStyle = $derived(`${themeVars(appearance.theme)};${cardVars(appearance)}`);
</script>

<svelte:head>
	<title>{data.title} · Preemdesk</title>
	{#if appearance.scale !== 100}
		{@html `<style>:root{--ui-scale:${appearance.scale / 100}}</style>`}
	{/if}
</svelte:head>

{#snippet frozenBadge(/** @type {string} */ type)}
	{@const since = frozenFor(type)}
	{#if since}
		<span class="frozen-badge font-mono">NO SIGNAL · il y a {since}</span>
	{/if}
{/snippet}
{#snippet centerTabs()}
	<CenterTabs {appearance} />
{/snippet}
{#snippet servicesControls()}
	<ServicesControls {appearance} />
{/snippet}

<div
	bind:this={root}
	class="desktop"
	class:still={!appearance.animations}
	class:fx-state={appearance.effects === 'state'}
	style={rootStyle}
>
	<Background
		theme={appearance.theme}
		background={appearance.background}
		horizon={appearance.horizon}
		scanlines={appearance.scanlines}
	/>

	<a class="skip font-mono" href="#desk">Aller au tableau de bord</a>

	<div class="shell">
		<Header
			title={data.title}
			brand={data.brand}
			host={data.widgets.node?.data?.name?.toLowerCase() ?? '—'}
			{version}
			{demoLabel}
			artifacts={appearance.artifacts}
			logoGlitch={appearance.logoGlitch}
			animations={appearance.animations && !calm}
			bind:query
			{searchCount}
			onsearch={openFirstMatch}
		/>

		{#if data.configErrors.length}
			<div class="config-errors font-mono text-data" role="alert">
				<p class="m-0 font-bold">
					Configuration invalide : {data.configIsExample
						? "les données d'exemple restent affichées."
						: 'la dernière version valide reste en service.'}
				</p>
				<ul class="m-0 list-none p-0">
					{#each data.configErrors as { key, line, message } (`${key}-${line}`)}
						<li>{line ? `ligne ${line} · ` : ''}{key} : {message}</li>
					{/each}
				</ul>
			</div>
		{/if}

		<main id="desk" tabindex="-1" class="desk" style="--grid-columns:{data.gridColumns}">
			{#each data.columns as column, c (c)}
				<div class="column">
					{#each column.main as slot (slot.type)}
						{@const { Component, meta } = WIDGETS[slot.type]}
						<div
							class="slot"
							class:frozen={frozenFor(slot.type)}
							class:fill={meta.fill}
							class:center={slot.center}
							class:grow={slot.options.expand}
							style="--order:{slot.order}"
						>
							{@render frozenBadge(slot.type)}
							<Component
								{...widgetProps(slot.type)}
								options={slot.options}
								searching={!!query.trim()}
								tabs={slot.center
									? centerTabs
									: slot.type === 'services'
										? servicesControls
										: undefined}
							/>
						</div>
					{/each}
					{#if column.bottom.length}
						<div class="bottom" class:single={column.bottom.length === 1}>
							{#each column.bottom as slot (slot.type)}
								{@const { Component } = WIDGETS[slot.type]}
								<div class="slot" class:frozen={frozenFor(slot.type)} style="--order:{slot.order}">
									{@render frozenBadge(slot.type)}
									<Component {...widgetProps(slot.type)} options={slot.options} />
								</div>
							{/each}
						</div>
					{/if}
				</div>
			{/each}
		</main>
	</div>

	<AlertTab {incidents} {now} {appearance} onsee={seeIncident} />

	<Ticker {...widgetProps('ticker')} />
	<AppearancePanel {appearance} {alertTest} ontest={toggleAlertTest} />
</div>

<style>
	/* Desktop : le bloc extensible absorbe la hauteur de l'écran. S'il n'en reste plus
	   (petit écran, grande taille d'interface), la page défile : rien n'est coupé. */
	.desktop {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}
	.shell {
		position: relative;
		z-index: 2;
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem 1.25rem;
	}
	/* Carte figée : l'information reste lisible, mais ne se fait plus passer pour du direct. */
	.slot {
		position: relative;
	}
	.slot.frozen :global(section) {
		filter: grayscale(0.9);
		opacity: 0.55;
	}
	/* Le badge prend la place des infos de l'en-tête de carte, qui ne sont plus à jour. */
	.slot.frozen :global(section > div:first-child > .ml-auto) {
		visibility: hidden;
	}
	.frozen-badge {
		position: absolute;
		top: 0.45rem;
		right: 1.3rem;
		z-index: 3;
		padding: 0.1rem 0.5rem;
		border: 1px solid var(--color-warn);
		background: #000;
		color: var(--color-bright);
		font-size: 0.72rem;
	}
	.skip {
		position: fixed;
		top: 0.5rem;
		left: 0.5rem;
		z-index: 40;
		padding: 0.7rem 1rem;
		background: #000;
		color: var(--color-bright);
		outline: 2px solid var(--sec);
		transform: translateY(-200%);
	}
	.skip:focus {
		transform: none;
	}
	.config-errors {
		padding: 0.6rem 0.9rem;
		border: 1px solid var(--color-red);
		background: #000;
		color: var(--color-bright);
	}
	/* Cible du lien d'évitement : le focus y passe sans encadrer tout le tableau. */
	.desk:focus {
		outline: none;
	}
	.desk {
		flex: 1;
		display: grid;
		grid-template-columns: var(--grid-columns);
		gap: 1rem;
	}
	.column {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
		min-height: 0;
	}
	.slot {
		flex: none;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	.slot.fill {
		flex: 1 1 0;
		min-height: 12rem;
	}
	/* Le bloc central n'est jamais coupé : s'il manque de la hauteur, la page défile. */
	.slot.center {
		min-height: min-content;
	}
	/* Prend la place libre sans jamais passer sous la hauteur de son contenu. */
	.slot.grow {
		flex: 1 0 auto;
	}
	.bottom {
		flex: none;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1rem;
	}
	.bottom.single {
		grid-template-columns: minmax(0, 1fr);
	}

	/* Sous 1180 px : une seule colonne qui défile, dans l'ordre mobile de la config. */
	@media (max-width: 1180px) {
		.desk {
			display: flex;
			flex-direction: column;
		}
		.column,
		.bottom {
			display: contents;
		}
		.slot {
			order: var(--order);
		}
		.slot.fill,
		.slot.grow {
			flex: none;
		}
	}
</style>
