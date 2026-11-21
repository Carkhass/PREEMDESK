<script>
	import './layout.css';

	let { data, children } = $props();
</script>

<svelte:head>
	<!-- Les styles de l'utilisateur, après ceux de Preemdesk : ils ont le dernier mot. -->
	{#if data.customCss}<link rel="stylesheet" href="/custom.css?v={data.customCss}" />{/if}
</svelte:head>

{@render children()}
