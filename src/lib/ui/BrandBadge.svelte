<script>
	import { FRAME, LETTERS, OFFSET, SKEW, SLICE, UNDERLINE } from '#lib/theme/brand.js';

	/**
	 * Le badge PREEMDESK, aux couleurs du thème : l'accent ou son dégradé (`--brand-a` à `--brand-c`),
	 * le contour décalé dans la couleur qui tranche (`--brand-edge`). Les mêmes formes que le fond logo.
	 */
	const uid = $props.id();
	const skew = `matrix(1 0 ${SKEW} 1 0 0)`;
	const SCANLINES = Array.from({ length: 23 }, (_, i) => -28 + i * 7);
</script>

<svg class="badge" viewBox="-70 -37 860 182" role="img" aria-label="Preemdesk">
	<defs>
		<linearGradient id="{uid}-fill" gradientUnits="userSpaceOnUse" x1="-67" y1="0" x2="778" y2="0">
			<stop offset="0" style="stop-color:var(--brand-a)" />
			<stop offset=".5" style="stop-color:var(--brand-b)" />
			<stop offset="1" style="stop-color:var(--brand-c)" />
		</linearGradient>
		<clipPath id="{uid}-frame"><path d={FRAME} /></clipPath>
		<clipPath id="{uid}-letters">
			<rect x="-80" y="-20" width="892" height={SLICE.top + 20} />
			<rect x="-80" y={SLICE.bottom} width="892" height="60" />
		</clipPath>
		<clipPath id="{uid}-slice">
			<rect x="-80" y={SLICE.top} width="892" height={SLICE.bottom - SLICE.top} />
		</clipPath>
	</defs>
	<path
		d={FRAME}
		fill="none"
		stroke-width="5"
		style="stroke:var(--brand-edge)"
		transform="translate({OFFSET} {OFFSET})"
	/>
	<path d={FRAME} fill="url(#{uid}-fill)" />
	<g clip-path="url(#{uid}-frame)" fill="#110e1f" opacity="0.13">
		{#each SCANLINES as y (y)}<rect x="-67" {y} width="845" height="2" />{/each}
	</g>
	{#each UNDERLINE as [x, y, w, h] (x)}
		<rect {x} {y} width={w} height={h} fill="#110e1f" opacity="0.85" />
	{/each}
	<g transform={skew} fill="#110e1f" fill-rule="evenodd">
		<g clip-path="url(#{uid}-letters)">
			{#each LETTERS as d (d)}<path {d} />{/each}
		</g>
		<g clip-path="url(#{uid}-slice)" transform="translate({SLICE.shift} 0)">
			{#each LETTERS as d (d)}<path {d} />{/each}
		</g>
	</g>
</svg>

<style>
	.badge {
		display: block;
		flex: none;
		width: auto;
		/* L'en-tête règle sa hauteur ; ailleurs, une taille de tag. */
		height: var(--badge-height, 2rem);
		overflow: visible;
	}
</style>
