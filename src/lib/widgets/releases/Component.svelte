<script>
	import { dayKey } from '#lib/format.js';
	import { fitDay } from '#lib/fx/fit-day.js';
	import { locale, t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { monthDays } from './month.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet
	 * }}
	 */
	let { data, status, tabs } = $props();
	/** Un identifiant par carte : deux cartes du même type ouvriraient sinon le même menu. */
	const menuId = $props.id();

	const KINDS = [
		{
			id: 'movie',
			get label() {
				return t('films');
			},
			color: 'var(--acc)'
		},
		{
			id: 'series',
			get label() {
				return t('séries');
			},
			color: 'var(--sec)'
		},
		{
			id: 'anime',
			get label() {
				return t('animés');
			},
			color: 'var(--d3)'
		},
		{
			id: 'album',
			get label() {
				return t('albums');
			},
			color: 'var(--color-bright)'
		}
	];
	/** @param {string} kind */
	const colorOf = (kind) => KINDS.find((k) => k.id === kind)?.color ?? 'var(--acc)';

	/** Deux vues : les 14 jours qui viennent, ou un mois entier dont on choisit le jour. */
	const VIEWS = [
		{
			id: 'days',
			get label() {
				return t('14 J');
			}
		},
		{
			id: 'month',
			get label() {
				return t('MOIS');
			}
		}
	];
	const STORAGE_KEY = 'preemdesk.releases.view';
	let view = $state('days');
	$effect(() => {
		try {
			if (localStorage.getItem(STORAGE_KEY) === 'month') view = 'month';
		} catch {
			// Stockage indisponible : les 14 jours.
		}
	});
	/** @param {MouseEvent} event @param {string} id */
	function choose(event, id) {
		const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]');
		/** @type {HTMLElement | null} */ (menu)?.hidePopover();
		glitchCard(menu ? document.querySelector(`[popovertarget="${menu.id}"]`) : null);
		view = id;
		try {
			localStorage.setItem(STORAGE_KEY, id);
		} catch {
			// Le choix durera le temps de la page.
		}
	}
	const viewLabel = $derived(VIEWS.find((v) => v.id === view)?.label ?? t('14 J'));

	// Le serveur lit du mois dernier aux deux mois qui viennent : la navigation s'y tient.
	const FIRST_OFFSET = -1;
	const LAST_OFFSET = 2;
	const WEEKDAYS = $derived([t('lun'), t('mar'), t('mer'), t('jeu'), t('ven'), t('sam'), t('dim')]);
	const today = $derived(/** @type {string} */ (data?.today ?? dayKey(new Date())));
	let offset = $state(0);
	/** @type {string | null} */
	let picked = $state(null);
	const shown = $derived.by(() => {
		const [year, month] = today.split('-').map(Number);
		return new Date(year, month - 1 + offset, 1);
	});
	const days = $derived(monthDays(shown.getFullYear(), shown.getMonth()));
	const byDay = $derived.by(() => {
		/** @type {Map<string, any[]>} */
		const map = new Map();
		for (const entry of data?.entries ?? []) {
			map.set(entry.day, [...(map.get(entry.day) ?? []), entry]);
		}
		return map;
	});
	// Le jour choisi ; sinon aujourd'hui dans son mois, ailleurs le premier jour qui a des sorties.
	const selected = $derived(
		(picked && days.find((d) => d.inMonth && d.key === picked)?.key) ||
			days.find((d) => d.inMonth && d.key === today)?.key ||
			days.find((d) => d.inMonth && byDay.has(d.key))?.key ||
			days.find((d) => d.inMonth)?.key ||
			today
	);
	const monthName = $derived(
		shown.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
	);
	/** @param {string} key */
	const longDay = (key) => {
		const [year, month, day] = key.split('-').map(Number);
		return new Date(year, month - 1, day).toLocaleDateString(locale(), {
			weekday: 'long',
			day: 'numeric',
			month: 'long'
		});
	};
	/**
	 * La légende reste à droite de l'étiquette, sur sa ligne : si elle devait passer dessous (carte étroite,
	 * onglets nombreux), elle ne garde que ses carrés, le nom dans leur infobulle.
	 * @param {HTMLElement} node
	 */
	function oneLine(node) {
		const head = /** @type {HTMLElement | null} */ (node.closest('.head'));
		const box = /** @type {HTMLElement | null} */ (head?.lastElementChild ?? null);
		const first = /** @type {HTMLElement | null} */ (head?.firstElementChild ?? null);
		if (!head || !box || !first) return;
		const fit = () => {
			node.classList.remove('compact');
			if (box.offsetTop > first.offsetTop + first.offsetHeight / 2) node.classList.add('compact');
		};
		const observer = new ResizeObserver(fit);
		observer.observe(head);
		return { destroy: () => observer.disconnect() };
	}
	/** @param {number} n */
	const countLabel = (n) =>
		n ? t({ one: '{n} sortie', other: '{n} sorties' }, { n }) : t('aucune sortie');
	/** @param {number} delta */
	function step(delta) {
		offset = Math.min(LAST_OFFSET, Math.max(FIRST_OFFSET, offset + delta));
		picked = null;
	}
