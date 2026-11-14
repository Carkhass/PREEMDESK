<script>
	import { onMount, tick } from 'svelte';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { applyAppearance } from '#lib/theme/apply.js';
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

	const linkState = $derived(source === 'mock' ? 'DÉMO' : linkUp ? 'LIVE' : 'COUPÉ');

	const SHOWN_LINES = 60;
	const hidden = $derived((options.hide ?? '').split(',').filter(Boolean));
	const lines = $derived(
		data
			? visibleLines(
					/** @type {{ ts: string, kind: string, text: string }[]} */ (data.lines),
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
		applyAppearance(undefined, 'terminalHide', next.join(','));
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
	 * Le verrou. Le terminal reste un journal, LOCKED ; UNLOCK, avec le mot de passe du terminal,
	 * ouvre le shell pour ce navigateur seul. Sans mot de passe dans `.env`, ou en kiosque, rien de tout
	 * ça ne s'affiche.
	 * @type {{
	 *   available: boolean,
	 *   unlocked: boolean,
	 *   idleMinutes: number,
	 *   targets: { name: string, host: string, user: string, ready: boolean }[]
	 * }}
	 */
	let access = $state({ available: false, unlocked: false, idleMinutes: 15, targets: [] });
	let password = $state('');
	let unlockMessage = $state('');
	let busy = $state(false);
	const uid = $props.id();
	/** @type {HTMLElement | undefined} */
	let card = $state();

	/** La machine choisie, gardée par ce navigateur : un choix de passage, pas un réglage. */
	const TARGET_KEY = 'preemdesk.terminal.target';
	let chosenTarget = $state('');
	const target = $derived(
		access.targets.find((item) => item.name === chosenTarget && item.ready) ??
			access.targets.find((item) => item.ready) ??
			access.targets[0]
	);
	/** Déverrouillé, le terminal devient le shell ; LOCK le rend au journal. */
	const shellView = $derived(access.unlocked);

	async function readAccess() {
		const answer = await fetch('/api/terminal')
			.then((response) => (response.ok ? response.json() : null))
			.catch(() => null);
		if (answer) access = answer;
	}

	/** Le cadre change de contenu : le même glitch qu'un changement d'onglet. */
	async function glitch() {
		await tick();
		glitchCard(card?.querySelector('section') ?? null);
	}

	onMount(() => {
		try {
			chosenTarget = localStorage.getItem(TARGET_KEY) ?? '';
		} catch {
			chosenTarget = '';
		}
		if (source !== 'mock' && !kiosk) readAccess();
	});

	/**
	 * Place un menu sous le bouton qui l'ouvre, dans l'écran.
	 * @param {HTMLElement} menu
	 * @param {Element | null | undefined} opener
	 */
	function place(menu, opener) {
		if (!opener) return;
		const box = opener.getBoundingClientRect();
		const room = document.documentElement.clientWidth - menu.offsetWidth - 8;
		menu.style.top = `${box.bottom + 4}px`;
		menu.style.left = `${Math.max(8, Math.min(box.left, room))}px`;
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
			unlockMessage = answer?.message ?? 'Serveur injoignable.';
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

	/** @param {string} name */
	function chooseTarget(name) {
		chosenTarget = name;
		try {
			localStorage.setItem(TARGET_KEY, name);
		} catch {
			// Navigation privée : le choix vaut pour cette page.
		}
		document.getElementById(`${uid}-target`)?.hidePopover();
		glitch();
	}

	/** Maj+Échap, depuis le shell : la main revient à l'en-tête de la carte, sur LOCK. */
	function leaveShell() {
		document.getElementById(`${uid}-lock`)?.focus();
	}
</script>

{#snippet targetMenu(/** @type {string} */ id, /** @type {HTMLElement | undefined} */ anchor)}
	<div
		{id}
		popover
		class="menu font-mono"
		role="group"
		aria-label="Machine du shell"
		ontoggle={(event) => place(/** @type {HTMLElement} */ (event.currentTarget), anchor)}
	>
		<p class="cw-label m-0">Machine du shell</p>
		{#each access.targets as item (item.name)}
			<button
				type="button"
				class="target"
				aria-pressed={item.name === target?.name}
				disabled={!item.ready}
				title={item.ready ? undefined : 'Empreinte à valider dans les réglages'}
				onclick={() => chooseTarget(item.name)}
			>
				<span>{item.name}</span>
				<small>{item.ready ? `${item.user}@${item.host}` : 'empreinte à valider'}</small>
			</button>
		{/each}
	</div>
{/snippet}

<div bind:this={card} class="contents">
	<Panel
		tag={shellView ? 'SHELL' : `TERMINAL // ${linkState}`}
		tagColor={!shellView && linkState === 'COUPÉ' ? 'var(--color-red)' : undefined}
		source={shellView ? target?.name : undefined}
		sourceMenu={shellView && access.targets.length > 1 ? targetMenu : undefined}
		sourceLabel="Machine du shell : {target?.name}. En choisir une autre"
		{status}
		hasData={!!data}
	>
		{#snippet tagAction()}
			{#if !shellView}
				<CardMenu
					id="{uid}-sources"
					label="SOURCES"
					title="Sources affichées : {SOURCES.length - hidden.length} sur {SOURCES.length}"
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
			{#if access.available && !kiosk}
				{#if access.unlocked}
					<button
						id="{uid}-lock"
						type="button"
						class="cw-card-action"
						title="Reverrouiller : le shell se ferme, le terminal redevient un journal"
						onclick={lock}>LOCK</button
					>
				{:else}
					<button
						type="button"
						class="cw-card-action lock"
						popovertarget="{uid}-unlock"
						aria-label="LOCKED : déverrouiller le terminal"
						title="Terminal verrouillé : UNLOCK ouvre un shell vers tes machines">LOCKED ▾</button
					>
					<form
						id="{uid}-unlock"
						popover
						class="menu font-mono"
						aria-label="Déverrouiller le terminal"
						onsubmit={unlock}
						ontoggle={(event) => {
							const menu = /** @type {HTMLElement} */ (event.currentTarget);
							place(menu, document.querySelector(`[popovertarget="${uid}-unlock"]`));
							if (menu.matches(':popover-open')) menu.querySelector('input')?.focus();
						}}
					>
						<label class="field">
							<span class="cw-label">Mot de passe du terminal</span>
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
						<p class="hint">Se reverrouille après {access.idleMinutes} min sans rien taper.</p>
					</form>
				{/if}
			{/if}
		{/snippet}

		{#snippet aside()}
			{#if !shellView}<span class="font-mono text-[.7rem] text-label">{data.host}</span>{/if}
		{/snippet}

		{#if shellView && target?.ready}
			<div class="view">
				{#key target.name}
					{#await import('./Shell.svelte') then { default: Shell }}
						<Shell target={target.name} onlocked={locked} onexit={leaveShell} />
					{/await}
				{/key}
			</div>
		{:else if shellView}
			<!-- Le chemin exact, lien compris : une machine s'ajoute comme une API, pas ailleurs. -->
			<p class="empty font-mono">
				{#if access.targets.length}
					Aucune machine à l’empreinte validée. Dans
					<a href="/settings">Réglages › API</a>, ouvre ta source Terminal (SSH) : TESTER, puis
					VALIDER CETTE EMPREINTE, puis ENREGISTRER.
				{:else}
					Aucune machine pour l’instant. Dans <a href="/settings">Réglages › API</a> : + AJOUTER UNE API,
					choisis Terminal (SSH), puis TESTER, VALIDER CETTE EMPREINTE et ENREGISTRER.
				{/if}
			</p>
		{/if}

		<div
			class="log font-mono"
			class:hidden={shellView}
			role="log"
			aria-live="off"
			aria-label="Journal des événements"
		>
			{#each lines as line, i (`${line.ts}-${i}`)}
				<div class="line" data-search>
					<span class="ts text-label"
						>{line.ts.slice(0, 5)}<span class="seconds">{line.ts.slice(5)}</span></span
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
	.empty {
		margin: 0;
		color: var(--color-label);
		font-size: 0.74rem;
		line-height: 1.6;
		overflow-wrap: anywhere;
	}
	.empty a {
		color: var(--sec);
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
	.target {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
		min-height: 1.9rem;
		padding: 0 0.4rem;
		border: 1px solid transparent;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.target[aria-pressed='true'] {
		border-color: var(--acc);
		color: var(--color-bright);
	}
	.target:disabled {
		color: var(--color-label);
		cursor: not-allowed;
	}
	.target small {
		color: var(--color-label);
		font-size: 0.65rem;
		overflow-wrap: anywhere;
	}
	@media (pointer: coarse) {
		.target,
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
	.line {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ts {
		margin-right: 0.5ch;
	}
	@media (max-width: 1180px) {
		.log {
			height: 16rem;
			flex: none;
		}
	}
	/* Téléphone : l'heure sans les secondes, et le message passe à la ligne sous lui-même au lieu
	   d'être coupé ; ce qui compte se lit en entier. */
	@media (max-width: 640px) {
		/* La plus vieille ligne, coupée par le haut du cadre, s'efface au lieu d'être tranchée. */
		.log {
			height: 20rem;
			mask-image: linear-gradient(to bottom, transparent, #000 2.5rem);
		}
		.line {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			gap: 0.6ch;
			padding-block: 0.15rem;
			white-space: normal;
		}
		.line + .line {
			border-top: 1px solid rgb(255 255 255 / 0.05);
		}
		.ts {
			margin: 0;
		}
		.seconds {
			display: none;
		}
		.text {
			overflow-wrap: anywhere;
		}
	}
</style>
