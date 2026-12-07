<script>
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }} */
	let { data, status } = $props();
</script>

<Panel tag={t('À VENIR')} {status} hasData={!!data}>
	<ul class="list m-0 list-none p-0">
		{#each data.items as item, i (i)}
			<li
				class="flex items-center gap-3 border-b border-line-soft py-1.5 last:border-b-0"
				data-search
			>
				<div class="w-11 flex-none text-center font-mono">
					<div class="text-[1.2rem] leading-tight text-acc">{item.day}</div>
					<div class="cw-label !text-micro">{item.month ?? data.month}</div>
				</div>
				<div class="min-w-0">
					<div class="[overflow-wrap:anywhere] text-bright">{item.title}</div>
					<div class="font-mono text-micro text-label">{item.source}</div>
				</div>
			</li>
		{/each}
	</ul>
</Panel>

<style>
	/* Une carte large et basse étale ses sorties en colonnes plutôt que d'en couper une ; étroite, une
	   colonne à sa largeur, le titre passe à la ligne. */
	.list {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(15rem, 100%), 1fr));
		grid-auto-rows: min-content;
		column-gap: 1.5rem;
		overflow-y: auto;
	}
</style>
