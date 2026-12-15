<script>
	/**
	 * Hors ligne : un visage aux yeux en croix et à la bouche en zigzag, avec les franges rouge et cyan du logo.
	 * Décoratif, à la couleur du texte (`currentColor`) ; l'état est dit en toutes lettres à côté.
	 */
	const uid = $props.id();
</script>

<svg class="dead-face" viewBox="0 0 24 24" aria-hidden="true">
	<mask id="{uid}-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
		<rect width="24" height="24" fill="#fff" />
		<path
			d="M6.1 7.5L10.3 11.7M10.3 7.5L6.1 11.7M13.7 7.5L17.9 11.7M17.9 7.5L13.7 11.7M6.4 16.8L8.3 15.2L10.2 16.8L12 15.2L13.8 16.8L15.7 15.2L17.6 16.8"
			stroke="#000"
			stroke-width="2.1"
			stroke-linecap="square"
			fill="none"
		/>
	</mask>
	<circle cx="12" cy="12" r="10.6" fill="currentColor" mask="url(#{uid}-cut)" />
</svg>

<style>
	.dead-face {
		flex: none;
		display: inline-block;
		width: 1em;
		height: 1em;
		overflow: visible;
		/* Les franges du glitch du logo, réduites à un pixel. */
		filter: drop-shadow(1px 0 0 var(--color-red)) drop-shadow(-1px 0 0 var(--color-cyan));
	}
</style>
