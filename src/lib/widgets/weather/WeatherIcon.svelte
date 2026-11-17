<script>
	/**
	 * Les icônes de la météo, en traits fins : une par famille de temps (voir `weatherKind`). La couleur
	 * dit la famille : le soleil à l'accent, l'eau à la seconde couleur du thème, l'orage en rouge.
	 * @type {{ kind: string, night?: boolean, size?: string, label?: string }}
	 */
	let { kind, night = false, size = '1.5rem', label } = $props();

	const tone = $derived(
		kind === 'storm'
			? 'var(--color-red)'
			: ['rain', 'drizzle', 'snow'].includes(kind)
				? 'var(--sec)'
				: kind === 'clear' || kind === 'partly'
					? 'var(--acc)'
					: 'var(--color-label)'
	);
</script>

<svg
	class="icon"
	viewBox="0 0 24 24"
	style="width:{size};height:{size};color:{tone}"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
>
	{#if kind === 'clear'}
		{#if night}
			<path d="M15.5 4.5a7.5 7.5 0 1 0 4 11.6A6.5 6.5 0 0 1 15.5 4.5z" />
		{:else}
			<circle cx="12" cy="12" r="4" />
			<path
				d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"
			/>
		{/if}
	{:else}
		{#if kind === 'partly'}
			{#if night}
				<path d="M9.5 3.5a5 5 0 1 0 5.6 6.6A4.3 4.3 0 0 1 9.5 3.5z" />
			{:else}
				<circle cx="8.5" cy="8.5" r="3" />
				<path d="M8.5 2.5v1.3M2.5 8.5h1.3M4.3 4.3l.9.9M12.7 4.3l-.9.9" />
			{/if}
		{/if}
		<!-- Le nuage, commun à toutes les familles couvertes. -->
		<path
			class="cloud"
			d="M7 17.5h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 7 17.5z"
			style={kind === 'partly' ? 'color:var(--color-bright)' : undefined}
		/>
		{#if kind === 'rain'}
			<path d="M9 19.5l-1 2.5M12.5 19.5l-1 2.5M16 19.5l-1 2.5" />
		{:else if kind === 'drizzle'}
			<path d="M9.5 20v1M13 20v1M16.5 20v1" />
		{:else if kind === 'snow'}
			<path d="M9 20.5h.01M12.5 21.5h.01M16 20.5h.01" class="dots" />
		{:else if kind === 'storm'}
			<path d="M12.5 17.5l-2 3h3l-1.5 3" />
		{:else if kind === 'fog'}
			<path d="M5 20h14M7 22.5h10" />
		{/if}
	{/if}
</svg>

<style>
	.icon {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.dots {
		stroke-width: 2.6;
	}
</style>
