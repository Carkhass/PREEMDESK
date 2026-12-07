<script>
	import { placeMenu as placeNear } from '#lib/ui/place-menu.js';
	import { onMount, tick } from 'svelte';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { locale, t } from '#lib/i18n/t.js';
	import { chooseAppearance } from '#lib/theme/apply.js';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { SOURCES, visibleLines } from './sources.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { hide?: string },
	 *   source?: 'live' | 'mock',
	 *   linkUp?: boolean,
	 *   kiosk?: boolean
	 * }}
	 */
	let { data, status, options = {}, source, linkUp = true, kiosk = false } = $props();

	const linkState = $derived(source === 'mock' ? t('DÉMO') : linkUp ? 'LIVE' : t('COUPÉ'));

	const SHOWN_LINES = 60;
	/** L'heure d'une ligne, dans le fuseau de ce navigateur. @param {number} at */
	const clock = (at) => new Date(at).toLocaleTimeString(locale());
	const hidden = $derived((options.hide ?? '').split(',').filter(Boolean));
	const lines = $derived(
		data
			? visibleLines(
					/** @type {{ at: number, kind: string, text: string }[]} */ (data.lines),
					options.hide ?? ''
				).slice(-SHOWN_LINES)
			: []
	);

	/**
	 * @param {string} id
	 * @param {boolean} shown
	 */
	function toggle(id, shown) {
		const next = shown ? hidden.filter((other) => other !== id) : [...hidden, id];
		chooseAppearance('terminalHide', next.join(','));
	}

	/** @type {Record<string, string>} */
	const KINDS = {
		cmd: 'var(--d4)',
		ok: 'var(--color-green)',
		info: 'var(--sec)',
		alert: '#ff5a5a',
		muted: 'var(--color-label)'
	};

	/**
	 * Le verrou. Le terminal reste un journal, LOCKED ; UNLOCK, avec le mot de passe admin redemandé,
	 * ouvre le shell de Preemdesk pour ce navigateur seul. Quand il ne peut pas s'ouvrir, LOCKED dit
	 * pourquoi (`closedBy`) : pas encore de mot de passe admin, l'écriture coupée, ou une visite de
	 * l'extérieur, que l'API refuse. En kiosque, rien de tout ça.
	 * @type {{
	 *   available: boolean,
	 *   closedBy: 'off' | 'password' | 'readonly' | 'outside' | null,
	 *   unlocked: boolean,
	 *   idleMinutes: number,
	 *   machines: { name: string, role: string, command: string }[]
	 * }}
	 */
	let access = $state({
		available: false,
		closedBy: null,
		unlocked: false,
		idleMinutes: 15,
		machines: []
	});
	let password = $state('');
	let unlockMessage = $state('');
	let busy = $state(false);
	const uid = $props.id();
	/** @type {HTMLElement | undefined} */
	let card = $state();

	/** Déverrouillé, le terminal devient le shell ; LOCK le rend au journal. */
	const shellView = $derived(access.unlocked);

	async function readAccess() {
		const response = await fetch('/api/terminal').catch(() => null);
		// La garde des zones refuse le terminal à l'extérieur : c'est la seule à répondre 403 ici.
		if (response?.status === 403) {
			access = { ...access, available: false, closedBy: 'outside', unlocked: false, machines: [] };
			return;
		}
		const answer = response?.ok ? await response.json().catch(() => null) : null;
		if (answer) access = { closedBy: null, ...answer };
	}

	/** Le cadre change de contenu : le même glitch qu'un changement d'onglet. */
	async function glitch() {
		await tick();
		glitchCard(card?.querySelector('section') ?? null);
	}

	onMount(() => {
		if (source !== 'mock' && !kiosk) readAccess();
	});

	/**
	 * Place le menu de LOCKED sous son bouton, dans l'écran, et donne la main à son champ.
	 * @param {Event} event
	 */
	function placeMenu(event) {
		const menu = /** @type {HTMLElement} */ (event.currentTarget);
		const opener = document.querySelector(`[popovertarget="${uid}-unlock"]`);
		if (!opener) return;
		placeNear(opener, menu);
		if (menu.matches(':popover-open')) menu.querySelector('input')?.focus();
	}

	/** @param {SubmitEvent} event */
	async function unlock(event) {
		event.preventDefault();
		busy = true;
		unlockMessage = '';
		const response = await fetch('/api/terminal', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ password })
		}).catch(() => null);
		const answer = await response?.json().catch(() => null);
		busy = false;
		if (!response?.ok || !answer?.ok) {
			unlockMessage = answer?.message ?? t('Serveur injoignable.');
			return;
		}
		password = '';
		document.getElementById(`${uid}-unlock`)?.hidePopover();
		await readAccess();
		await glitch();
	}

	async function lock() {
		// En JSON : sans type, SvelteKit prendrait un DELETE pour un formulaire, et le refuserait en
		// http sur le réseau local. L'origine reste vérifiée par l'API.
		await fetch('/api/terminal', {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		}).catch(() => null);
		await readAccess();
		await glitch();
	}

	/** Le verrou est retombé pendant la session (inactivité, redémarrage du serveur). */
	async function locked() {
		await readAccess();
		await glitch();
	}

	/** Maj+Échap, depuis le shell : la main revient à l'en-tête de la carte, sur LOCK. */
	function leaveShell() {
		document.getElementById(`${uid}-lock`)?.focus();
	}
