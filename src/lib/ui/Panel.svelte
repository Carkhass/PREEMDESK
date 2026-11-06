<script>
	import { getContext } from 'svelte';
	import { BARE_PANEL } from './panel-context.js';

	/**
	 * Cadre commun des widgets. Une source indisponible affiche un état hors ligne
	 * propre : le contenu n'est jamais rendu sans données.
	 * @type {{
	 *   tag?: string,
	 *   label?: string,
	 *   tagColor?: string,
	 *   status?: 'ok' | 'warn' | 'down' | 'loading',
	 *   hasData?: boolean,
	 *   flush?: boolean,
	 *   glitch?: boolean,
	 *   class?: string,
	 *   aside?: import('svelte').Snippet,
	 *   tabs?: import('svelte').Snippet,
	 *   tagAction?: import('svelte').Snippet,
	 *   tagMenu?: import('svelte').Snippet<[boolean]>,
	 *   children: import('svelte').Snippet
	 * }}
	 */
	let {
		tag,
		label,
		tagColor,
		status = 'ok',
		hasData = true,
		flush = false,
		glitch = false,
		class: className = '',
		aside,
		tabs,
		tagAction,
		tagMenu,
		children
	} = $props();

	/** Dans un onglet, celui-ci tient lieu de titre : pas d'étiquette, ni de rangée vide. */
	const bare = /** @type {{ strip?: import('svelte').Snippet } | undefined} */ (
		getContext(BARE_PANEL)
	);
	const ready = $derived(status !== 'down' && status !== 'loading' && hasData);
	const down = $derived(status === 'down' || (status !== 'loading' && !hasData));

	/** Dernière hauteur connue : une panne ne doit pas réduire la carte, au contraire. */
	let height = $state(0);
	let keptHeight = $state(0);
	$effect(() => {
		if (ready && height) keptHeight = height;
	});
</script>

<section
	class="cw-panel flex-1 {className}"
	bind:clientHeight={height}
	style={down && keptHeight ? `min-height:${keptHeight}px` : undefined}
	class:glitch
	class:!p-0={flush && ready}
	aria-label={tag ? undefined : label}
	aria-busy={status === 'loading'}
>
	{#if !ready || (bare ? bare.strip || tabs || aside : tag)}
		<div class="flex flex-wrap items-center gap-x-3">
			{#if bare?.strip}
				{@render bare.strip()}
				<!-- Sur téléphone, les vues de la carte suivent le menu des onglets, sous un nom court. -->
				{#if ready && tagMenu}<span class="views-phone">{@render tagMenu(true)}</span>{/if}
				{#if ready}{@render tagAction?.()}{/if}
			{:else if !bare || !ready}
				<span class="flex items-center gap-1">
					<!-- Avec un menu de vues, l'étiquette laisse la place au menu sur téléphone, mais reste le
					     titre de la carte pour un lecteur d'écran. -->
					<h2
						class="cw-tag"
						class:views-wide-sr={ready && !!tagMenu}
						style={down
							? '--tag-bg:var(--color-red)'
							: tagColor
								? `--tag-bg:${tagColor}`
								: undefined}
					>
						{tag ?? label}
					</h2>
					{#if ready && tagMenu}<span class="views-phone">{@render tagMenu(false)}</span>{/if}
					{#if ready}{@render tagAction?.()}{/if}
				</span>
			{/if}
			{@render tabs?.()}
			{#if ready && aside}<div class="ml-auto min-w-0">{@render aside()}</div>{/if}
		</div>
	{/if}

	{#if ready}
		<div class="panel-body">{@render children()}</div>
	{:else if status === 'loading'}
		<p class="cw-label m-0 py-2">Synchronisation…</p>
	{:else}
		<div class="flex items-center gap-2 py-2">
			<span class="cw-dot" style="--dot:var(--color-red)"></span>
			<p class="m-0 font-mono text-data text-bright">
				HORS LIGNE <span class="text-label">· source indisponible</span>
			</p>
		</div>
	{/if}
</section>

<style>
	.glitch {
		animation: cw-glitch 0.42s steps(1) 1;
	}
</style>
