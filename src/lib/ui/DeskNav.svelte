<script>
	import { t } from '#lib/i18n/t.js';
	import { placeMenu } from '#lib/ui/place-menu.js';
	import { deskNumbers, deskOrder } from '#lib/widgets/desk-order.js';
	/**
	 * Le sélecteur de desks : un numéro et un nom, comme les bureaux d'un système. La vue en étiquettes
	 * (POULS) se tient à part, en tête, sous le numéro 0 : elle résume les autres. Hors du mode édition,
	 * le + ouvre leur menu (`onmanage`) : renommer, réordonner, supprimer, écrit tout de suite ; un
	 * nouveau desk passe toujours par le mode édition (`onadd`), où il reçoit ses cartes.
	 * @type {{
	 *   desks: { id: string, name: string, labels?: any }[],
	 *   current: number,
	 *   alertDesks?: Set<number>,
	 *   onselect: (index: number) => void,
	 *   onpress?: (index: number) => void,
	 *   onadd?: () => void,
	 *   onmanage?: (list: { id: string, name: string }[]) => Promise<string>,
	 *   onmobile?: (index: number) => void
	 * }}
	 */
	let {
		desks,
		current,
		alertDesks = new Set(),
		onselect,
		onpress,
		onadd,
		onmanage,
		onmobile
	} = $props();

	const menuId = $props.id();
	let busy = $state(false);
	let failure = $state('');
	/** Le desk dont la suppression attend sa confirmation. @type {string | null} */
	let removing = $state(null);
	/** @type {HTMLElement | undefined} */
	let plus = $state();
	/** @type {HTMLElement | undefined} */
	let menu = $state();

	/** Sous le +, ou au-dessus faute de place (en-tête en bas), sans sortir de l'écran. */
	function place() {
		if (plus && menu) placeMenu(plus, menu, 6);
	}

	/** @param {{ id: string, name: string }[]} list */
	async function write(list) {
		if (!onmanage || busy) return;
		busy = true;
		failure = (await onmanage(list)) ?? '';
		busy = false;
		removing = null;
	}

	const plain = () => desks.map(({ id, name }) => ({ id, name }));
	const order = $derived(deskOrder(desks));
	const numbers = $derived(deskNumbers(desks));
	/** Les desks qu'on réordonne : ni le premier (`layouts.desktop`), ni les vues en étiquettes. */
	const movable = $derived(order.filter((i) => i > 0 && !desks[i].labels));

	/** @param {number} index @param {string} name */
	function rename(index, name) {
		const clean = name.trim().toUpperCase().slice(0, 24);
		if (!clean || clean === desks[index].name) return;
		write(plain().map((desk, i) => (i === index ? { ...desk, name: clean } : desk)));
	}

	/** Échange avec son voisin parmi les desks qu'on réordonne. @param {number} index @param {-1 | 1} delta */
	function move(index, delta) {
		const other = movable[movable.indexOf(index) + delta];
		if (other === undefined) return;
		const list = plain();
		[list[index], list[other]] = [list[other], list[index]];
		write(list);
	}

	/** Un premier clic arme la suppression, à la même place ; le second la confirme. @param {number} index */
	function remove(index) {
		if (removing !== desks[index].id) {
			removing = desks[index].id;
			return;
		}
		write(plain().filter((_, i) => i !== index));
	}

	function create() {
		menu?.hidePopover();
		onadd?.();
	}

	/** L'ordre des cartes du desk sur téléphone, réglé d'ici sans quitter le desktop. @param {number} index */
	function mobile(index) {
		menu?.hidePopover();
		onmobile?.(index);
	}
</script>