</script>

<!-- Comme la durée de Ressources : la vue suit l'étiquette, et la légende garde la droite pour elle seule. -->
<Panel tag={t('CALENDRIER')} {status} hasData={!!data} {tabs}>
	{#snippet tagAction()}
		<CardMenu
			id="{menuId}-view"
			label={viewLabel}
			title={t('Vue des sorties : {view}', { view: viewLabel })}
		>
			{#each VIEWS as option (option.id)}
				<button
					type="button"
					class="cw-card-action text-left"
					aria-pressed={option.id === view}
					onclick={(e) => choose(e, option.id)}>{option.label}</button
				>
			{/each}
		</CardMenu>
	{/snippet}
	{#snippet aside()}
		<!-- Toujours sur une ligne : sur une carte étroite, les carrés seuls, le nom dans leur infobulle. -->
		<span class="legend font-mono text-micro text-label" use:oneLine>
			{#each KINDS as kind (kind.id)}
				<span class="kind" title={kind.label}>
					<span class="cw-square" style="--c:{kind.color}"></span><span class="label"
						>{kind.label}</span
					>
				</span>
			{/each}
		</span>
	{/snippet}

	{#if view === 'month'}
		<div class="month font-mono">
			<div class="nav">
				<button
					type="button"
					class="cw-card-action"
					aria-label={t('Mois précédent')}
					disabled={offset <= FIRST_OFFSET}
					onclick={() => step(-1)}>‹</button
				>
				<span class="name">{monthName}</span>
				<button
					type="button"
					class="cw-card-action"
					aria-label={t('Mois suivant')}
					disabled={offset >= LAST_OFFSET}
					onclick={() => step(1)}>›</button
				>
			</div>
			<div class="grid">
				{#each WEEKDAYS as name (name)}
					<span class="weekday text-label">{name}</span>
				{/each}
				{#each days as day (day.key)}
					{@const items = byDay.get(day.key) ?? []}
					<button
						type="button"
						class="cell"
						class:out={!day.inMonth}
						class:weekend={day.weekend}
						class:today={day.key === today}
						aria-pressed={day.key === selected}
						aria-label="{longDay(day.key)}, {countLabel(items.length)}"
						disabled={!day.inMonth}
						onclick={() => (picked = day.key)}
					>
						<span>{day.day}</span>
						<span class="dots" aria-hidden="true">
							{#each items.slice(0, 4) as item, i (i)}
								<span class="dot" style="--k:{colorOf(item.kind)}"></span>
							{/each}
						</span>
					</button>
				{/each}
			</div>
			<div class="picked" aria-live="polite">
				<p class="m-0 text-micro text-label">{longDay(selected)}</p>
				<ul class="m-0 list-none p-0">
					{#each byDay.get(selected) ?? [] as item, i (i)}
						<li class="entry" class:ready={item.ready} style="--k:{colorOf(item.kind)}" data-search>
							{item.title}
						</li>
					{:else}
						<li class="text-micro text-label">{t('Aucune sortie ce jour-là.')}</li>
					{/each}
				</ul>
			</div>
		</div>
	{:else}
		<ol class="days m-0 list-none p-0">
			{#each data.days as day (day.key)}
				<li class="day" class:today={day.today}>
					<div class="flex items-baseline justify-between gap-1 font-mono text-micro text-label">
						<span>{day.weekday}</span>
						<span class:text-acc={day.today} class="font-bold">{day.day}</span>
					</div>
					<div class="entries" use:fitDay={day}>
						<ul class="track m-0 list-none p-0">
							{#each day.items as item, i (i)}
								<li
									class="entry"
									class:ready={item.ready}
									style="--k:{colorOf(item.kind)}"
									data-search
								>
									<span class="cw-clip"><span>{item.title}</span></span>
								</li>
							{/each}
						</ul>
					</div>
				</li>
			{/each}
		</ol>
	{/if}
</Panel>

<style>
	/* Deux semaines glissantes : assez de place pour lire les titres, quelle que soit la carte. */
	.days {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		grid-auto-rows: minmax(0, 1fr);
		gap: 0.3rem;
	}
	.day {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-height: 3.2rem;
		padding: 0.2rem 0.35rem;
		overflow: hidden;
		border: 1px solid var(--color-line-soft);
		background: rgb(0 0 0 / 0.45);
	}
	.day.today {
		border-color: var(--acc);
		box-shadow: var(
			--no-glow,
			0 0 calc(0.5rem * var(--glow))
				color-mix(in srgb, var(--acc) min(100%, 25% * var(--glow)), transparent)
		);
	}
	/* La liste sort du flux : une case pleine ne doit pas agrandir la carte. */
	.entries {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	.track {
		position: absolute;
		inset: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
	.track:global(.roll) {
		animation: cw-roll var(--roll-time, 6s) ease-in-out infinite alternate;
	}
	.entry {
		padding-left: 0.3rem;
		border-left: 2px solid var(--k);
		color: var(--color-bright);
		font-size: 0.72rem;
		line-height: 1.25;
	}
	/* Tant qu'il y a de la place, le titre va à la ligne au lieu d'être coupé. */
	.entries:not(:global(.full)) .cw-clip {
		overflow: visible;
		white-space: normal;
		mask-image: none;
	}
	.entries:not(:global(.full)) .cw-clip > :global(span) {
		display: inline;
		padding-right: 0;
	}
	/* Déjà récupéré : plus discret que ce qui reste à venir. */
	.entry.ready {
		color: var(--color-label);
	}
	.legend {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.75rem;
		white-space: nowrap;
	}
	.kind {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
	}
	.legend:global(.compact) {
		gap: 0.4rem;
	}
	.legend:global(.compact) .label {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	/* Le mois : la grille des jours, puis les sorties du jour choisi, qui défilent si elles débordent. */
	.month {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.nav {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.8rem;
	}
	.nav .name {
		min-width: 9rem;
		color: var(--color-bright);
		font-size: 0.8rem;
		letter-spacing: 0.08em;
		text-align: center;
		text-transform: uppercase;
	}
	/* Les semaines se partagent la hauteur de la carte : le mois tient sans faire défiler la carte. */
	.grid {
		flex: 2 1 0;
		min-height: 0;
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		grid-template-rows: auto;
		grid-auto-rows: minmax(1.25rem, 1fr);
		gap: 0.15rem;
	}
	.weekday {
		font-size: 0.65rem;
		text-align: center;
	}
	.cell {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.1rem;
		min-height: 0;
		padding: 0;
		border: 1px solid transparent;
		background: transparent;
		color: var(--color-bright);
		font: inherit;
		font-size: 0.75rem;
		cursor: pointer;
	}
	.cell:hover:not(:disabled) {
		border-color: var(--color-line);
	}
	.cell.weekend {
		color: var(--sec);
	}
	.cell.out {
		color: var(--color-label);
		opacity: 0.45;
		cursor: default;
	}
	.cell.today {
		border-color: var(--acc);
		color: var(--acc);
		font-weight: 700;
	}
	.cell[aria-pressed='true'] {
		background: color-mix(in srgb, var(--acc) 18%, transparent);
	}
	.dots {
		display: flex;
		gap: 0.15rem;
		min-height: 0.3rem;
	}
	.dot {
		width: 0.3rem;
		height: 0.3rem;
		border-radius: 50%;
		background: var(--k);
	}
	.picked {
		flex: 1 1 0;
		min-height: 2.6rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--color-line-soft);
		overflow-y: auto;
	}
	.picked ul {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.picked .entry {
		font-size: 0.75rem;
	}
	@media (pointer: coarse) {
		.cell {
			min-height: 2.75rem;
		}
	}
	/* Sur téléphone, sept colonnes seraient illisibles. */
	@media (max-width: 1180px) {
		.days {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.day {
			min-height: 6rem;
		}
	}
</style>
