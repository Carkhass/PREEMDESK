<script>
	import './layout.css';

	let { data, children } = $props();

	// La taille d'un pixel de l'écran, pour les barres crantées (`cw-seg`) : suit le zoom et le changement d'écran.
	$effect(() => {
		/** @type {MediaQueryList | undefined} */
		let query;
		const track = () => {
			document.documentElement.style.setProperty('--dppx', String(devicePixelRatio));
			query?.removeEventListener('change', track);
			query = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
			query.addEventListener('change', track);
		};
		track();
		return () => query?.removeEventListener('change', track);
	});
</script>

<svelte:head>
	<!-- Les styles de l'utilisateur, après ceux de Preemdesk : ils ont le dernier mot. -->
	{#if data.customCss}<link rel="stylesheet" href="/custom.css?v={data.customCss}" />{/if}
</svelte:head>

{@render children()}
