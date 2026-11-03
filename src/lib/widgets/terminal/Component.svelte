<script>
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();

	/** @type {Record<string, string>} */
	const KINDS = {
		cmd: 'var(--color-yellow)',
		ok: 'var(--color-green)',
		info: 'var(--color-cyan)',
		alert: '#ff5a5a',
		muted: 'var(--color-label)'
	};
</script>

<Panel tag="TERMINAL // LIVE" {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] text-label">{data.host}</span>
	{/snippet}

	<div class="log font-mono" role="log" aria-label="Journal des événements">
		{#each data.lines as line, i (`${line.ts}-${i}`)}
			<div class="truncate" data-search>
				<span class="text-label">{line.ts}</span>
				<span style="color:{KINDS[line.kind]}">{line.text}</span>
			</div>
		{/each}
		<div><span class="text-acc">{data.host}:~# </span><span class="cursor"></span></div>
	</div>
</Panel>

<style>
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
