<script>
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();

	/** @param {string} tone */
	const color = (tone) => (tone === 'sec' ? 'var(--sec)' : 'var(--acc)');
</script>

<Panel tag="FLUX // ENTRANT" {status} hasData={!!data}>
	{#snippet aside()}
		<span class="hidden truncate font-mono text-[.7rem] text-label min-[1400px]:inline"
			>{data.routes}</span
		>
	{/snippet}

	<div class="stage">
		<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
			{#each data.links as link, i (i)}
				<line
					x1={link.x1}
					y1={link.y1}
					x2={link.x2}
					y2={link.y2}
					stroke={color(link.tone)}
					stroke-width="1.5"
					stroke-opacity={link.soft ? 0.55 : 1}
					stroke-dasharray={link.dashed ? '6 5' : undefined}
					vector-effect="non-scaling-stroke"
				/>
			{/each}
		</svg>

		{#each data.packets as p, i (i)}
			<span
				class="packet"
				aria-hidden="true"
				style="--x1:{p.x1}cqw;--y1:{p.y1}cqh;--x2:{p.x2}cqw;--y2:{p.y2}cqh;--pc:{color(
					p.tone
				)};animation-duration:{p.duration}s;animation-delay:{p.delay}s"
			></span>
		{/each}

		{#each data.nodes as node (node.name)}
			<div
				class="node"
				style="left:{node.x}%;top:{node.y}%;{node.tone ? `border-color:${color(node.tone)}` : ''}"
			>
				<div class="cw-label">{node.label}</div>
				<div class="font-bold text-bright">{node.name}</div>
			</div>
		{/each}

		{#each data.guests as guest (guest.id)}
			<div class="node guest" style="left:{guest.x}%;top:{guest.y}%">
				<span class="font-mono text-[.7rem] text-acc">{guest.id}</span>
				<span class="font-semibold text-bright">{guest.name}</span>
				<span class="font-mono text-micro text-label">{guest.ip}</span>
			</div>
		{/each}
	</div>
</Panel>

<style>
	.stage {
		position: relative;
		flex: 1;
		min-height: 9rem;
		container-type: size;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.packet {
		position: absolute;
		top: 0;
		left: 0;
		width: 0.5rem;
		height: 0.5rem;
		margin: -0.25rem 0 0 -0.25rem;
		background: var(--pc);
		box-shadow: 0 0 8px var(--pc);
		opacity: 0;
		animation: packet linear infinite;
	}
	@keyframes packet {
		0% {
			transform: translate(var(--x1), var(--y1));
			opacity: 0;
		}
		10%,
		90% {
			opacity: 1;
		}
		100% {
			transform: translate(var(--x2), var(--y2));
			opacity: 0;
		}
	}
	.node {
		line-height: 1.15;
		position: absolute;
		z-index: 2;
		padding: 0.45rem 0.7rem;
		border: 1px solid var(--color-line);
		background: #000;
		text-align: center;
		white-space: nowrap;
		transform: translate(-50%, -50%);
	}
	.guest {
		min-width: 9rem;
		padding-block: 0;
		font-size: 0.8rem;
		line-height: 1.2;
		text-align: left;
	}
</style>