<nav class="desks cw-chain" aria-label="Desks">
	{#each order as i (desks[i].id)}
		{@const desk = desks[i]}
		{@const hasAlert = alertDesks.has(i)}
		<button
			type="button"
			class="desk-btn cw-chain-item"
			class:zero={!!desk.labels}
			data-coach={i === 0 && !desk.labels ? 'first-desk' : undefined}
			data-has-alert={hasAlert ? 'true' : undefined}
			aria-current={i === current ? 'page' : undefined}
			aria-keyshortcuts={numbers[i] !== null ? String(numbers[i]) : undefined}
			onpointerdown={() => onpress?.(i)}
			onclick={() => onselect(i)}
		>
			{#if numbers[i] !== null}<span class="num">{numbers[i]}</span
				>{/if}{desk.name}{#if hasAlert}<span class="desk-alert-pip" aria-hidden="true"></span><span
					class="sr-only"
				>
					— {t('alerte critique')}</span
				>{/if}
		</button>
	{/each}
	{#if onmanage}
		<button
			bind:this={plus}
			type="button"
			class="desk-btn plus cw-chain-item"
			aria-label={t('Gérer les desks')}
			title={t('Renommer, réordonner, supprimer, ajouter')}
			popovertarget="{menuId}-desks">+</button
		>
	{:else if onadd}
		<button
			type="button"
			class="desk-btn plus cw-chain-item"
			aria-label={t('Ajouter un desk')}
			onclick={onadd}>+</button
		>
	{/if}
</nav>

{#if onmanage}
	<div
		bind:this={menu}
		id="{menuId}-desks"
		popover
		role="dialog"
		class="cw-panel cw-menu cw-settings desks-panel"
		aria-label="Desks"
		onbeforetoggle={place}
		ontoggle={(e) => {
			place();
			if (e.newState === 'closed') removing = null;
		}}
	>
		<div class="panel-head flex items-center justify-between gap-3">
			<h2 class="cw-tag">DESKS</h2>
			<button
				type="button"
				class="close cw-card-action"
				popovertarget="{menuId}-desks"
				popovertargetaction="hide">{t('FERMER')} <span aria-hidden="true">✕</span></button
			>
		</div>
		<ol class="rows" aria-busy={busy}>
			{#each order as i (desks[i].id)}
				{@const desk = desks[i]}
				<li class="row">
					<span class="row-num font-mono">{numbers[i] ?? ''}</span>
					<input
						class="name font-mono"
						value={desk.name}
						maxlength="24"
						aria-label={t('Nom du desk {n}', { n: i + 1 })}
						disabled={busy}
						onchange={(e) => rename(i, e.currentTarget.value)}
						onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
					/>
					{#if onmobile}
						<button
							type="button"
							class="act"
							aria-label={t('Ordre des cartes de {name} sur téléphone', { name: desk.name })}
							title={t('Ordre des cartes sur téléphone')}
							disabled={busy}
							onclick={() => mobile(i)}
						>
							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								aria-hidden="true"
								><rect x="7" y="3" width="10" height="18" rx="1.5" /><path d="M11 18h2" /></svg
							>
						</button>
					{/if}
					{#if desk.labels}
						<span class="first font-mono text-micro text-label">{t('épinglé en tête')}</span>
					{:else if i > 0}
						<button
							type="button"
							class="act"
							aria-label={t('Monter {name}', { name: desk.name })}
							disabled={busy || movable[0] === i}
							onclick={() => move(i, -1)}>↑</button
						>
						<button
							type="button"
							class="act"
							aria-label={t('Descendre {name}', { name: desk.name })}
							disabled={busy || movable.at(-1) === i}
							onclick={() => move(i, 1)}>↓</button
						>
						<button
							type="button"
							class="act remove font-mono"
							class:confirm={removing === desk.id}
							aria-label={removing === desk.id
								? t('Confirmer la suppression de {name}', { name: desk.name })
								: t('Supprimer {name}', { name: desk.name })}
							disabled={busy}
							onclick={() => remove(i)}>{removing === desk.id ? t('OUI ?') : '✕'}</button
						>
					{:else}
						<span class="first font-mono text-micro text-label">{t('principal, fixe')}</span>
					{/if}
				</li>
			{/each}
		</ol>
		{#if onadd}
			<button type="button" class="new font-mono text-data" disabled={busy} onclick={create}
				>{t('+ NOUVEAU DESK')}</button
			>
		{/if}
		<p class="foot m-0 font-mono text-micro leading-snug text-label" role="status">
			{failure ||
				(removing
					? t('Ses cartes seront aussi supprimées. Clique sur OUI ? pour confirmer.')
					: t('Enregistré immédiatement dans le YAML. Un nouveau desk s’ouvre en mode édition.'))}
		</p>
	</div>
{/if}

<style>
	/* La forme des onglets de carte, en plus grand : c'est la navigation de toute la page. */
	.desks {
		flex: none;
	}
	/* Quand l'en-tête n'a plus la place de tous les desks, ils passent à la ligne au lieu de couvrir le logo. */
	@media (min-width: 1181px) {
		.desks {
			flex: 0 1 auto;
		}
	}
	/* Sur le fond de la page, plus sombre qu'une carte : il leur faut plus de présence. */
	.desk-btn {
		position: relative;
		min-height: 2.2rem;
		background: rgb(255 255 255 / 0.13);
		font-size: 0.72rem;
	}
	/* Losange rouge sur l'onglet d'un desk qui porte une panne critique (hors flux : largeur inchangée). */
	.desk-alert-pip {
		position: absolute;
		top: 0.22rem;
		right: 0.32rem;
		width: 0.44rem;
		height: 0.44rem;
		background: var(--color-red);
		transform: rotate(45deg);
		box-shadow:
			0 0 0 1.5px #000,
			0 0 6px rgb(255 26 26 / 0.75);
		pointer-events: none;
	}
	.desk-btn:hover {
		background: rgb(255 255 255 / 0.2);
	}
	.desk-btn[aria-current='page'] {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	.num {
		font-weight: 700;
	}
	.desk-btn:not([aria-current='page']) .num {
		color: var(--color-bright);
	}
	.plus {
		font-size: 1rem;
	}
	/* L'onglet 0 : détaché de la rangée des desks. */
	.zero {
		margin-right: 0.5rem;
	}
	.desks-panel {
		position: fixed;
		inset: auto;
		width: min(24rem, calc(100vw - 1rem));
		margin: 0;
		border: 0;
	}
	.rows {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		margin: 0;
		padding: 0.9rem 0 0.6rem;
		list-style: none;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.row-num {
		width: 1.2rem;
		color: var(--color-bright);
		font-weight: 700;
		text-align: right;
	}
	.name {
		flex: 1;
		min-width: 0;
		min-height: var(--hit);
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		background: rgb(0 0 0 / 0.4);
		color: var(--color-bright);
		font-size: 0.8rem;
		text-transform: uppercase;
	}
	.name:focus-visible {
		border-color: var(--acc);
		outline: none;
	}
	.act {
		min-width: var(--hit);
		min-height: var(--hit);
		border: 1px solid var(--color-line);
		background: transparent;
		color: var(--color-bright);
	}
	.act:hover:not(:disabled),
	.new:hover:not(:disabled) {
		border-color: var(--acc);
	}
	.act:disabled {
		opacity: 0.35;
	}
	.act svg {
		display: block;
		width: 1.1rem;
		height: 1.1rem;
		margin: auto;
	}
	.remove.confirm {
		background: var(--color-red);
		color: #000;
		font-weight: 700;
	}
	.first {
		width: calc(var(--hit) * 3 + 0.8rem);
		text-align: center;
	}
	.new {
		width: 100%;
		min-height: var(--hit);
		margin-bottom: 0.6rem;
		border: 1px dashed var(--color-line);
		background: transparent;
		color: var(--color-bright);
	}
	.foot {
		padding-top: 0.6rem;
		border-top: 1px solid var(--color-line);
	}
	/* Au doigt : cible de 44 px, fond sur la bande du milieu, comme les onglets des cartes. */
	@media (pointer: coarse) {
		.desk-btn {
			min-height: 44px;
		}
		.desk-btn,
		.desk-btn:hover,
		.desk-btn[aria-current='page'] {
			background-clip: padding-box;
		}
	}
</style>
