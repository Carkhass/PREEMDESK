<script>
	import { fitRange, polylinePoints } from '#lib/format.js';

	/** @type {{ values: unknown[], color: string, alert?: boolean }} */
	let { values, color, alert = false } = $props();

	const points = $derived(polylinePoints(fitRange(values), 100));
</script>

<svg
	class="block h-5 w-full"
	style="filter:drop-shadow(0 0 {alert ? '0.35rem' : '0.2rem'} color-mix(in srgb, {color} {alert
		? 100
		: 55}%, transparent))"
	viewBox="0 0 100 100"
	preserveAspectRatio="none"
	aria-hidden="true"
>
	<polygon points="0,100 {points} 100,100" fill={color} fill-opacity=".14" />
	<polyline
		{points}
		fill="none"
		stroke={color}
		stroke-width="1.5"
		vector-effect="non-scaling-stroke"
	/>
</svg>
