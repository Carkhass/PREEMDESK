<script>
	import { getContext } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	import { BARE_PANEL, CARD_SOURCE } from './panel-context.js';
	import SourceMenu from './SourceMenu.svelte';
	import { rhythmLabel } from '#lib/widgets/refresh.js';

	/**
	 * Cadre commun des widgets. Une source indisponible affiche un état hors ligne
	 * propre : le contenu n'est jamais rendu sans données.
	 * @type {{
	 *   tag?: string,
	 *   source?: string,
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
	 *   sourceMenu?: import('svelte').Snippet<[string, HTMLElement | undefined]>,
	 *   sourceLabel?: string,
	 *   children: import('svelte').Snippet
	 * }}
	 */
	let {
		tag,
		source,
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
		sourceMenu,
		sourceLabel,
		children
	} = $props();

	/** Dans un onglet, celui-ci tient lieu de titre : pas d'étiquette, ni de rangée vide. */
	const bare = /** @type {{ strip?: import('svelte').Snippet } | undefined} */ (
		getContext(BARE_PANEL)
	);
	/** La source, après l'étiquette : un menu quand la carte peut en lire une autre. */
	const sourcing =
		/** @type {{
		 *   picker: import('./panel-context.js').SourcePicker | null,
		 *   link: { href: string, name: string } | null,
		 *   name?: string | null,
		 *   rhythm?: import('./panel-context.js').CardRhythm | null
		 * } | undefined} */ (getContext(CARD_SOURCE));
	/** Le rythme de la carte, dit au survol du titre : l'âge du relevé se lit au moment du survol. */
	const rhythm = $derived(sourcing?.rhythm ?? null);
	let peekedAt = $state(0);
	const rhythmText = $derived.by(() => {
		if (!rhythm) return '';
		const at = rhythm.updatedAt();
		const age = at && peekedAt ? Math.max(0, (peekedAt - at) / 1000) : null;
		const base = t('↻ toutes les {every}', { every: rhythmLabel(rhythm.seconds) });
		return age === null
			? base
			: `${base} · ${t('relevé il y a {age}', { age: rhythmLabel(Math.round(age)) })}`;
	});
	/** Ce qu'ouvre le titre : le service de la carte, même hors ligne, quand on veut aller voir. */
	const link = $derived(sourcing?.link ?? null);
	const ready = $derived(status !== 'down' && status !== 'loading' && hasData);
	const down = $derived(status === 'down' || (status !== 'loading' && !hasData));
	/** La source du titre : celle des données, sinon, hors ligne, celle que la carte lit. */
	const shown = $derived(source ?? (down ? (sourcing?.name ?? undefined) : undefined));
	/** Le menu de source reste ouvrable hors ligne : c'est là qu'on veut en lire une autre. */
	const picker = $derived(
		shown && (sourcing?.picker?.choices.length ?? 0) > 1 ? sourcing?.picker : null
	);
	/**
	 * Le menu propre à la carte, derrière le même nom après l'étiquette : les machines de Ressources.
	 * Il reçoit l'identifiant de son popover et le bouton d'où il s'ouvre.
	 */
	const ownMenu = $derived(!picker && ready && source ? sourceMenu : undefined);
	const menuId = $props.id();
	/** @type {HTMLElement | undefined} */
	let trigger = $state();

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
		<!-- Étiquette, commandes et onglets au même pas : 0,25 rem, qui fait 12 px visibles entre deux biseaux.
		     Seuls les onglets d’une chaîne s’emboîtent. La légende, poussée à droite, garde sa distance. -->
		<div class="head flex flex-wrap items-center">
			{#if bare?.strip}
				{@render bare.strip()}
				<!-- Sur téléphone, les vues de la carte suivent le menu des onglets, sous un nom court. -->
				{#if ready && tagMenu}<span class="views-phone">{@render tagMenu(true)}</span>{/if}
				{#if ready}{@render tagAction?.()}{/if}
			{:else if !bare || !ready}
				<!-- Sur une carte étroite, les commandes passent sous l'étiquette au lieu de sortir du cadre. -->
				<span class="flex flex-wrap items-center gap-1">
					<!-- Avec un menu de vues, l'étiquette laisse la place au menu sur téléphone, mais reste le
					     titre de la carte pour un lecteur d'écran. -->
					<h2
						class="cw-tag"
						title={link ? undefined : rhythmText || undefined}
						onpointerenter={() => (peekedAt = Date.now())}
						class:linked={!!link}
						class:views-wide-sr={ready && !!tagMenu}
						style={down
							? '--tag-bg:var(--color-red)'
							: tagColor
								? `--tag-bg:${tagColor}`
								: undefined}
					>
						{#if link}<a
								class="tag-link"
								href={link.href}
								target="_blank"
								rel="noopener noreferrer"
								title={rhythmText
									? `${t('Ouvrir {name}', { name: link.name })}\n${rhythmText}`
									: t('Ouvrir {name}', { name: link.name })}
								aria-label={t('{tag}, ouvrir {name} dans un nouvel onglet', {
									tag: tag ?? label ?? '',
									name: link.name
								})}>{tag ?? label}</a
							>{:else}{tag ?? label}{/if}{#if shown}
							{'//'}{#if picker || ownMenu}<button
									bind:this={trigger}
									type="button"
									class="source-trigger"
									popovertarget="{menuId}-source"
									aria-label={sourceLabel ??
										t('Source : {source}. Changer de source', { source: shown })}
									>{shown.toUpperCase()}<span class="caret" aria-hidden="true">▾</span></button
								>{:else}{shown.toUpperCase()}{/if}{/if}
					</h2>
					{#if rhythm?.show && ready}<span class="rhythm font-mono" title={rhythmText}
							>↻ {rhythmLabel(rhythm.seconds)}</span
						>{/if}
					{#if picker}
						<SourceMenu id="{menuId}-source" anchor={trigger} {picker} current={shown ?? ''} />
					{:else if ownMenu}
						{@render ownMenu(`${menuId}-source`, trigger)}
					{/if}
					{#if ready && tagMenu}<span class="views-phone">{@render tagMenu(false)}</span>{/if}
					{#if ready}{@render tagAction?.()}{/if}
				</span>
			{/if}
			{@render tabs?.()}
			<!-- Une cale, pas `margin-left: auto` : elle pousse la légende à droite sur la ligne de l'étiquette, et
			     reste au bout de cette ligne quand la légende passe dessous, alignée à gauche. -->
			{#if ready && aside}<span class="aside-push" aria-hidden="true"></span>
				<div class="min-w-0">{@render aside()}</div>{/if}
		</div>
	{/if}

	{#if picker?.error}<p class="source-error font-mono" role="alert">{picker.error}</p>{/if}
	{#if ready}
		<div class="panel-body">{@render children()}</div>
	{:else if status === 'loading'}
		<p class="cw-label m-0 py-2">{t('Synchronisation…')}</p>
	{:else}
		<div class="flex items-center gap-2 py-2">
			<span class="cw-dot" style="--dot:var(--color-red)"></span>
			<p class="m-0 font-mono text-data text-bright">
				{t('HORS LIGNE')} <span class="text-label">· {t('source indisponible')}</span>
			</p>
		</div>
	{/if}
</section>

<style>
	/* Le rythme de la carte, à côté de son titre si on veut le voir : discret, comme une légende. */
	.rhythm {
		color: var(--color-label);
		font-size: 0.62rem;
		letter-spacing: 0.06em;
		white-space: nowrap;
	}
	/* Le même écart partout dans l'en-tête, entre l'étiquette et ses commandes comme entre deux commandes. */
	.head {
		column-gap: 0.25rem;
	}
	.aside-push {
		flex: 1 0 0.25rem;
	}
	/* Le nom de la source se lit comme le reste de l'étiquette ; le triangle n'apparaît qu'au survol
	   de la carte, au clavier, ou toujours au doigt, faute de survol. */
	.source-trigger {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		letter-spacing: inherit;
		cursor: pointer;
	}
	.source-trigger:hover,
	.source-trigger:focus-visible {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.source-trigger:focus-visible {
		outline: 1px dashed currentColor;
		outline-offset: 2px;
	}
	/* Le titre est le raccourci vers le service : il se souligne au survol, et se cadre au clavier. */
	.tag-link {
		position: relative;
		color: inherit;
		text-decoration: none;
	}
	.tag-link:hover,
	.tag-link:focus-visible {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.tag-link:focus-visible {
		outline: 1px dashed currentColor;
		outline-offset: 2px;
	}
	/* Au doigt, 44 px de cible : comme les commandes, l'étiquette ne peint que la bande du milieu. */
	@media (pointer: coarse) {
		.linked {
			min-height: 44px;
			margin-block: calc((var(--band) - 44px) / 2);
			border-block: calc((44px - var(--band)) / 2) solid transparent;
			background-clip: padding-box;
		}
		.tag-link {
			display: inline-flex;
			align-items: center;
			align-self: stretch;
		}
		.tag-link::after,
		.source-trigger::after {
			content: '';
			position: absolute;
			inset: calc((var(--band) - 44px) / 2) 0;
		}
		/* Le nom de la source aussi : 17 px de texte, 44 px de cible. */
		.source-trigger {
			position: relative;
			align-self: stretch;
		}
	}
	.caret {
		opacity: 0;
		transition: opacity 0.15s;
	}
	:global(.cw-panel:hover) .caret,
	:global(.cw-panel:focus-within) .caret {
		opacity: 1;
	}
	@media (hover: none) {
		.caret {
			opacity: 1;
		}
	}
	.source-error {
		margin: 0;
		color: var(--color-red);
		font-size: 0.72rem;
	}
	.glitch {
		animation: cw-glitch 0.42s steps(1) 1;
	}
</style>
