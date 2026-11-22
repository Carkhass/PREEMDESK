<script>
	import { combineBars, formatRate, overallAvailability } from '#lib/history/uptime.js';
	import UptimeBars from './UptimeBars.svelte';
	import { EVENT_WORDS, eventTime, lasted } from './history-format.js';

	/**
	 * L'historique en grand : la disponibilité de chaque tuile et invité, la pire d'abord, et le journal
	 * des alertes, sur 24 h, 7 jours, 30 jours ou un an. Une fenêtre posée sur la page, comme le
	 * navigateur intégré ; Échap ou FERMER la referme.
	 * @type {{ onclose: () => void }}
	 */
	let { onclose } = $props();

	const RANGES = /** @type {const} */ ([
		['24h', '24 H'],
		['7d', '7 J'],
		['30d', '30 J'],
		['1y', '1 AN']
	]);
	let range = $state(/** @type {string} */ ('24h'));
	/** @type {any} */
	let history = $state(null);
	let problem = $state('');
	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();

	$effect(() => {
		dialog?.showModal();
	});
	$effect(() => {
		const wanted = range;
		const controller = new AbortController();
		problem = '';
		fetch(`/api/history?range=${wanted}`, { signal: controller.signal })
			.then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
			.then((value) => (history = value))
			.catch((error) => {
				if (!controller.signal.aborted) problem = `historique illisible (${error})`;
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
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	class="history"
	aria-label="Historique des alertes et de la disponibilité"
	{onclose}
	onclick={(event) => {
		// Un clic sur le voile, hors de la fenêtre, la referme.
		if (event.target === dialog) dialog?.close();
	}}
>
	<div class="bar">
		<span class="cw-tag">HISTORIQUE // DISPONIBILITÉ</span>
		<div class="ranges" role="group" aria-label="Durée">
			{#each RANGES as [id, text] (id)}
				<button
					type="button"
					class="cw-card-action"
					aria-pressed={range === id}
					onclick={() => (range = id)}>{text}</button
				>
			{/each}
		</div>
		<!-- svelte-ignore a11y_autofocus -->
		<button type="button" class="cw-card-action close" autofocus onclick={() => dialog?.close()}
			>FERMER</button
		>
	</div>

	{#if problem}
		<p class="m-0 p-4 font-mono text-data cw-alert-text">{problem}</p>
	{:else if !history}
		<p class="m-0 p-4 font-mono text-data text-label">Lecture de l’historique…</p>
	{:else}
		<div class="body">
			<section class="uptime" aria-label="Disponibilité">
				<div class="overall">
					<span class="rate font-mono">{formatRate(overall)}</span>
					<span class="font-mono text-micro text-label"
						>DISPONIBILITÉ MOYENNE · {label}{history.maintenance.length
							? ` · MAINTENANCE EN COURS : ${history.maintenance.join(', ')}`
							: ''}</span
					>
				</div>
				<div class="all">
					<UptimeBars bars={combineBars(items)} label="Tout ce qui est surveillé, sur {label}" />
				</div>
				<ul class="items m-0 list-none p-0">
					{#each items as item (item.id)}
						<li class="item">
							<span class="name">
								<span class="truncate">{item.name}</span>
								<span class="font-mono text-micro text-label"
									>{item.kind === 'guest' ? 'INVITÉ' : 'SERVICE'}</span
								>
							</span>
							<UptimeBars bars={item.bars} label="{item.name}, sur {label}" />
							<span
								class="font-mono text-data"
								class:cw-alert-text={item.availability !== null && item.availability < 99}
								>{formatRate(item.availability)}</span
							>
						</li>
					{:else}
						<li class="font-mono text-data text-label">Rien de surveillé pour l’instant.</li>
					{/each}
				</ul>
				<p class="legend m-0 font-mono text-micro text-label">
					<span class="key up"></span>en marche <span class="key warn"></span>dégradé
					<span class="key down"></span>en panne <span class="key maint"></span>maintenance
					<span class="key none"></span>non relevé · la maintenance ne compte pas
				</p>
			</section>

			<section class="log" aria-label="Journal des alertes">
				<h3 class="m-0 font-mono text-micro text-label">
					JOURNAL · {history.events.length} ÉVÉNEMENT{history.events.length > 1 ? 'S' : ''}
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
										>{event.durationMs ? `après ${lasted(event.durationMs)}` : event.meta}</span
									>
								{/if}
							</span>
						</li>
					{:else}
						<li class="font-mono text-data text-label">Aucune alerte sur {label}.</li>
					{/each}
				</ol>
			</section>
		</div>
	{/if}
</dialog>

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
	.all {
		height: 1.6rem;
		margin: 0.5rem 0 1rem;
	}
	.item {
		display: grid;
		grid-template-columns: minmax(8rem, 12rem) minmax(0, 1fr) 5.5rem;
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
		.item > :global(.bars) {
			grid-column: 1 / -1;
			grid-row: 2;
		}
	}
</style>
