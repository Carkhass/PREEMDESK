<script>
	import { getContext } from 'svelte';
	import { percent } from '#lib/format.js';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { t } from '#lib/i18n/t.js';
	import { chooseAppearance } from '#lib/theme/apply.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import CheckMenu from '#lib/ui/CheckMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { BARE_PANEL } from '#lib/ui/panel-context.js';
	import Chart from './Chart.svelte';
	import { machinesOf, offeredMachines, shownMachines } from './machines.js';
	import { findPeaks } from './peaks.js';
	import { RANGES, ago, axisTicks, rangeOf } from './time.js';

	/**
	 * La charge des machines que la carte nomme (`options.machines`) : une seule en grand, plusieurs en
	 * liste, chacune avec ses trois courbes. Sans choix, le nœud de sa source.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet,
	 *   options?: { range?: string, machines?: string[] },
	 *   onmachines?: (machines: string[]) => Promise<string>
	 * }}
	 */
	let { data, status, tabs, options = {}, onmachines } = $props();
	/** Un identifiant par carte : deux cartes du même type ouvriraient sinon le même menu. */
	const menuId = $props.id();

	const range = $derived(rangeOf(data?.range ?? options.range));
	const chosen = $derived(machinesOf(options));
	const shown = $derived(data ? shownMachines(data, chosen) : []);
	const single = $derived(shown.length <= 1);

	/**
	 * @param {MouseEvent} event
	 * @param {string} id
	 */
	async function chooseRange(event, id) {
		const button = /** @type {HTMLElement} */ (event.currentTarget);
		const menu = /** @type {HTMLElement} */ (button.closest('[popover]'));
		const opener = document.querySelector(`[popovertarget="${menu.id}"]`);
		menu.hidePopover();
		await chooseAppearance('trafficRange', id);
		glitchCard(opener);
	}

	/** Dans un onglet, le titre disparaît : la machine se nomme alors à côté des courbes. */
	const bare = !!getContext(BARE_PANEL);
	let busy = $state(false);
	let problem = $state('');

	/** @param {string[]} machines */
	async function chooseMachines(machines) {
		if (!onmachines) return;
		busy = true;
		problem = (await onmachines(machines)) ?? '';
		busy = false;
	}

	/** Le choix, regroupé par source quand il y en a plusieurs. */
	const choices = $derived.by(() => {
		const offered = offeredMachines(data?.choices ?? [], chosen);
		// Une machine cochée dont la source ne répond plus quitte le choix du serveur : elle y reste, pour la décocher.
		const gone = chosen
			.filter((id) => !offered.some((item) => item.id === id))
			.map((id) => ({
				id,
				name: shown.find((/** @type {any} */ m) => m.id === id)?.name ?? id.toUpperCase(),
				source: id.split('/')[0],
				gone: true
			}));
		const list = [...offered, ...gone];
		const grouped = new Set(list.map((item) => item.source)).size > 1;
		return list.map((item) => ({
			id: item.id,
			name: item.name,
			note: item.gone
				? t('hors ligne')
				: [item.id.includes('/') ? `${item.kind} ${item.id.split('/')[1]}` : item.kind]
						.concat(item.running ? [] : [t('arrêt')])
						.join(' · '),
			group: grouped ? item.source : undefined
		}));
	});
	const defaultName = $derived(
		data?.machines?.find((/** @type {any} */ m) => m.id === data.default)?.name ?? t('son nœud')
	);
	const caption = $derived(
		single
			? (shown[0]?.name ?? '')
			: t({ one: '{n} machine', other: '{n} machines' }, { n: shown.length })
	);
	/** Unraid ne donne pas de pression i/o : sans aucune courbe i/o, la légende ne l'annonce pas. */
	const withIo = $derived(shown.some((/** @type {any} */ machine) => machine.io));

	/** @param {(number | null)[] | null | undefined} values */
	const last = (values) => (values ? percent(values.findLast((value) => value !== null)) : '—');

	const topPeak = $derived.by(() => {
		const io = shown[0]?.io;
		if (!single || !io) return null;
		const [peak] = findPeaks(io);
		if (!peak) return null;
		const position = (io.length - 1 - peak.index) / Math.max(1, io.length - 1);
		return { value: peak.value, when: ago(position * range.hours) };
	});
</script>

