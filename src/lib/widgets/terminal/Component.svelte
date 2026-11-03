<script>
	import { applyAppearance } from '#lib/theme/apply.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { SOURCES, visibleLines } from './sources.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { hide?: string },
	 *   source?: 'live' | 'mock',
	 *   linkUp?: boolean
	 * }}
	 */
	let { data, status, options = {}, source, linkUp = true } = $props();

	const state = $derived(source === 'mock' ? 'DÉMO' : linkUp ? 'LIVE' : 'COUPÉ');

	const SHOWN_LINES = 60;
	const hidden = $derived((options.hide ?? '').split(',').filter(Boolean));
	const lines = $derived(
		data
			? visibleLines(
					/** @type {{ ts: string, kind: string, text: string }[]} */ (data.lines),
					options.hide ?? ''
				).slice(-SHOWN_LINES)
			: []
	);

	/**
	 * @param {string} id
	 * @param {boolean} shown
	 */
	function toggle(id, shown) {
		const next = shown ? hidden.filter((other) => other !== id) : [...hidden, id];
		applyAppearance(undefined, 'terminalHide', next.join(','));
	}

	/** @type {Record<string, string>} */
	const KINDS = {
		cmd: 'var(--color-yellow)',
		ok: 'var(--color-green)',
		info: 'var(--color-cyan)',
		alert: '#ff5a5a',
		muted: 'var(--color-label)'
	};
</script>

<Panel
	tag="TERMINAL // {state}"
	tagColor={state === 'COUPÉ' ? 'var(--color-red)' : undefined}
	{status}
	hasData={!!data}
>
	{#snippet tagAction()}
		<CardMenu
			id="terminal-sources"
			label="SOURCES"
			title="Sources affichées : {SOURCES.length - hidden.length} sur {SOURCES.length}"
		>
			{#each SOURCES as source (source.id)}
				<label class="source font-mono">
					<input
						type="checkbox"
						checked={!hidden.includes(source.id)}
						onchange={(e) => toggle(source.id, e.currentTarget.checked)}
					/>
					{source.label}
				</label>
			{/each}
		</CardMenu>
	{/snippet}

	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">{data.host}</span>
	{/snippet}

	<div class="log font-mono" role="log" aria-label="Journal des événements">
		{#each lines as line, i (`${line.ts}-${i}`)}
			<div class="truncate" data-search>
				<span class="text-label">{line.ts}</span>
				<span style="color:{KINDS[line.kind]}">{line.text}</span>
			</div>
		{/each}
		<div><span class="text-acc">{data.host}:~# </span><span class="cursor"></span></div>
	</div>
</Panel>

<style>
	.source {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--hit);
		padding: 0 0.6rem;
		font-size: 0.72rem;
		white-space: nowrap;
		cursor: pointer;
	}
	.source input {
		accent-color: var(--acc);
	}
	.log {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		overflow: hidden;
		font-size: 0.74rem;
		line-height: 1.55;
	}
	/* Sans ça, les lignes tronquées s'écrasent pour tenir dans la hauteur. */
	.log > * {
		flex: none;
	}
	.cursor {
		display: inline-block;
		width: 0.55rem;
		height: 1em;
		background: var(--acc);
		vertical-align: -2px;
		animation: blink 0.9s steps(1) infinite;
	}
	@keyframes blink {
		50% {
			opacity: 0;
		}
	}
	@media (max-width: 1180px) {
		.log {
			height: 16rem;
			flex: none;
		}
	}
</style>
