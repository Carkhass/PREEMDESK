<script>
	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();
</script>

<footer class="ticker">
	<h2 class="label m-0 font-mono text-[.7rem] font-bold tracking-[.14em] text-black">NET//FEED</h2>
	<div class="min-w-0 flex-1 overflow-hidden">
		{#if data && status !== 'down'}
			<div class="marquee font-mono text-[.72rem] text-label">
				{#each [0, 1] as copy (copy)}
					<ul class="m-0 flex list-none gap-12 p-0" aria-hidden={copy === 1}>
						{#each data.items as item (item)}
							<li class="flex items-center gap-2">
								<span class="diamond"></span>{item}
							</li>
						{/each}
					</ul>
				{/each}
			</div>
		{:else}
			<p class="m-0 px-4 font-mono text-[.72rem] text-label">HORS LIGNE · flux indisponible</p>
		{/if}
	</div>
</footer>

<style>
	.ticker {
		position: relative;
		z-index: 2;
		flex: none;
		display: flex;
		align-items: center;
		height: 2.4rem;
		overflow: hidden;
		border-top: 1px solid var(--color-line);
		background: rgb(0 0 0 / 0.92);
	}
	.label {
		flex: none;
		display: flex;
		align-items: center;
		height: 100%;
		padding: 0 1rem;
		background: var(--acc-fill);
	}
	.marquee {
		display: flex;
		gap: 3rem;
		width: max-content;
		white-space: nowrap;
		animation: marquee calc(45s * var(--ticker-pace, 1)) linear infinite;
	}
	.ticker:hover .marquee {
		animation-play-state: paused;
	}
	@keyframes marquee {
		to {
			transform: translateX(calc(-50% - 1.5rem));
		}
	}
	.diamond {
		flex: none;
		width: 0.4rem;
		height: 0.4rem;
		background: var(--acc);
		transform: rotate(45deg);
	}
</style>