{#snippet machineMenu(/** @type {string} */ id, /** @type {HTMLElement | undefined} */ anchor)}
	<CheckMenu
		{id}
		{anchor}
		title={t('Machines de la carte')}
		items={choices}
		{chosen}
		hint={chosen.length
			? t('Une ligne par machine cochée, dans l’ordre où tu les coches.')
			: t('Rien de coché : la carte montre {name}.', { name: defaultName })}
		{busy}
		error={problem}
		onchange={chooseMachines}
	/>
{/snippet}

{#snippet legend()}
	<!-- Centrés, pas sur la ligne de base : celle d'une légende serait son trait de couleur, sans texte. -->
	<span class="flex flex-wrap items-center justify-end gap-x-3 font-mono text-[.72rem] leading-5">
		<span class="legend text-acc">cpu</span>
		<span class="legend text-sec">ram</span>
		{#if withIo}<span class="legend io">{t('pression i/o')}</span>{/if}
	</span>
{/snippet}

<!-- Comme la source d'Hyperviseur ou de Stockage : la machine suit l'étiquette, et ouvre le choix. -->
<Panel
	tag={t('RESSOURCES')}
	source={caption || undefined}
	sourceMenu={onmachines && choices.length > 1 ? machineMenu : undefined}
	sourceLabel={t('Machines de la carte : {caption}. Les choisir', { caption })}
	{status}
	hasData={!!data}
	{tabs}
>
	{#snippet tagAction()}
		<CardMenu
			id="{menuId}-range"
			label={range.label}
			title={t('Durée du graphique : {range}', { range: range.label })}
		>
			{#each RANGES as option (option.id)}
				<button
					type="button"
					class="cw-card-action text-left"
					aria-pressed={option.id === range.id}
					onclick={(e) => chooseRange(e, option.id)}>{option.label}</button
				>
			{/each}
		</CardMenu>
	{/snippet}

	<!-- En haut à droite, la machine quand l'étiquette ne la nomme pas (dans un onglet) ; la légende d'une
	     machine seule descend sous ses courbes, celle de plusieurs reste en haut. -->
	{#snippet aside()}
		<span class="flex flex-wrap items-center justify-end gap-x-3">
			{#if bare && caption}
				<span class="machine font-mono" data-search>
					{#if single}<span class="text-label">{t('machine')}</span>{' '}{/if}<b>{caption}</b>
				</span>
			{/if}
			{#if !single}{@render legend()}{/if}
		</span>
	{/snippet}

	{#if single}
		{@const machine = shown[0]}
		{#if machine && !machine.missing}
			<Chart {machine} {range} label={t('Ressources de {name}', { name: machine.name })} />
			<div
				class="flex flex-wrap items-center justify-between gap-x-3 font-mono text-[.7rem] text-label"
			>
				<span class="flex flex-wrap gap-x-2">
					{#if topPeak}
						<span
							>{t('pic i/o')} <span class="io">{percent(topPeak.value)}</span>
							{t('il y a {age}', { age: topPeak.when })}</span
						>
					{:else}
						<span>{machine.io ? t('aucun pic i/o') : t('pression i/o non relevée')}</span>
					{/if}
					{#if machine.note}<span aria-hidden="true">·</span><span>{machine.note}</span>{/if}
				</span>
				{@render legend()}
			</div>
		{:else}
			<p class="cw-label m-0">
				{t('{name} ne répond pas, ou n’existe plus.', {
					name: machine?.name ?? t('Cette machine')
				})}
			</p>
		{/if}
	{:else}
		<ul class="machines m-0 list-none p-0">
			{#each shown as machine (machine.id)}
				<li class="row">
					<div class="row-head font-mono" data-search>
						<b class="name">{machine.name}</b>
						{#if machine.missing}
							<span class="text-label">{t('ne répond pas, ou n’existe plus')}</span>
						{:else}
							<span class="note text-label">{machine.note}</span>
							<span class="now">
								<span class="text-acc">{last(machine.cpu)}</span>
								<span class="text-sec">{last(machine.ram)}</span>
								{#if machine.io}<span class="io">{last(machine.io)}</span>{/if}
							</span>
						{/if}
					</div>
					{#if !machine.missing}
						<Chart
							{machine}
							{range}
							label={t('Ressources de {name}', { name: machine.name })}
							compact
						/>
					{/if}
				</li>
			{/each}
		</ul>
		<div class="axis font-mono text-micro text-label">
			{#each axisTicks(range) as tick (tick)}<span>{tick}</span>{/each}
			<span class="text-acc">{t('maintenant')}</span>
		</div>
	{/if}
</Panel>

<style>
	.machine {
		font-size: 0.72rem;
		line-height: 1.25rem;
	}
	.machine b {
		color: var(--color-bright);
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	/* La pression i/o a la couleur de sa courbe, la troisième du thème, pas un rose fixe. */
	.io {
		color: var(--d3);
	}
	.legend {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.legend::before {
		content: '';
		width: 0.9rem;
		height: 2px;
		background: currentColor;
	}
	/* Une ligne par machine : elles se partagent la hauteur, et la liste défile s'il en manque. */
	.machines {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 0.45rem;
		min-height: 0;
		overflow-y: auto;
	}
	.row {
		display: flex;
		flex: 1 0 auto;
		flex-direction: column;
		gap: 0.1rem;
		min-height: 3.8rem;
		padding-left: 0.5rem;
		border-left: 2px solid var(--color-line);
	}
	.row-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.6rem;
		font-size: 0.68rem;
		line-height: 1.3;
	}
	.name {
		color: var(--color-bright);
		font-size: 0.74rem;
		letter-spacing: 0.08em;
	}
	.note {
		min-width: 0;
	}
	/* Les dernières valeurs, dans l'ordre et les couleurs de la légende. */
	.now {
		display: flex;
		gap: 0.5rem;
		margin-left: auto;
	}
	.axis {
		display: flex;
		justify-content: space-between;
		padding-left: calc(0.5rem + 2px);
	}
</style>
