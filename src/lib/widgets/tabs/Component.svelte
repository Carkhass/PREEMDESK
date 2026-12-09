<script>
	import { tick } from 'svelte';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { playUi } from '#lib/fx/ui-sound.js';
	import { t } from '#lib/i18n/t.js';
	import BarePanel from '#lib/ui/BarePanel.svelte';
	import ViewMenu from '#lib/ui/ViewMenu.svelte';
	import { TAB_LABELS } from '#lib/widgets/types.js';

	/**
	 * Une carte qui en contient plusieurs. Chaque onglet est un vrai widget, dont l'onglet prend le
	 * titre : la carte garde la taille d'une seule et ne s'empile pas sur le tableau.
	 * @type {{
	 *   options: { tabs: string[], inner: Record<string, Record<string, unknown>> },
	 *   storageKey: string,
	 *   widgets: Record<string, { Component: import('svelte').Component<any> }>,
	 *   propsOf: (type: string) => Record<string, unknown>,
	 *   searching?: boolean,
	 *   frozenOf: (type: string) => string | null,
	 *   badge: import('svelte').Snippet<[string]>,
	 *   onchoose?: (anchor: HTMLElement) => void
	 * }}
	 */
	let {
		options,
		storageKey,
		widgets,
		propsOf,
		searching = false,
		frozenOf,
		badge,
		onchoose
	} = $props();

	const tabs = $derived(options.tabs);
	let wanted = $state(/** @type {string | null} */ (null));
	$effect(() => {
		try {
			wanted = localStorage.getItem(storageKey);
		} catch {
			// Stockage indisponible : le premier onglet fait l'affaire.
		}
	});
	const active = $derived(wanted && tabs.includes(wanted) ? wanted : tabs[0]);
	const Active = $derived(widgets[active]?.Component);

	/** @type {HTMLElement | undefined} */
	let body = $state();

	/** @param {string} type */
	async function open(type) {
		if (type === active) return;
		playUi('tab');
		wanted = type;
		try {
			localStorage.setItem(storageKey, type);
		} catch {
			// Le choix durera le temps de la page.
		}
		await tick();
		// La rangée d'onglets vit dans la carte, recréée à chaque onglet : le focus suit.
		/** @type {HTMLElement | null | undefined} */ (
			body?.querySelector('[role="tab"][aria-selected="true"]')
		)?.focus();
		glitchCard(body?.querySelector('section') ?? null);
	}

	/** @param {KeyboardEvent} event */
	function onkeydown(event) {
		const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
		if (!delta) return;
		event.preventDefault();
		event.stopPropagation();
		open(tabs[(tabs.indexOf(active) + delta + tabs.length) % tabs.length]);
	}
</script>

{#snippet strip()}
	<!-- svelte-ignore a11y_interactive_supports_focus -->
	<div
		class="views-wide cw-chain"
		role="tablist"
		aria-label={t('Onglets de la carte')}
		tabindex="-1"
		{onkeydown}
	>
		{#each tabs as type (type)}
			<button
				type="button"
				role="tab"
				class="cw-chain-item"
				aria-selected={active === type}
				tabindex={active === type ? 0 : -1}
				onclick={() => open(type)}>{TAB_LABELS[type] ?? type}</button
			>
		{/each}
		{#if onchoose}
			<button
				type="button"
				class="add cw-chain-item"
				aria-label={t('Choisir les onglets de cette carte')}
				onclick={(event) => onchoose(event.currentTarget)}>+</button
			>
		{/if}
	</div>
	<span class="views-phone">
		<ViewMenu
			id="views-{storageKey}"
			label={TAB_LABELS[active] ?? active}
			title={t('Onglets de la carte')}
			views={tabs.map((type) => ({ id: type, label: TAB_LABELS[type] ?? type }))}
			current={active}
			onselect={open}
			extra={onchoose
				? {
						label: t('+ ONGLETS'),
						title: t('Choisir les onglets de cette carte'),
						onclick: onchoose
					}
				: undefined}
		/>
	</span>
{/snippet}

<div class="body" class:frozen={frozenOf(active)} bind:this={body}>
	{@render badge(active)}
	{#key active}
		<BarePanel {strip}>
			{#if Active}
				<Active
					{...propsOf(active)}
					options={options.inner[active] ?? {}}
					{searching}
					tabs={undefined}
				/>
			{/if}
		</BarePanel>
	{/key}
</div>

<style>
	@media (pointer: coarse) {
		.add {
			min-width: 44px;
			justify-content: center;
		}
	}
	.body {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.body.frozen :global(section) {
		filter: grayscale(0.9);
		opacity: 0.55;
	}
</style>
