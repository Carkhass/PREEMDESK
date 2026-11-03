<script>
	import { fitRange, polylinePoints } from '#lib/format.js';

	/** @type {{ values: unknown[], color: string }} */
	let { values, color } = $props();

	const points = $derived(polylinePoints(fitRange(values), 100));
</script>

<svg class="block h-5 w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
	<polygon points="0,100 {points} 100,100" fill={color} fill-opacity=".14" />
	<polyline
		{points}
		fill="none"
		stroke={color}
		stroke-width="1.5"
		vector-effect="non-scaling-stroke"
	/>
</svg>