</script>

<div bind:this={card} class="contents">
	<Panel
		tag={shellView ? 'SHELL' : `TERMINAL // ${linkState}`}
		tagColor={!shellView && !linkUp && source !== 'mock' ? 'var(--color-red)' : undefined}
		source={shellView ? 'PREEMDESK' : undefined}
		{status}
		hasData={!!data}
	>
		{#snippet tagAction()}
			{#if !shellView}
				<CardMenu
					id="{uid}-sources"
					label={t('SOURCES')}
					title={t('Sources affichées : {shown} sur {total}', {
						shown: SOURCES.length - hidden.length,
						total: SOURCES.length
					})}
				>
					{#each SOURCES as source (source.id)}
						<label class="source font-mono">
							<input
								type="checkbox"
								checked={!hidden.includes(source.id)}
								onchange={(e) => toggle(source.id, e.currentTarget.checked)}
							/>
							{source.label}
						</label>
					{/each}
				</CardMenu>
			{/if}
			{#if (access.available || (access.closedBy && access.closedBy !== 'off')) && !kiosk}
				{#if access.unlocked}
					<button
						id="{uid}-lock"
						type="button"
						class="cw-card-action"
						title={t('Verrouiller le shell et revenir au journal')}
						onclick={lock}>LOCK</button
					>
				{:else if !access.available}
					<button
						type="button"
						class="cw-card-action lock"
						popovertarget="{uid}-unlock"
						aria-label={t('LOCKED : pourquoi le terminal ne s’ouvre pas')}
						title={t('Terminal indisponible : voir la raison')}>LOCKED ▾</button
					>
					<div
						id="{uid}-unlock"
						popover
						class="menu font-mono"
						role="note"
						aria-label={t('Pourquoi le terminal ne s’ouvre pas')}
						ontoggle={placeMenu}
					>
						<span class="cw-label">{t('Shell indisponible')}</span>
						{#if access.closedBy === 'outside'}
							<p class="why">
								{t(
									'Le shell ne s’ouvre que depuis le réseau local, et cette visite vient de l’extérieur.'
								)}
							</p>
						{:else if access.closedBy === 'readonly'}
							<p class="why">
								<code>PREEMDESK_READONLY</code>
								{t('est actif : l’écriture et le shell sont désactivés.')}
							</p>
						{:else}
							<p class="why">
								{t('Le shell s’ouvre avec le mot de passe admin, et il n’y en a pas encore.')}
							</p>
							<p class="why">
								{t('Crée-le dans les')} <a href="/settings">{t('réglages')}</a>
								{t(
									'(premier lancement, avec le code du journal du conteneur), puis recharge la page.'
								)}
							</p>
						{/if}
					</div>
				{:else}
					<button
						type="button"
						class="cw-card-action lock"
						popovertarget="{uid}-unlock"
						aria-label={t('LOCKED : déverrouiller le terminal')}
						title={t('Terminal verrouillé : déverrouille-le pour ouvrir le shell de Preemdesk.')}
						>LOCKED ▾</button
					>
					<form
						id="{uid}-unlock"
						popover
						class="menu font-mono"
						aria-label={t('Déverrouiller le terminal')}
						onsubmit={unlock}
						ontoggle={placeMenu}
					>
						<label class="field">
							<span class="cw-label">{t('Mot de passe admin')}</span>
							<input
								type="password"
								autocomplete="current-password"
								required
								bind:value={password}
							/>
						</label>
						<div class="unlock-foot">
							<p class="message" role="status">{unlockMessage}</p>
							<button type="submit" class="cw-card-action" data-active disabled={busy || !password}
								>UNLOCK</button
							>
						</div>
						<p class="hint">
							{t('Se reverrouille après {n} min d’inactivité.', { n: access.idleMinutes })}
						</p>
					</form>
				{/if}
			{/if}
		{/snippet}

		{#snippet aside()}
			{#if !shellView}<span class="font-mono text-[.7rem] text-label">{data.host}</span>{/if}
		{/snippet}

		{#if shellView}
			<div class="view">
				{#await import('./Shell.svelte') then { default: Shell }}
					<Shell machines={access.machines} onlocked={locked} onexit={leaveShell} />
				{/await}
			</div>
		{/if}

		<div
			class="log font-mono"
			class:hidden={shellView}
			role="log"
			aria-live="off"
			aria-label={t('Journal des événements')}
		>
			{#each lines as line, i (`${line.at}-${i}`)}
				<div class="line" data-search>
					<span class="ts text-label"
						>{clock(line.at).slice(0, 5)}<span class="seconds">{clock(line.at).slice(5)}</span
						></span
					>
					<span class="text" style="color:{KINDS[line.kind]}">{line.text}</span>
				</div>
			{/each}
			<div><span class="text-acc">{data.host}:~# </span><span class="cursor"></span></div>
		</div>
	</Panel>
</div>

<style>
	/* Le shell prend la largeur de la carte, jamais celle que xterm.js a mesurée avant lui. */
	.view {
		display: flex;
		flex: 1;
		min-width: 0;
		min-height: 0;
	}
	.hidden {
		display: none !important;
	}
	/* LOCKED se lit comme un état, pas comme une commande parmi d'autres. */
	.lock {
		color: var(--color-label);
	}
	.menu {
		position: fixed;
		inset: auto;
		margin: 0;
		min-width: 15rem;
		max-width: min(20rem, calc(100vw - 1rem));
		padding: 0.5rem 0.6rem;
		border: 1px solid var(--sec);
		background: #08080c;
		color: var(--color-ink);
		font-size: 0.72rem;
	}
	.menu:popover-open {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.field input {
		min-height: 2rem;
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
	}
	.field input:focus-visible {
		outline: 1px solid var(--acc);
	}
	.unlock-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.message {
		margin: 0;
		color: var(--color-red);
		overflow-wrap: anywhere;
	}
	.hint {
		margin: 0;
		color: var(--color-label);
		font-size: 0.65rem;
	}
	.why {
		margin: 0;
		line-height: 1.5;
		overflow-wrap: anywhere;
	}
	.why code {
		color: var(--acc);
		font: inherit;
	}
	@media (pointer: coarse) {
		.field input {
			min-height: 44px;
		}
	}
	.source {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--hit);
		padding: 0 0.6rem;
		font-size: 0.72rem;
		white-space: nowrap;
		cursor: pointer;
	}
	.source input {
		accent-color: var(--acc);
	}
	.log {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		overflow: hidden;
		font-size: 0.74rem;
		line-height: 1.55;
		/* La plus vieille ligne, coupée par le haut du cadre, s'efface au lieu d'être tranchée. */
		mask-image: linear-gradient(to bottom, transparent, #000 2.5rem);
	}
	/* Sans ça, les lignes tronquées s'écrasent pour tenir dans la hauteur. */
	.log > * {
		flex: none;
	}
	.cursor {
		display: inline-block;
		width: 0.55rem;
		height: 1em;
		background: var(--acc);
		vertical-align: -2px;
		animation: blink 0.9s steps(1) infinite;
	}
	@keyframes blink {
		50% {
			opacity: 0;
		}
	}
	/* Le message passe à la ligne sous lui-même, l'heure à part : rien n'est coupé. */
	.line {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.6ch;
	}
	.text {
		overflow-wrap: anywhere;
	}
	@media (max-width: 1180px) {
		.log {
			height: 16rem;
			flex: none;
		}
	}
	/* Téléphone : l'heure sans les secondes, les lignes séparées d'un trait. */
	@media (max-width: 640px) {
		.log {
			height: 20rem;
		}
		.line {
			padding-block: 0.15rem;
		}
		.line + .line {
			border-top: 1px solid rgb(255 255 255 / 0.05);
		}
		.seconds {
			display: none;
		}
	}
</style>
