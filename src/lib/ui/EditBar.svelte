<script>
	import { fly } from 'svelte/transition';
	import { t } from '#lib/i18n/t.js';
	import { deskNumbers, deskOrder } from '#lib/widgets/desk-order.js';
	import { libraryGroups } from '#lib/widgets/edit.js';

	/**
	 * Barre du mode édition et tiroir latéral Bibliothèque :
	 * - Gauche : repère MODE ÉDITION + résolution et grille de cet écran (`1920×1080 · 86×39`).
	 * - Centre : DESKS, position de l'en-tête, actions d'écran (VIDER confirmé en 2 clics, OUBLIER).
	 * - Droite : bouton BIBLIOTHÈQUE (aligné au-dessus de son tiroir docké à droite), ANNULER, ENREGISTRER.
	 * Le tiroir Bibliothèque est docké (pas un popover) : il reste ouvert pendant qu'on déplace ou redimensionne les cartes.
	 * @type {{
	 *   library: { key: string, title: string, note: string, from?: string, category?: string, placed?: string[], here?: boolean, onadd: () => void }[],
	 *   services: { name: string, severity: string }[],
	 *   providers: { id: string, severity: string }[],
	 *   saving: boolean,
	 *   message: string,
	 *   onseverity: (kind: 'services' | 'providers', id: string, severity: string) => void,
	 *   oncancel: () => void,
	 *   onsave: () => void,
	 *   desks: { id: string, name: string, labels?: any }[],
	 *   current: number,
	 *   onselectdesk: (index: number) => void,
	 *   onadddesk: () => void,
	 *   onrenamedesk: (index: number, name: string) => void,
	 *   onmovedesk: (index: number, delta: -1 | 1) => void,
	 *   onremovedesk: (index: number) => void,
	 *   motionMs: number,
	 *   header?: { side: 'top' | 'bottom', onchoose: (side: 'top' | 'bottom') => void } | null,
	 *   screen?: {
	 *     label: string,
	 *     title?: string,
	 *     badge?: string,
	 *     actions: { label: string, onclick: () => void, pressed?: boolean, confirm?: boolean }[]
	 *   } | null,
	 *   borrowed?: boolean,
	 *   libraryOpen?: boolean,
	 *   query?: string,
	 *   history?: { canUndo: boolean, canRedo: boolean, onundo: () => void, onredo: () => void } | null
	 * }}
	 * `borrowed` : un desk en étiquettes, qui prend les cartes des autres desks ; la bibliothèque ne lui sert à rien.
	 * `libraryOpen` : tiroir Bibliothèque ouvert à droite (ouvert par défaut sur desktop à l'entrée en édition).
	 * `query` : la recherche dans la bibliothèque, par nom, description, source ou rubrique.
	 */
	let {
		library,
		services,
		providers,
		saving,
		message,
		onseverity,
		oncancel,
		onsave,
		desks,
		current,
		onselectdesk,
		onadddesk,
		onrenamedesk,
		onmovedesk,
		onremovedesk,
		motionMs,
		header = null,
		screen = null,
		borrowed = false,
		libraryOpen = $bindable(false),
		query = $bindable(''),
		history = null
	} = $props();

	// Passé sur un desk en étiquettes : le tiroir bibliothèque se replie.
	$effect(() => {
		if (borrowed) libraryOpen = false;
	});

	/** Le desk dont la suppression attend un second clic, sur le même bouton. @type {string | null} */
	let removing = $state(null);
	/** Afficher aussi les cartes déjà posées sur ce desk (masquées par défaut hors recherche). */
	let showPlaced = $state(false);
	/** Rubriques dépliées manuellement dans la bibliothèque (toutes repliées par défaut hors recherche). */
	let openGroups = $state(/** @type {Record<string, boolean>} */ ({}));
	const searching = $derived(query.trim().length > 0);
	/** L'action d'écran (ex. VIDER) qui attend un second clic de confirmation. @type {string | null} */
	let confirming = $state(null);
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let confirmTimer;

	/** @param {{ label: string, onclick: () => void, confirm?: boolean }} action */
	function runScreenAction(action) {
		if (!action.confirm) {
			action.onclick();
			return;
		}
		if (confirming === action.label) {
			clearTimeout(confirmTimer);
			confirming = null;
			action.onclick();
			return;
		}
		confirming = action.label;
		clearTimeout(confirmTimer);
		confirmTimer = setTimeout(() => {
			if (confirming === action.label) confirming = null;
		}, 4000);
	}

	const placedHereCount = $derived(library.filter((item) => item.here).length);
	const availableCount = $derived(library.length - placedHereCount);
	const visibleLibrary = $derived(
		searching || showPlaced ? library : library.filter((item) => !item.here)
	);
	const groups = $derived(libraryGroups(visibleLibrary, query));

	/** Regroupe les variantes multi-sources d'un même type pour n'afficher la description qu'une fois. @param {any[]} entries */
	function bundleEntries(entries) {
		/** @type {{ key: string, title: string, note: string, items: any[] }[]} */
		const out = [];
		/** @type {Map<string, number>} */
		const indexByType = new Map();
		for (const item of entries) {
			const groupKey = item.type ? `${item.type}::${item.note}` : item.key;
			const at = indexByType.get(groupKey);
			if (at !== undefined) out[at].items.push(item);
			else {
				indexByType.set(groupKey, out.length);
				out.push({ key: item.key, title: item.title, note: item.note, items: [item] });
			}
		}
		return out;
	}
	const order = $derived(deskOrder(desks));
	const numbers = $derived(deskNumbers(desks));
	const editableIndexes = $derived(
		desks.map((d, idx) => (!d.labels && idx > 0 ? idx : -1)).filter((idx) => idx !== -1)
	);

	const TABS = [
		{
			id: 'cards',
			get label() {
				return availableCount ? `${t('CARTES')} (${availableCount})` : t('CARTES');
			}
		},
		{
			id: 'severity',
			get label() {
				return t('GRAVITÉ');
			}
		}
	];
	/** Les gravités que l'on choisit, écrites en anglais dans le YAML, montrées dans la langue de l'interface. */
	const LEVELS = [
		{ id: 'critical', label: t('critique') },
		{ id: 'warning', label: t('avertissement') },
		{ id: 'info', label: t('info') }
	];
	/** @type {{ side: 'top' | 'bottom', label: string, aria: string }[]} */
	const SIDES = [
		{ side: 'top', label: t('HAUT'), aria: t('En-tête en haut') },
		{ side: 'bottom', label: t('BAS'), aria: t('En-tête en bas') }
	];
	let tab = $state('cards');
