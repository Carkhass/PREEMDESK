<script>
	import { onMount } from 'svelte';
	import { version } from '../../package.json';
	import { createMockLive } from '#lib/live.svelte.js';
	import { cardVars } from '#lib/theme/appearance.js';
	import { themeVars } from '#lib/theme/themes.js';
	import Background from '#lib/theme/Background.svelte';
	import AppearancePanel from '#lib/ui/AppearancePanel.svelte';
	import Header from '#lib/ui/Header.svelte';
	import { WIDGETS } from '#lib/widgets/registry.js';
	import { filterServices } from '#lib/widgets/services/filter.js';
	import Ticker from '#lib/widgets/ticker/Component.svelte';

	let { data } = $props();

	const appearance = $derived(data.appearance);
	let section = $state('system');
	let query = $state('');

	const terminal = () => data.widgets.terminal?.data;
	const live = createMockLive(terminal()?.feed ?? []);
	onMount(() => live.start(terminal()?.lines ?? []));

	/**
	 * Données d'un widget, avec les valeurs simulées en direct.
	 * @param {string} type
	 */
	function widgetProps(type) {
		const widget = data.widgets[type];
		if (!widget?.data) return widget ?? { data: null, status: 'down' };
		if (type === 'node' && live.state.cpu !== null) {
			return { ...widget, data: { ...widget.data, cpu: live.state.cpu } };
		}
		if (type === 'terminal' && live.state.lines) {
			return { ...widget, data: { ...widget.data, lines: live.state.lines } };
		}
		if (type === 'cameras') {
			return { ...widget, data: { ...widget.data, event: live.state.cameraEvent } };
		}
		return widget;
	}

	/** Entrée dans la recherche : ouvre le premier service trouvé. */
	function openFirstMatch() {
		const services = data.widgets.services?.data?.services ?? [];
		const [first] = filterServices(services, { section, query });
		if (query.trim() && first) location.assign(first.href);
	}

	const rootStyle = $derived(`${themeVars(appearance.theme)};${cardVars(appearance)}`);
</script>

<svelte:head>
	<title>{data.title} · Preemdesk</title>
</svelte:head>

<div class="desktop" class:still={!appearance.animations} style={rootStyle}>
	<Background
		theme={appearance.theme}
		background={appearance.background}
		horizon={appearance.horizon}
		scanlines={appearance.scanlines}
	/>

	<div class="shell">
		<Header
			title={data.title}
			host={data.widgets.node?.data?.name?.toLowerCase() ?? '—'}
			{version}
			animations={appearance.animations}
			bind:section
			bind:query
			onsearch={openFirstMatch}
		/>

		<main class="desk" style="--grid-columns:{data.gridColumns}">
			{#each data.columns as column, c (c)}
				<div class="column">
					{#each column.main as slot (slot.type)}
						{@const { Component, meta } = WIDGETS[slot.type]}
						<div
							class="slot"
							class:fill={meta.fill || slot.options.xl}
							class:shrink={meta.shrink}
							style="--order:{slot.order}"
						>
							<Component
								{...widgetProps(slot.type)}
								options={slot.options}
								filter={{ section, query }}
							/>
						</div>
					{/each}
					{#if column.bottom.length}
						<div class="bottom" class:single={column.bottom.length === 1}>
							{#each column.bottom as slot (slot.type)}
								{@const { Component } = WIDGETS[slot.type]}
								<div class="slot" style="--order:{slot.order}">
									<Component {...widgetProps(slot.type)} options={slot.options} />
								</div>
							{/each}
						</div>
					{/if}
				</div>
			{/each}
		</main>
	</div>

	<Ticker {...widgetProps('ticker')} />
	<AppearancePanel {appearance} />
</div>

<style>
	/* Desktop : tout tient dans la hauteur de l'écran, sans défilement. */
	.desktop {
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100dvh;
		min-height: 52rem;
		overflow: hidden;
	}
	.shell {
		position: relative;
		z-index: 2;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem 1.25rem;
	}
	.desk {
		flex: 1;
		min-height: 0;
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
	/* Sur petit écran, ce widget cède de la hauteur et défile à l'intérieur. */
	.slot.shrink {
		flex: 0 1 auto;
	}
	.slot.fill {
		flex: 1 1 0;
		min-height: 12rem;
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
		.desktop {
			height: auto;
			min-height: 100dvh;
			overflow: visible;
		}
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
		.slot.shrink {
			flex: none;
		}
	}
</style>
