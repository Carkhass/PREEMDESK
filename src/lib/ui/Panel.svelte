<script>
	import { getContext } from 'svelte';
	import { locale, t } from '#lib/i18n/t.js';
	import { BARE_PANEL, CARD_SOURCE } from './panel-context.js';
	import SourceMenu from './SourceMenu.svelte';
	import { rootRem } from '#lib/fx/rem.js';
	import { TALL_GLITCH_PX } from '#lib/fx/glitch.js';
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
		 *   severity?: import('#lib/sources/common.js').Severity | null,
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
	const mutedDown = $derived(down && sourcing?.severity === 'info');
	const warnDown = $derived(down && sourcing?.severity === 'warning');
	/** La source du titre : celle des données, sinon, hors ligne, celle que la carte lit. */
	const named = $derived(source ?? (down ? (sourcing?.name ?? undefined) : undefined));
	/** Plusieurs sources réunies : leur nombre, le titre s'allongerait à chacune ; leurs noms au survol. */
	const count = $derived(sourcing?.name?.split(' + ').length ?? 0);
	const shown = $derived(
		named && count > 1 ? t({ one: '{n} source', other: '{n} sources' }, { n: count }) : named
	);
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

	/** Le nom et le reste du titre (« FLUX//ACCÈS »), chacun sur sa plaque hors du style classique. */
	const title = $derived.by(() => {
		const [name, ...rest] = (tag ?? label ?? '').split('//');
		return { name, rest: rest.join('//') };
	});
	/** Largeurs du titre et de l'heure du relevé : le trait de la carte s'ouvre pour eux. */
	let width = $state(0);
	let titleWidth = $state(0);
	let stateWidth = $state(0);
	/** Un titre plus long que la carte reste dedans, où il peut passer à la ligne (police mono : 0,6 em par signe). */
	const tooLong = $derived.by(() => {
		if (!width) return false;
		const signs = (tag ?? label ?? '').length + (shown?.length ?? 0) + (picker || ownMenu ? 2 : 0);
		return signs * 0.63 + 5.4 > width / rootRem();
	});
	/**
	 * Les commandes du titre (la roue crantée) le prolongent sur le trait quand elles y tiennent. Leur largeur est la
	 * somme des boutons : celle du bloc changerait une fois passé à la ligne, et ferait hésiter la carte.
	 * @type {HTMLElement | undefined}
	 */
	let actions = $state();
	let actionsBox = $state(0);
	const actionsWidth = $derived.by(() => {
		if (!actionsBox || !actions) return 0;
		const items = [...actions.children].filter((node) => !node.matches('[popover]'));
		return items.reduce((sum, node, i) => {
			const el = /** @type {HTMLElement} */ (node);
			const margin = i > 0 ? parseFloat(getComputedStyle(el).marginLeft) || 0 : 0;
			return sum + el.offsetWidth + (margin < 0 ? margin : 4);
		}, 0);
	});
	/** Hystérésis : évite toute oscillation quand le style en ligne modifie la largeur des boutons. */
	let online = $state(false);
	$effect(() => {
		if (!actionsWidth || titleWidth <= 1 || tooLong) {
			online = false;
			return;
		}
		const gap = (online ? 2.0 : 3.2) * rootRem();
		const fits = titleWidth + actionsWidth + gap < width;
		if (fits !== online) online = fits;
	});
	/** L'heure du dernier relevé, dans le trait du bas. Pas son âge : il faudrait un battement par seconde. */
	let mounted = $state(false);
	$effect(() => {
		mounted = true;
	});
	const readAt = $derived(mounted && tag && ready ? rhythm?.updatedAt() : null);

	/** Dernière hauteur connue : une panne ne doit pas réduire la carte, au contraire. */
	let height = $state(0);
	let keptHeight = $state(0);
	$effect(() => {
		if (ready && height) keptHeight = height;
	});
</script>