</script>

<div
	id="edit-bar"
	class="bar font-mono"
	role="region"
	aria-label={t('Mode édition')}
	transition:fly|global={{ y: -64, opacity: 1, duration: motionMs }}
>
	<div class="zone zone-left">
		<strong class="title">{t('MODE ÉDITION')}</strong>
		{#if screen}
			<span class="spec" title={screen.title ?? screen.label}>
				{screen.label}{#if screen.badge}<span class="spec-badge">{screen.badge}</span>{/if}
			</span>
		{/if}
	</div>

	<div class="zone zone-center">
		{#if desks.length > 1}
			<nav class="desk-tabs cw-chain" aria-label="Desks">
				{#each order as i (desks[i].id)}
					{@const desk = desks[i]}
					<button
						type="button"
						class="cmd desk-tab cw-chain-item"
						class:zero={!!desk.labels}
						aria-current={i === current ? 'page' : undefined}
						onclick={() => onselectdesk(i)}
					>
						{#if numbers[i] !== null}<span class="num">{numbers[i]}</span>{/if}{desk.name}
					</button>
				{/each}
			</nav>
		{/if}

		<div class="cw-chain">
			<button
				type="button"
				class="cmd cw-chain-item"
				popovertarget="edit-desks"
				title={t('Renommer, réordonner, supprimer, ajouter')}>DESKS</button
			>
		</div>

		{#if header}
			<!-- Le bord de l'écran où se pose l'en-tête, pour tous les desks. -->
			<div class="cw-chain" role="group" aria-label={t('Position de l’en-tête')}>
				<span class="cmd cw-chain-item legend" aria-hidden="true">{t('EN-TÊTE')}</span>
				{#each SIDES as { side, label, aria } (side)}
					<button
						type="button"
						class="cmd cw-chain-item"
						aria-pressed={header.side === side}
						aria-label={aria}
						onclick={() => header.onchoose(side)}>{label}</button
					>
				{/each}
			</div>
		{/if}

		{#if screen?.actions.length}
			<div class="cw-chain" role="group" aria-label={t('Disposition de cet écran')}>
				{#each screen.actions as action (action.label)}
					{@const armed = confirming === action.label}
					<button
						type="button"
						class="cmd cw-chain-item"
						class:confirm={armed}
						aria-pressed={action.pressed ?? undefined}
						onclick={() => runScreenAction(action)}
						>{armed ? `${action.label} ?` : action.label}</button
					>
				{/each}
			</div>
		{/if}
	</div>

	<div class="zone zone-right">
		{#if !borrowed}
			<div class="cw-chain">
				<button
					type="button"
					class="cmd cw-chain-item"
					data-coach="edit-library"
					aria-pressed={libraryOpen}
					aria-expanded={libraryOpen}
					aria-controls="edit-library"
					onclick={() => (libraryOpen = !libraryOpen)}
				>
					{t('BIBLIOTHÈQUE')}
					<span class="chev" aria-hidden="true">{libraryOpen ? '▸' : '◂'}</span>
				</button>
			</div>
		{/if}

		<div class="cw-chain">
			{#if history}
				<button
					type="button"
					class="cmd cw-chain-item"
					disabled={saving || !history.canUndo}
					title={t('Annuler (Ctrl+Z)')}
					aria-label={t('Annuler (Ctrl+Z)')}
					onclick={history.onundo}>↺</button
				>
				<button
					type="button"
					class="cmd cw-chain-item"
					disabled={saving || !history.canRedo}
					title={t('Rétablir (Ctrl+Y)')}
					aria-label={t('Rétablir (Ctrl+Y)')}
					onclick={history.onredo}>↻</button
				>
			{/if}
			<button type="button" class="cmd cw-chain-item" disabled={saving} onclick={oncancel}
				>{t('ANNULER')}</button
			>
			<button
				type="button"
				class="cmd save cw-chain-item"
				data-coach="edit-save"
				disabled={saving}
				onclick={onsave}
			>
				{saving ? t('ÉCRITURE…') : t('ENREGISTRER')}
			</button>
		</div>
	</div>
</div>

{#if message}
	<p class="toast font-mono" role="status" class:with-drawer={libraryOpen && !borrowed}>
		{message}
	</p>
{/if}

<div
	id="edit-desks"
	popover
	class="cw-panel desks-pop font-mono"
	role="dialog"
	aria-label="Desks"
	ontoggle={(e) => {
		if (e.newState === 'closed') removing = null;
	}}
>
	<div class="group">
		<strong class="title">DESKS</strong>
		<div class="close cw-chain">
			<button
				type="button"
				class="cmd cw-chain-item"
				popovertarget="edit-desks"
				popovertargetaction="hide">{t('FERMER')}</button
			>
		</div>
	</div>
	<div class="body">
		{#each order as i, displayPos (desks[i].id)}
			{@const desk = desks[i]}
			{@const pos = editableIndexes.indexOf(i)}
			<div class="row">
				<input
					class="grow-1"
					type="text"
					maxlength="24"
					value={desk.name}
					aria-label={t('Nom du desk {n}', { n: displayPos + 1 })}
					onchange={(e) => onrenamedesk(i, e.currentTarget.value)}
				/>
				{#if pos !== -1}
					<div class="cw-chain">
						<button
							type="button"
							class="cmd arrow cw-chain-item"
							disabled={pos === 0}
							aria-label={t('Monter {name}', { name: desk.name })}
							onclick={() => onmovedesk(i, -1)}>↑</button
						>
						<button
							type="button"
							class="cmd arrow cw-chain-item"
							disabled={pos === editableIndexes.length - 1}
							aria-label={t('Descendre {name}', { name: desk.name })}
							onclick={() => onmovedesk(i, 1)}>↓</button
						>
						<button
							type="button"
							class="cmd arrow cw-chain-item"
							class:confirm={removing === desk.id}
							aria-label={removing === desk.id
								? t('Confirmer la suppression de {name}', { name: desk.name })
								: t('Supprimer {name}', { name: desk.name })}
							onclick={() => {
								if (removing !== desk.id) removing = desk.id;
								else {
									removing = null;
									onremovedesk(i);
								}
							}}>{removing === desk.id ? t('OUI ?') : '✕'}</button
						>
					</div>
				{/if}
			</div>
		{/each}
		<p class="note">
			{editableIndexes.length <= 1
				? t(
						'La vue en étiquettes et le dernier desk restent fixes. Rien n’est enregistré avant de cliquer sur ENREGISTRER.'
					)
				: t(
						'La vue en étiquettes reste fixe en tête. Rien n’est enregistré avant de cliquer sur ENREGISTRER.'
					)}
		</p>
		<div class="cw-chain">
			<button type="button" class="cmd cw-chain-item" onclick={onadddesk}
				>{t('+ AJOUTER UN DESK')}</button
			>
		</div>
	</div>
</div>

{#if libraryOpen && !borrowed}
	<aside
		id="edit-library"
		class="cw-panel drawer font-mono"
		aria-label={t('Bibliothèque')}
		transition:fly|global={{ x: 40, opacity: 0, duration: Math.min(180, motionMs) }}
	>
		<div class="group">
			<div class="cw-chain" role="group" aria-label={t('Rubriques')}>
				{#each TABS as item (item.id)}
					<button
						type="button"
						class="cmd cw-chain-item"
						aria-pressed={tab === item.id}
						onclick={() => (tab = item.id)}>{item.label}</button
					>
				{/each}
			</div>
			<div class="close cw-chain">
				<button
					type="button"
					class="cmd cw-chain-item"
					aria-label={t('Fermer la bibliothèque')}
					onclick={() => (libraryOpen = false)}>✕</button
				>
			</div>
		</div>

		<div class="body">
			{#if tab === 'cards'}
				{#if library.length}
					<div class="lib-bar">
						<input
							class="find"
							type="search"
							placeholder={t('Chercher une carte…')}
							aria-label={t('Chercher une carte')}
							bind:value={query}
						/>
						{#if placedHereCount > 0 && !searching}
							<button
								type="button"
								class="cmd lib-toggle"
								aria-pressed={showPlaced}
								onclick={() => (showPlaced = !showPlaced)}
							>
								{showPlaced ? t('MASQUER POSÉES') : t('POSÉES ({n})', { n: placedHereCount })}
							</button>
						{/if}
					</div>
				{/if}
				{#if message}
					<p class="lib-msg" role="status">{message}</p>
				{/if}
				{#each groups as group (group.id)}
					{@const open = searching || !!openGroups[group.id]}
					{@const freeCount = group.entries.filter((entry) => !entry.here).length}
					<details
						class="cat-group"
						{open}
						ontoggle={(e) => {
							if (!searching) openGroups[group.id] = e.currentTarget.open;
						}}
					>
						<summary class="cat-head">
							<span class="cat-label">{group.label}</span>
							<span class="cat-count"
								>{freeCount < group.entries.length
									? `${freeCount}/${group.entries.length}`
									: group.entries.length}</span
							>
							<span class="cat-caret" aria-hidden="true">▾</span>
						</summary>
						<div class="cat-items">
							{#each bundleEntries(group.entries) as bundle (bundle.key)}
								{#if bundle.items.length === 1}
									{@const item = bundle.items[0]}
									<div class="row" class:here={item.here}>
										<span class="grow-1"
											><span class="name">{item.title}</span><span class="note">{item.note}</span
											>{#if item.from}<span class="from"
													>{t('alimentée par {sources}', { sources: item.from })}</span
												>{/if}{#if item.placed?.length}<span class="placed"
													>{t('présente sur : {desks}', { desks: item.placed.join(', ') })}</span
												>{/if}</span
										>
										<div class="cw-chain">
											<button
												type="button"
												class="cmd cw-chain-item"
												disabled={item.here}
												aria-label={item.here
													? t('{name} est déjà sur ce desk', { name: item.title })
													: t('Ajouter {name}', { name: item.title })}
												onclick={item.onadd}>{item.here ? t('POSÉE') : t('AJOUTER')}</button
											>
										</div>
									</div>
								{:else}
									<div class="card-bundle">
										<div class="bundle-head">
											<span class="name">{bundle.title}</span>
											<span class="note">{bundle.note}</span>
										</div>
										{#each bundle.items as item (item.key)}
											<div class="sub-row" class:here={item.here}>
												<span class="grow-1"
													><span class="from">{item.from || item.title}</span
													>{#if item.placed?.length}<span class="placed"
															>{t('présente sur : {desks}', {
																desks: item.placed.join(', ')
															})}</span
														>{/if}</span
												>
												<div class="cw-chain">
													<button
														type="button"
														class="cmd cw-chain-item"
														disabled={item.here}
														aria-label={item.here
															? t('{name} est déjà sur ce desk', { name: item.title })
															: t('Ajouter {name}', {
																	name: item.from ? `${item.title} (${item.from})` : item.title
																})}
														onclick={item.onadd}>{item.here ? t('POSÉE') : t('AJOUTER')}</button
													>
												</div>
											</div>
										{/each}
									</div>
								{/if}
							{/each}
						</div>
					</details>
				{:else}
					<p class="note">
						{searching
							? t('Aucune carte pour « {query} ».', { query: query.trim() })
							: availableCount === 0 && library.length
								? t('Toutes les cartes disponibles sont déjà sur ce desk.')
								: t('Toutes les cartes sont déjà sur le tableau de bord.')}
					</p>
				{/each}
			{:else}
				<p class="note">
					{t(
						'Critique ouvre le bandeau d’alerte, Avertissement s’affiche dans la carte Alertes, Info s’inscrit dans le journal.'
					)}
				</p>
				{#snippet choice(
					/** @type {string} */ label,
					/** @type {string} */ severity,
					/** @type {(value: string) => void} */ onchange
				)}
					<label class="row">
						<span class="name grow-1">{label}</span>
						<select value={severity} onchange={(e) => onchange(e.currentTarget.value)}>
							{#each LEVELS as level (level.id)}
								<option value={level.id}>{level.label}</option>
							{/each}
						</select>
					</label>
				{/snippet}
				<h3>SOURCES</h3>
				{#each providers as item (item.id)}
					{@render choice(item.id, item.severity, (value) =>
						onseverity('providers', item.id, value)
					)}
				{/each}
				<h3>SERVICES</h3>
				{#each services as item (item.name)}
					{@render choice(item.name, item.severity, (value) =>
						onseverity('services', item.name, value)
					)}
				{/each}
			{/if}
		</div>

		<p class="hint">
			{t('Glisser : déplacer · Bords : taille · L : verrouiller · Suppr : retirer')}
		</p>
	</aside>
{/if}

<style>
	.bar {
		position: fixed;
		inset: 0 0 auto;
		z-index: 25;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.35rem 0.55rem;
		min-height: 3.5rem;
		padding: 0.35rem 1rem;
		border-bottom: 1px solid var(--acc);
		background: rgb(4 4 8 / 0.96);
		backdrop-filter: blur(8px);
		font-size: 0.75rem;
	}
	.zone {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}
	.zone-right {
		margin-left: auto;
	}
	.title {
		color: var(--acc);
		letter-spacing: 0.16em;
		white-space: nowrap;
	}
	.spec {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.25rem 0.6rem;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.04);
		color: var(--color-bright);
		font-size: 0.7rem;
		letter-spacing: 0.06em;
		white-space: nowrap;
	}
	.spec-badge {
		padding: 0.05rem 0.35rem;
		background: color-mix(in srgb, var(--acc) 18%, transparent);
		color: var(--acc);
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.1em;
	}
	.chev {
		margin-left: 0.35rem;
		opacity: 0.8;
	}
	.toast {
		position: fixed;
		top: calc(var(--bar-h, 3.75rem) + 0.45rem);
		left: 50%;
		z-index: 24;
		max-width: min(46rem, calc(100vw - 2rem));
		margin: 0;
		padding: 0.32rem 0.85rem;
		border: 1px solid color-mix(in srgb, var(--acc) 45%, var(--color-line));
		background: rgb(8 8 12 / 0.9);
		color: var(--color-bright);
		font-size: 0.72rem;
		line-height: 1.3;
		text-align: center;
		transform: translateX(-50%);
		pointer-events: none;
	}
	.toast.with-drawer {
		left: calc((100vw - min(23.5rem, 100vw - 2rem)) / 2);
		max-width: min(42rem, calc(100vw - min(23.5rem, 100vw - 2rem) - 2rem));
	}
	.group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem;
	}
	/* La forme des desks de l'en-tête : sur fond noir, une chaîne de carte manquerait de présence. */
	.cmd {
		min-height: 2.1rem;
		padding-inline: 0.58rem;
		background: rgb(255 255 255 / 0.12);
		color: var(--color-bright);
		font-size: 0.7rem;
	}
	/* Le nom du groupe, dans la chaîne : il ne se clique pas. */
	.legend {
		background: rgb(255 255 255 / 0.05);
		color: var(--color-label);
		cursor: default;
	}
	.cmd:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.2);
		color: #fff;
	}
	.cmd:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.cmd:disabled:hover {
		color: var(--color-bright);
	}
	.cmd[aria-pressed='true'],
	.cmd[aria-pressed='true']:hover:not(:disabled),
	.cmd[aria-current='page'],
	.cmd[aria-current='page']:hover:not(:disabled),
	.save,
	.save:hover:not(:disabled) {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	.desk-tab {
		gap: 0.35rem;
	}
	.desk-tab.zero:not([aria-current='page']) {
		color: var(--sec);
	}
	.desk-tab .num {
		opacity: 0.65;
		font-size: 0.65rem;
	}
	.save:hover:not(:disabled) {
		filter: brightness(1.15);
	}
	.cmd.confirm,
	.cmd.confirm:hover:not(:disabled) {
		background: var(--color-red);
		color: #000;
		font-weight: 700;
	}
	@media (pointer: coarse) {
		.cmd {
			min-height: 44px;
		}
	}
	.desks-pop,
	.drawer {
		--edge-w: 1px;
		--edge-c: var(--acc);
		--card-bg: rgb(8 8 12 / 0.96);
		position: fixed;
		margin: 0;
		padding: 0.85rem;
		color: var(--color-ink);
		font-size: 0.8rem;
	}
	.desks-pop {
		inset: calc(var(--bar-h, 3.75rem) + 2.6rem) auto auto 50%;
		transform: translateX(-50%);
		width: min(26rem, calc(100vw - 2rem));
		max-height: calc(100dvh - var(--bar-h, 3.75rem) - 3.2rem);
		border: 0;
	}
	/* `.cw-panel` pose `display: flex`, qui écrasait le `display: none` natif d'un popover fermé. */
	.desks-pop:not(:popover-open) {
		display: none;
	}
	.desks-pop:popover-open {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.drawer {
		inset: calc(var(--bar-h, 3.75rem) + 0.5rem) 1rem 0.75rem auto;
		z-index: 24;
		/* Plus étroite qu'un panneau de réglages : le desk se réduit à sa gauche (voir fitSheet). */
		width: min(23.5rem, calc(100vw - 2rem));
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.close {
		margin-left: auto;
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding-right: 0.15rem;
	}
	.hint {
		flex: none;
		margin: 0;
		padding-top: 0.55rem;
		border-top: 1px solid var(--color-line);
		color: var(--color-label);
		font-size: 0.66rem;
		line-height: 1.35;
	}
	.cat-group {
		margin-top: 0.45rem;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.02);
	}
	.cat-group:first-of-type {
		margin-top: 0.25rem;
	}
	.cat-head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.52rem 0.65rem;
		list-style: none;
		cursor: pointer;
		user-select: none;
		color: var(--color-bright);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		transition:
			background 0.14s ease,
			color 0.14s ease;
	}
	.cat-head::-webkit-details-marker {
		display: none;
	}
	.cat-head:hover {
		background: rgb(255 255 255 / 0.04);
		color: var(--acc);
	}
	.cat-group[open] > .cat-head {
		color: var(--acc);
		border-bottom: 1px solid var(--color-line);
	}
	.cat-label {
		flex: 1;
		min-width: 0;
	}
	.cat-count {
		font-size: 0.66rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		color: var(--color-label);
	}
	.cat-caret {
		font-size: 0.75rem;
		color: var(--color-label);
		transition: transform 0.16s ease;
	}
	.cat-group[open] > .cat-head .cat-caret {
		transform: rotate(180deg);
		color: var(--acc);
	}
	.cat-items {
		padding: 0 0.55rem 0.2rem;
	}
	.cat-items > :first-child {
		border-top: 0;
	}
	.lib-bar {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin-bottom: 0.35rem;
	}
	.lib-bar .find {
		flex: 1 1 0;
		min-width: 0;
		margin-bottom: 0;
	}
	.lib-toggle {
		flex: none;
		padding: 0 0.5rem;
		font-size: 0.65rem;
		letter-spacing: 0.06em;
		white-space: nowrap;
	}
	.lib-toggle[aria-pressed='true'] {
		border: 1px solid var(--acc);
		color: var(--acc);
	}
	.lib-msg {
		margin: 0 0 0.45rem;
		padding: 0.4rem 0.55rem;
		border-left: 2px solid var(--acc);
		background: color-mix(in srgb, var(--acc) 10%, transparent);
		color: var(--color-bright);
		font-size: 0.7rem;
		line-height: 1.35;
	}
	.card-bundle {
		padding: 0.35rem 0 0.2rem;
		border-top: 1px solid var(--color-line);
	}
	.bundle-head {
		margin-bottom: 0.2rem;
	}
	.sub-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-height: 2.3rem;
		padding: 0.2rem 0 0.2rem 0.55rem;
		border-left: 2px solid var(--color-line-soft);
	}
	.sub-row.here .grow-1 {
		opacity: 0.45;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--hit);
		padding: 0.15rem 0;
		border-top: 1px solid var(--color-line);
	}
	.row.here .grow-1 {
		opacity: 0.45;
	}
	.grow-1 {
		flex: 1;
		min-width: 0;
	}
	.name {
		display: block;
		color: var(--color-bright);
		font-weight: 700;
	}
	.note {
		display: block;
		color: var(--color-label);
		font-size: 0.72rem;
	}
	.from {
		display: block;
		color: var(--color-ink);
		font-size: 0.72rem;
	}
	.placed {
		display: block;
		color: var(--color-green);
		font-size: 0.72rem;
	}
	.placed::before {
		content: '● ';
	}
	p.note {
		margin: 0 0 0.5rem;
	}
	.arrow {
		min-width: 2.6rem;
		justify-content: center;
		padding-inline: 0.6rem;
	}
	h3 {
		margin: 0.7rem 0 0.3rem;
		color: var(--acc);
		font-size: 0.72rem;
		letter-spacing: 0.16em;
	}
	/* Dans la liste qui défile, un cadre posé à l'extérieur du champ serait coupé à gauche. */
	input[type='text']:focus-visible,
	select:focus-visible {
		outline-offset: -2px;
	}
	.find {
		box-sizing: border-box;
		width: 100%;
		min-height: var(--hit);
		margin-bottom: 0.2rem;
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
	}
	.find:focus-visible {
		outline-offset: -2px;
	}
	input[type='text'] {
		min-height: var(--hit);
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	select {
		min-height: var(--hit);
		padding: 0 0.4rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
	}
</style>
