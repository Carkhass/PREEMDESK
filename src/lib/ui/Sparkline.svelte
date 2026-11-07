<script>
	import { sparkPoints } from '#lib/format.js';

	/** @type {{ values: unknown[], color: string, alert?: boolean }} */
	let { values, color, alert = false } = $props();

	const points = $derived(sparkPoints(values, 100));
</script>

<svg
	class="block h-5 w-full"
	style="filter:var(--no-glow, drop-shadow(0 0 calc({alert
		? '0.35rem'
		: '0.2rem'} * var(--glow)) color-mix(in srgb, {color} min(100%, {alert
		? 100
		: 55}% * var(--glow)), transparent)))"
	viewBox="0 0 100 100"
	preserveAspectRatio="none"
	aria-hidden="true"
>
	<polygon points={points.area} fill={color} fill-opacity=".14" />
	<polyline
		points={points.line}
		fill="none"
		stroke={color}
		stroke-width="1.5"
		vector-effect="non-scaling-stroke"
	/>
</svg>