<section
	class="card cw-panel flex-1 {className}"
	bind:clientHeight={height}
	bind:clientWidth={width}
	style:min-height={down && keptHeight ? `${keptHeight}px` : undefined}
	style:--title-w={titleWidth > 1 ? `calc(${titleWidth}px + 0.4rem)` : '0px'}
	style:--tab-w={titleWidth > 1 ? `${titleWidth}px` : '0px'}
	style:--actions-w="{actionsWidth}px"
	style:--state-w="{stateWidth}px"
	class:glitch
	class:glitch-tall={height >= TALL_GLITCH_PX}
	class:cw-glitch-tall={height >= TALL_GLITCH_PX}
	class:too-long={tooLong}
	class:has-tab={!bare && !!tag && !tooLong}
	class:online
	class:flush={flush && ready}
	aria-label={tag ? undefined : label}
	aria-busy={status === 'loading'}
>
	{#if !ready || (bare ? bare.strip || tabs || aside || tagAction : tag)}
		<!-- Étiquette, commandes et onglets au même pas : 0,25 rem, qui fait 12 px visibles entre deux biseaux.
		     Seuls les onglets d’une chaîne s’emboîtent. La légende, poussée à droite, garde sa distance. -->
		<div class="head flex flex-wrap items-center">
			{#if bare?.strip}
				{@render bare.strip()}
				<!-- Sur téléphone, les vues de la carte suivent le menu des onglets, sous un nom court. -->
				{#if ready && tagMenu}<span class="views-phone">{@render tagMenu(true)}</span>{/if}
				{#if ready}{@render tagAction?.()}{/if}
			{:else if bare && ready}
				{#if tagMenu}<span class="views-phone">{@render tagMenu(true)}</span>{/if}
				{#if tagAction}<span class="actions">{@render tagAction()}</span>{/if}
			{:else if !bare || !ready}
				<!-- Sur une carte étroite, les commandes passent sous l'étiquette au lieu de sortir du cadre. -->
				<span class="flex flex-wrap items-center gap-1">
					<!-- Avec un menu de vues, l'étiquette laisse la place au menu sur téléphone, mais reste le
					     titre de la carte pour un lecteur d'écran. -->
					<h2
						class="title cw-tag"
						bind:offsetWidth={titleWidth}
						title={link ? undefined : rhythmText || undefined}
						onpointerenter={() => (peekedAt = Date.now())}
						class:linked={!!link}
						class:views-wide-sr={ready && !!tagMenu}
						style={down
							? mutedDown
								? '--tag-bg:var(--color-label);--tag-ink:var(--color-label)'
								: warnDown
									? '--tag-bg:var(--color-warn);--tag-ink:var(--color-warn)'
									: '--tag-bg:var(--color-red);--tag-ink:var(--color-red)'
							: tagColor
								? `--tag-bg:${tagColor};--tag-ink:${tagColor}`
								: undefined}
					>
						<span class="name"
							>{#if link}<a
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
									})}>{title.name}</a
								>{:else}{title.name}{/if}</span
						>{#if title.rest || shown}<span class="sep">{'//'}</span><span
								class="sub"
								title={count > 1 ? named : undefined}
								>{title.rest}{#if title.rest && shown}{'//'}{/if}{#if shown}{#if picker || ownMenu}<button
											bind:this={trigger}
											type="button"
											class="source-trigger"
											popovertarget="{menuId}-source"
											aria-label={sourceLabel ??
												t('Source : {source}. Changer de source', { source: named ?? '' })}
											>{shown.toUpperCase()}<span class="caret" aria-hidden="true">▾</span></button
										>{:else}{shown.toUpperCase()}{/if}{/if}</span
							>{/if}
					</h2>
					{#if rhythm?.show && ready}<span class="rhythm font-mono" title={rhythmText}
							>↻ {rhythmLabel(rhythm.seconds)}</span
						>{/if}
					{#if picker}
						<SourceMenu
							id="{menuId}-source"
							anchor={trigger}
							{picker}
							current={sourcing?.name ?? named ?? ''}
						/>
					{:else if ownMenu}
						{@render ownMenu(`${menuId}-source`, trigger)}
					{/if}
					{#if ready && tagMenu}<span class="views-phone">{@render tagMenu(false)}</span>{/if}
					{#if ready && tagAction}<span
							class="actions"
							bind:this={actions}
							bind:offsetWidth={actionsBox}>{@render tagAction()}</span
						>{/if}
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
			<span
				class="cw-dot"
				style={mutedDown
					? '--dot:var(--color-label)'
					: warnDown
						? '--dot:var(--color-warn)'
						: '--dot:var(--color-red)'}
			></span>
			<p
				class="m-0 font-mono text-data"
				class:text-bright={!mutedDown}
				class:text-label={mutedDown}
			>
				{t('HORS LIGNE')} <span class="text-label">· {t('source indisponible')}</span>
			</p>
		</div>
	{/if}
	{#if readAt}
		<span class="card-state font-mono" bind:offsetWidth={stateWidth}
			>{t('relevé {time}', { time: new Date(readAt).toLocaleTimeString(locale()) })}</span
		>
	{/if}
	<span class="bezel" aria-hidden="true">
		<span class="bezel-tr"></span>
		<span class="bezel-bl"></span>
	</span>
</section>

<style>
	.flush {
		padding: 0;
	}
	/* L'heure du relevé n'a sa place que dans un trait ouvert pour elle. */
	.card-state {
		display: none;
	}

	/*
	 * Titres posé, à cheval, gravé et onglet (`appearance.cardTitle`).
	 * Posé, gravé et onglet gardent exactement la taille de Classique (0 px perdu haut/bas) :
	 * `--over` élargit la boîte sur la gouttière pour ne jamais couper le texte sur le trait,
	 * tandis que `--line-top` et `--line-bottom` maintiennent le cadre aligné sur la case.
	 * Seul « à cheval » garde un léger retrait en haut (+0,25 rem) pour sa plaque qui dépasse.
	 */
	:global([data-card-title]) .card {
		--pad: 1rem;
		--over: 0.55rem;
		--line-top: var(--over);
		--line-bottom: var(--over);
		--hole-x: 0.7rem;
		--hole-title: 0px;
		--hole-state: calc(var(--state-w) + 0.8rem);
		margin-block: calc(-1 * var(--over));
		padding-block: calc(var(--pad) + var(--over));
	}
	:global([data-card-title='straddle']) .card.has-tab {
		--line-top: calc(var(--over) + 0.25rem);
		padding-top: calc(var(--pad) + var(--line-top) - 0.1rem);
	}
	:global([data-card-title='tab']) .card.has-tab {
		--tab-h: 1.3rem;
		--tab-top: calc(var(--over) - 0.4rem);
		--line-top: calc(var(--tab-top) + var(--tab-h));
		padding-top: calc(var(--line-top) + var(--pad) - 0.4rem);
	}
	:global([data-card-title]) .flush {
		padding-block: var(--line-top) var(--line-bottom);
	}
	@media (min-width: 1181px) and (max-height: 820px) {
		:global([data-card-title]) .card {
			--pad: 0.7rem;
		}
	}
	:global([data-card-title]) .card::before,
	:global([data-card-title]) .card::after {
		inset: var(--line-top) 0 var(--line-bottom);
	}
	:global([data-card-title]) .card::before {
		clip-path: polygon(
			evenodd,
			0 0,
			calc(100% - var(--cut)) 0,
			100% var(--cut),
			100% 100%,
			var(--cut) 100%,
			0 calc(100% - var(--cut)),
			0 0,
			var(--w) var(--w),
			calc(100% - var(--cut) - var(--d)) var(--w),
			calc(100% - var(--w)) calc(var(--cut) + var(--d)),
			calc(100% - var(--w)) calc(100% - var(--w)),
			calc(var(--cut) + var(--d)) calc(100% - var(--w)),
			var(--w) calc(100% - var(--cut) - var(--d)),
			var(--w) var(--w)
		);
		/* Deux trous dans un masque plein : le titre (ou la base de l'onglet), l'heure. */
		mask:
			linear-gradient(#000 0 0) var(--hole-x) 0 / var(--hole-title) 50% no-repeat,
			linear-gradient(#000 0 0) right 0.6rem bottom / var(--hole-state) 50% no-repeat,
			linear-gradient(#000 0 0);
		mask-composite: exclude;
	}
	:global([data-card-title]) .card:not(:has(> .card-state))::before {
		--hole-state: 0px;
	}
	:global([data-card-title]) .card::after {
		clip-path: polygon(
			0 0,
			calc(100% - var(--cut)) 0,
			100% var(--cut),
			100% 100%,
			var(--cut) 100%,
			0 calc(100% - var(--cut))
		);
		background:
			linear-gradient(160deg, rgb(255 255 255 / 0.07), transparent 45%), var(--card-bg, #000);
	}
	:global([data-card-title]) .card-state {
		position: absolute;
		right: 1rem;
		bottom: var(--line-bottom);
		display: flex;
		align-items: center;
		gap: 0.45rem;
		color: #a4a4a4;
		font-size: 0.62rem;
		line-height: 0.8rem;
		letter-spacing: 0.06em;
		white-space: nowrap;
		transform: translateY(50%);
		text-shadow:
			0 0 0.2rem #000,
			0 0 0.2rem #000;
		pointer-events: none;
	}
	/* Le repère lumineux, dans le prolongement du trait. */
	:global([data-card-title]) .card-state::before,
	:global([data-card-title='engraved']) .card:not(.too-long) .title::after {
		content: '';
		flex: none;
		width: 1.6rem;
		height: 2px;
		background: var(--acc);
	}

	/* Les deux plaques : le nom sur l'étiquette pleine, la source en creux. */
	:global([data-card-title]) .title {
		padding: 0;
		background: none;
		clip-path: none;
	}
	:global([data-card-title]) .sep {
		display: none;
	}
	:global([data-card-title]) .name,
	:global([data-card-title]) .sub {
		position: relative;
		isolation: isolate;
		display: inline-flex;
		align-items: center;
		min-height: var(--plate, var(--tag-h));
	}
	/* La coupe porte sur le fond, pas sur la plaque : elle rognerait la cible tactile. */
	:global([data-card-title]) .name::before,
	:global([data-card-title]) .sub::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
	}
	:global([data-card-title]) .name {
		padding: 0 0.8rem 0 0.55rem;
	}
	:global([data-card-title]) .name::before {
		background: var(--tag-bg, var(--acc-fill));
		clip-path: polygon(0 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
	}
	:global([data-card-title]) .sub {
		margin-left: -0.32rem;
		padding: 0 0.9rem;
		color: #fff;
		font-weight: 500;
	}
	:global([data-card-title]) .sub::before {
		background:
			linear-gradient(var(--tag-ink, var(--acc)) 0 0) bottom / 100% 2px no-repeat,
			#242424;
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
	}
	:global([data-card-title='straddle']) .card:not(.too-long) .title,
	:global([data-card-title='engraved']) .card:not(.too-long) .title {
		position: absolute;
		top: var(--line-top);
		left: 1.1rem;
		z-index: 1;
		margin: 0;
		white-space: nowrap;
		transform: translateY(-50%);
	}
	:global([data-card-title='straddle']) .card {
		--plate: 1.3rem;
	}
	:global([data-card-title='engraved']) .card:not(.too-long) {
		--hole-title: var(--title-w);
	}
	:global([data-card-title='engraved']) .card:not(.too-long) .title {
		color: var(--tag-ink, var(--acc));
		font-size: 0.9rem;
		letter-spacing: 0.1em;
		text-shadow:
			0 0 0.2rem #000,
			0 0 0.2rem #000;
	}
	:global([data-card-title='engraved']) .card:not(.too-long) .title::after {
		margin-left: 0.6rem;
		background: var(--tag-ink, var(--acc));
	}
	/* Sans plaques, le // sépare le nom de la source, comme dans l'étiquette classique. */
	:global([data-card-title='engraved']) .card:not(.too-long) .sep {
		display: inline;
	}
	:global([data-card-title='engraved']) .card:not(.too-long) .name,
	:global([data-card-title='engraved']) .card:not(.too-long) .sub {
		min-height: 1.1rem;
		margin: 0;
		padding: 0;
	}
	:global([data-card-title='engraved']) .card:not(.too-long) .name::before,
	:global([data-card-title='engraved']) .card:not(.too-long) .sub::before,
	:global([data-card-title='tab']) .card.has-tab .name::before,
	:global([data-card-title='tab']) .card.has-tab .sub::before {
		display: none;
	}

	/* Onglet : étiquette pleine couleur principale (texte noir), même hauteur et même haut qu'à cheval (-0,4 rem), biseau exact à 45°. */
	:global([data-card-title='tab']) .card.has-tab .title {
		position: absolute;
		top: var(--tab-top);
		left: 0;
		z-index: 2;
		isolation: isolate;
		min-height: 0;
		height: var(--tab-h);
		margin: 0;
		padding: 0 calc(var(--tab-h) + 0.45rem) 0 0.6rem;
		color: #000;
		font-size: 0.72rem;
		font-weight: 700;
		line-height: 1;
		letter-spacing: 0.11em;
		white-space: nowrap;
	}
	:global([data-card-title='tab']) .card.has-tab .title::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: var(--tag-bg, var(--acc-fill));
		clip-path: polygon(0 0, calc(100% - var(--tab-h)) 0, 100% 100%, 0 100%);
	}
	:global([data-card-title='tab']) .card.has-tab .title::before {
		display: none;
	}
	:global([data-card-title='tab']) .card.has-tab .sep {
		display: inline;
	}
	:global([data-card-title='tab']) .card.has-tab .name,
	:global([data-card-title='tab']) .card.has-tab .sub {
		min-height: 0;
		margin: 0;
		padding: 0;
		color: inherit;
		font-weight: inherit;
	}

	/* Double Bezel : filet interne discret + équerres d'accent sur les 2 chanfreins (1 à 4 px). */
	.bezel {
		display: none;
		position: absolute;
		inset: var(--line-top, 0px) 0 var(--line-bottom, 0px);
		pointer-events: none;
		z-index: 1;
	}
	:global([data-card-frame='bezel']) .bezel {
		display: block;
	}
	.bezel::before {
		--in: calc(var(--edge-w, 1px) + 3px);
		--icut: max(0px, calc(var(--cut) - var(--in) * 0.41421));
		content: '';
		position: absolute;
		inset: var(--in);
		background: rgb(255 255 255 / 0.08);
		clip-path: polygon(
			evenodd,
			0 0,
			calc(100% - var(--icut)) 0,
			100% var(--icut),
			100% 100%,
			var(--icut) 100%,
			0 calc(100% - var(--icut)),
			0 0,
			1px 1px,
			calc(100% - var(--icut) - 0.414px) 1px,
			calc(100% - 1px) calc(var(--icut) + 0.414px),
			calc(100% - 1px) calc(100% - 1px),
			calc(var(--icut) + 0.414px) calc(100% - 1px),
			1px calc(100% - var(--icut) - 0.414px),
			1px 1px
		);
	}
	.bezel-tr,
	.bezel-bl {
		--bw: calc(var(--edge-w, 1px) + 1px);
		--bd: calc(var(--bw) * 0.41421);
		position: absolute;
		width: 2.2rem;
		height: 2.2rem;
	}
	.bezel-tr {
		top: 0;
		right: 0;
		background: var(--acc);
		clip-path: polygon(
			0 0,
			calc(100% - var(--cut)) 0,
			100% var(--cut),
			100% 100%,
			calc(100% - var(--bw)) 100%,
			calc(100% - var(--bw)) calc(var(--cut) + var(--bd)),
			calc(100% - var(--cut) - var(--bd)) var(--bw),
			0 var(--bw)
		);
	}
	.bezel-bl {
		bottom: 0;
		left: 0;
		background: var(--sec);
		opacity: 0.88;
		clip-path: polygon(
			0 0,
			var(--bw) 0,
			var(--bw) calc(100% - var(--cut) - var(--bd)),
			calc(var(--cut) + var(--bd)) calc(100% - var(--bw)),
			100% calc(100% - var(--bw)),
			100% 100%,
			var(--cut) 100%,
			0 calc(100% - var(--cut))
		);
	}

	/*
	 * Les commandes suivent le titre sur le trait, au même biais : dessous, elles gardaient une ligne vide au-dessus
	 * du contenu. Au doigt, elles restent dans la carte, où leur cible fait 44 px.
	 */
	.actions {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem;
	}
	@media (pointer: fine) {
		:global([data-card-title='straddle']) .online .actions,
		:global([data-card-title='engraved']) .online .actions {
			position: absolute;
			top: var(--line-top);
			left: calc(1.1rem + var(--title-w) - 0.72rem);
			z-index: 1;
			flex-wrap: nowrap;
			transform: translateY(-50%);
		}
		:global([data-card-title='straddle']) .online .actions > :global(.cw-card-action),
		:global([data-card-title='engraved']) .online .actions > :global(.cw-card-action) {
			min-height: 1.3rem;
			--icon: 1rem;
		}
		/* Sur le trait, un fond plein : il se verrait au travers. */
		:global([data-card-title='straddle']) .online .actions > :global(.cw-card-action) {
			background: #242424;
		}
		:global([data-card-title='straddle'])
			.online
			.actions
			> :global(.cw-card-action:hover:not(:disabled)) {
			background: #3a3a3a;
		}
		/* L'état actif garde son accent : ces fonds passent devant celui de `cw-card-action`. */
		:global([data-card-title='straddle'])
			.online
			.actions
			> :global(.cw-card-action:is([aria-pressed='true'], [data-active])) {
			background: color-mix(in srgb, var(--acc) 24%, #14161c);
		}
		:global([data-card-title='straddle'])
			.online
			.actions
			> :global(.cw-card-action:is([aria-pressed='true'], [data-active]):hover:not(:disabled)) {
			background: color-mix(in srgb, var(--acc) 34%, #14161c);
		}
		/* Gravées : sans plaque, dans un trait ouvert pour elles tant qu'elles se voient. */
		:global([data-card-title='engraved']) .online .actions {
			left: calc(1.1rem + var(--title-w));
		}
		:global([data-card-title='engraved']) .online .actions > :global(.cw-card-action) {
			min-width: 2rem;
			padding: 0 0.4rem;
			background: none;
		}
		:global([data-card-title='straddle']) .online .actions > :global(.cw-card-action:focus-visible),
		:global([data-card-title='engraved'])
			.online
			.actions
			> :global(.cw-card-action:focus-visible) {
			outline-offset: -2px;
		}
		:global([data-card-title='engraved']) .online:is(:hover, :focus-within, :has(:popover-open)),
		:global([data-card-title='engraved'])
			.online:has(.actions > :global(:not(.gear, .detect, [popover]))) {
			--hole-title: calc(var(--title-w) + var(--actions-w) + 0.4rem);
		}
		/* Onglet : les commandes prennent la forme d'un bouton-onglet biseauté à 45° parallèle à l'onglet titre. */
		:global([data-card-title='tab']) .has-tab.online .actions {
			position: absolute;
			top: var(--tab-top);
			left: calc(var(--tab-w) - var(--tab-h) + 0.3rem);
			z-index: 2;
			height: var(--tab-h);
			flex-wrap: nowrap;
			gap: 0;
		}
		:global([data-card-title='tab']) .has-tab.online .actions > :global(.cw-card-action) {
			min-height: var(--tab-h);
			height: var(--tab-h);
			margin-left: calc(-1 * var(--tab-h) + 0.25rem);
			padding: 0 calc(var(--tab-h) + 0.15rem);
			--icon: 0.9rem;
			background:
				linear-gradient(var(--tag-ink, var(--acc)) 0 0) bottom / 100% 1.5px no-repeat,
				#242730;
			color: var(--color-bright);
			clip-path: polygon(0 0, calc(100% - var(--tab-h)) 0, 100% 100%, var(--tab-h) 100%);
			transition: color 0.12s;
		}
		:global([data-card-title='tab'])
			.has-tab.online
			.actions
			> :global(.cw-card-action:first-child) {
			margin-left: 0;
		}
		:global([data-card-title='tab'])
			.has-tab.online
			.actions
			> :global(.cw-card-action:hover:not(:disabled)) {
			background:
				linear-gradient(var(--tag-ink, var(--acc)) 0 0) bottom / 100% 2px no-repeat,
				#383d4c;
			color: #fff;
		}
		:global([data-card-title='tab'])
			.has-tab.online
			.actions
			> :global(.cw-card-action:is([aria-pressed='true'], [data-active])) {
			background:
				linear-gradient(var(--acc) 0 0) bottom / 100% 3px no-repeat,
				color-mix(in srgb, var(--acc) 24%, #14161c);
			color: color-mix(in srgb, var(--acc) 55%, #fff);
			box-shadow: none;
		}
		:global([data-card-title='tab'])
			.has-tab.online
			.actions
			> :global(.cw-card-action:is([aria-pressed='true'], [data-active]):hover:not(:disabled)) {
			background:
				linear-gradient(var(--acc) 0 0) bottom / 100% 3px no-repeat,
				color-mix(in srgb, var(--acc) 34%, #14161c);
			color: color-mix(in srgb, var(--acc) 55%, #fff);
		}
		:global([data-card-title='tab'])
			.has-tab.online
			.actions
			> :global(.cw-card-action:focus-visible) {
			outline-offset: -2px;
		}
	}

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
	:global([data-card-title='straddle']) .source-trigger:focus-visible,
	:global([data-card-title='engraved']) .source-trigger:focus-visible,
	:global([data-card-title='tab']) .source-trigger:focus-visible,
	:global([data-card-title='straddle']) .tag-link:focus-visible,
	:global([data-card-title='engraved']) .tag-link:focus-visible,
	:global([data-card-title='tab']) .tag-link:focus-visible {
		outline-offset: -1px;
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
		:global([data-card-title]) .tag-link::after,
		:global([data-card-title]) .source-trigger::after {
			inset: calc(50% - 22px) 0 auto;
			height: 44px;
		}
		/* Sur le trait, la cible part du haut de la carte, et le contenu commence sous elle. */
		:global([data-card-title='straddle'])
			.card:not(.too-long)
			:is(.tag-link, .source-trigger)::after,
		:global([data-card-title='engraved'])
			.card:not(.too-long)
			:is(.tag-link, .source-trigger)::after {
			top: calc(50% - var(--line-top));
		}
		:global([data-card-title='straddle'])
			.card:not(.too-long)
			.head:has(.tag-link, .source-trigger),
		:global([data-card-title='engraved'])
			.card:not(.too-long)
			.head:has(.tag-link, .source-trigger) {
			min-height: calc(44px - var(--pad) - var(--over));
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
	.glitch.glitch-tall {
		animation-name: cw-glitch-tall;
	}
</style>
