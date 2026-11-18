<script>
	import { fly } from 'svelte/transition';
	import { libraryGroups } from '#lib/widgets/edit.js';

	/**
	 * Barre du mode édition : disposition de cet écran, colonnes repères, bibliothèque, enregistrement.
	 * @type {{
	 *   library: { key: string, title: string, note: string, category?: string, onadd: () => void }[],
	 *   mobile: { type: string, title: string }[],
	 *   services: { name: string, severity: string }[],
	 *   providers: { id: string, severity: string }[],
	 *   saving: boolean,
	 *   message: string,
	 *   onmobile: (type: string, delta: -1 | 1) => void,
	 *   onseverity: (kind: 'services' | 'providers', id: string, severity: string) => void,
	 *   oncancel: () => void,
	 *   onsave: () => void,
	 *   desks: { id: string, name: string }[],
	 *   onadddesk: () => void,
	 *   onrenamedesk: (index: number, name: string) => void,
	 *   onmovedesk: (index: number, delta: -1 | 1) => void,
	 *   onremovedesk: (index: number) => void,
	 *   motionMs: number,
	 *   header?: { side: 'top' | 'bottom', onchoose: (side: 'top' | 'bottom') => void } | null,
	 *   guides?: { count: number, onchoose: (count: number) => void, onequalize: () => void } | null,
	 *   screen?: { label: string, actions: { label: string, onclick: () => void, pressed?: boolean }[] } | null
	 * }}
	 */
	let {
		library,
		mobile,
		services,
		providers,
		saving,
		message,
		onmobile,
		onseverity,
		oncancel,
		onsave,
		desks,
		onadddesk,
		onrenamedesk,
		onmovedesk,
		onremovedesk,
		motionMs,
		guides = null,
		header = null,
		screen = null
	} = $props();

	/** La recherche dans la bibliothèque : par nom, description ou rubrique. */
	let query = $state('');
	const groups = $derived(libraryGroups(library, query));

	const TABS = [
		{ id: 'cards', label: 'CARTES' },
		{ id: 'mobile', label: 'ORDRE MOBILE' },
		{ id: 'severity', label: 'GRAVITÉ' }
	];
	/** Les gravités que l'on choisit, écrites en anglais dans le YAML, montrées en français. */
	const LEVELS = [
		{ id: 'critical', label: 'critique' },
		{ id: 'warning', label: 'alerte' },
		{ id: 'info', label: 'info' }
	];
	/** @type {{ side: 'top' | 'bottom', label: string }[]} */
	const SIDES = [
		{ side: 'top', label: 'HAUT' },
		{ side: 'bottom', label: 'BAS' }
	];
	let tab = $state('cards');
</script>

<div
	id="edit-bar"
	class="bar font-mono"
	role="region"
	aria-label="Mode édition"
	transition:fly|global={{ y: -64, opacity: 1, duration: motionMs }}
>
	<strong class="title">MODE ÉDITION</strong>

	<div class="cw-chain">
		<button type="button" class="cmd cw-chain-item" popovertarget="edit-desks">DESKS</button>
	</div>

	{#if screen}
		<!-- La disposition de cet écran : chaque taille d'écran peut avoir la sienne. -->
		<div class="cw-chain" role="group" aria-label="Disposition de cet écran">
			<span class="cmd cw-chain-item legend">{screen.label}</span>
			{#each screen.actions as action (action.label)}
				<button
					type="button"
					class="cmd cw-chain-item"
					aria-pressed={action.pressed ?? undefined}
					onclick={action.onclick}>{action.label}</button
				>
			{/each}
		</div>
	{/if}

	{#if guides}
		<!-- Plateau : des colonnes repères, où les bords des cartes s'aimantent ; les cartes restent libres. -->
		<div class="cw-chain" role="group" aria-label="Colonnes repères">
			<span class="cmd cw-chain-item legend" aria-hidden="true">COLONNES</span>
			{#each [1, 2, 3, 4, 5] as count (count)}
				<button
					type="button"
					class="cmd cw-chain-item"
					aria-pressed={guides.count === count}
					aria-label="{count} colonne{count > 1 ? 's' : ''} repère{count > 1 ? 's' : ''}"
					onclick={() => guides.onchoose(count)}>{count}</button
				>
			{/each}
			<button type="button" class="cmd cw-chain-item" onclick={guides.onequalize}>ÉGALISER</button>
		</div>
	{/if}

	{#if header}
		<!-- Le bord de l'écran où se pose l'en-tête, pour tous les desks. -->
		<div class="cw-chain" role="group" aria-label="Place de l'en-tête">
			<span class="cmd cw-chain-item legend" aria-hidden="true">EN-TÊTE</span>
			{#each SIDES as { side, label } (side)}
				<button
					type="button"
					class="cmd cw-chain-item"
					aria-pressed={header.side === side}
					aria-label="En-tête en {label.toLowerCase()}"
					onclick={() => header.onchoose(side)}>{label}</button
				>
			{/each}
		</div>
	{/if}

	<div class="cw-chain">
		<button type="button" class="cmd cw-chain-item" popovertarget="edit-library"
			>BIBLIOTHÈQUE</button
		>
	</div>

	<p class="message" role="status">{message}</p>

	<div class="cw-chain">
		<button type="button" class="cmd cw-chain-item" disabled={saving} onclick={oncancel}
			>ANNULER</button
		>
		<button type="button" class="cmd save cw-chain-item" disabled={saving} onclick={onsave}>
			{saving ? 'ÉCRITURE…' : 'ENREGISTRER'}
		</button>
	</div>
</div>

<div id="edit-desks" popover class="library font-mono" role="dialog" aria-label="Desks">
	<div class="group">
		<strong class="title">DESKS</strong>
		<div class="close cw-chain">
			<button
				type="button"
				class="cmd cw-chain-item"
				popovertarget="edit-desks"
				popovertargetaction="hide">FERMER</button
			>
		</div>
	</div>
	<div class="body">
		{#each desks as desk, i (desk.id)}
			<div class="row">
				<input
					class="grow-1"
					type="text"
					maxlength="24"
					value={desk.name}
					aria-label="Nom du desk {i + 1}"
					onchange={(e) => onrenamedesk(i, e.currentTarget.value)}
				/>
				{#if i > 0}
					<div class="cw-chain">
						<button
							type="button"
							class="cmd arrow cw-chain-item"
							disabled={i === 1}
							aria-label="Avancer {desk.name}"
							onclick={() => onmovedesk(i, -1)}>↑</button
						>
						<button
							type="button"
							class="cmd arrow cw-chain-item"
							disabled={i === desks.length - 1}
							aria-label="Reculer {desk.name}"
							onclick={() => onmovedesk(i, 1)}>↓</button
						>
						<button
							type="button"
							class="cmd arrow cw-chain-item"
							aria-label="Supprimer {desk.name}"
							onclick={() => onremovedesk(i)}>✕</button
						>
					</div>
				{/if}
			</div>
		{/each}
		<p class="note">
			Le premier desk reste en tête. Annuler rétablit tout : rien n'est écrit avant ENREGISTRER.
		</p>
		<div class="cw-chain">
			<button type="button" class="cmd cw-chain-item" onclick={onadddesk}>+ AJOUTER UN DESK</button>
		</div>
	</div>
</div>

<div id="edit-library" popover class="library font-mono" role="dialog" aria-label="Bibliothèque">
	<div class="group">
		<div class="cw-chain" role="group" aria-label="Rubriques">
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
				popovertarget="edit-library"
				popovertargetaction="hide">FERMER</button
			>
		</div>
	</div>

	<div class="body">
		{#if tab === 'cards'}
			{#if library.length}
				<input
					class="find"
					type="search"
					placeholder="Chercher une carte…"
					aria-label="Chercher une carte"
					bind:value={query}
				/>
			{/if}
			{#each groups as group (group.id)}
				<h3>{group.label}</h3>
				{#each group.entries as item (item.key)}
					<div class="row">
						<span class="grow-1"
							><span class="name">{item.title}</span><span class="note">{item.note}</span></span
						>
						<div class="cw-chain">
							<button
								type="button"
								class="cmd cw-chain-item"
								aria-label="Ajouter {item.title}"
								onclick={item.onadd}>AJOUTER</button
							>
						</div>
					</div>
				{/each}
			{:else}
				<p class="note">
					{library.length
						? `Aucune carte pour « ${query.trim()} ».`
						: 'Toutes les cartes sont déjà sur le tableau.'}
				</p>
			{/each}
		{:else if tab === 'mobile'}
			<p class="note">Ordre d'empilement sous 1180 px de large.</p>
			{#each mobile as item, i (item.type)}
				<div class="row">
					<span class="name grow-1">{item.title}</span>
					<div class="cw-chain">
						<button
							type="button"
							class="cmd arrow cw-chain-item"
							disabled={i === 0}
							aria-label="Monter {item.title}"
							onclick={() => onmobile(item.type, -1)}>↑</button
						>
						<button
							type="button"
							class="cmd arrow cw-chain-item"
							disabled={i === mobile.length - 1}
							aria-label="Descendre {item.title}"
							onclick={() => onmobile(item.type, 1)}>↓</button
						>
					</div>
				</div>
			{/each}
		{:else}
			<p class="note">
				Critique déclenche l'onglet ALERTE, alerte reste dans sa carte, info au journal.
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
				{@render choice(item.id, item.severity, (value) => onseverity('providers', item.id, value))}
			{/each}
			<h3>SERVICES</h3>
			{#each services as item (item.name)}
				{@render choice(item.name, item.severity, (value) =>
					onseverity('services', item.name, value)
				)}
			{/each}
		{/if}
	</div>
</div>

<style>
	.bar {
		position: fixed;
		inset: 0 0 auto;
		z-index: 25;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.9rem;
		min-height: 4rem;
		padding: 0.4rem 1.25rem;
		border-bottom: 1px solid var(--acc);
		background: #000;
		font-size: 0.75rem;
	}
	.title {
		color: var(--acc);
		letter-spacing: 0.16em;
	}
	.group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem;
	}
	.message {
		flex: 1;
		min-width: 8rem;
		margin: 0;
		color: var(--color-bright);
	}
	/* La forme des desks de l'en-tête : sur fond noir, une chaîne de carte manquerait de présence. */
	.cmd {
		min-height: 2.2rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.72rem;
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
	.save,
	.save:hover:not(:disabled) {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	.save:hover:not(:disabled) {
		filter: brightness(1.15);
	}
	@media (pointer: coarse) {
		.cmd {
			min-height: 44px;
		}
	}
	.library {
		position: fixed;
		inset: 4.5rem 1.25rem auto auto;
		/* Plus étroite qu'un panneau de réglages : le desk se réduit à sa gauche (voir fitSheet). */
		width: min(24rem, calc(100vw - 2.5rem));
		max-height: calc(100dvh - 5.5rem);
		margin: 0;
		padding: 0.8rem;
		overflow: hidden;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
		font-size: 0.8rem;
	}
	.library:popover-open {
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
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--hit);
		padding: 0.15rem 0;
		border-top: 1px solid var(--color-line);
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
