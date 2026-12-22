<script>
	import { placeMenu as placeNear } from '#lib/ui/place-menu.js';
	import { tick, untrack } from 'svelte';
	import { glitchCard } from '#lib/fx/glitch.js';
	import { locale, t } from '#lib/i18n/t.js';
	import { chooseAppearance } from '#lib/theme/apply.js';
	import AdminLogin from '#lib/ui/AdminLogin.svelte';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { adminMode, closeAdmin, refreshAdmin } from '#lib/ui/admin-mode.svelte.js';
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
	 * Le verrou est celui du mode admin, partagé avec toute la page : ouvert, la carte devient le shell de
	 * Preemdesk. `off` : le shell est retiré (`PREEMDESK_TERMINAL=off`), LOCKED avec lui. En kiosque, rien
	 * de tout ça.
	 * @type {{ off: boolean, unlocked: boolean, machines: { name: string, role: string, command: string }[] }}
	 */
	let access = $state({ off: true, unlocked: false, machines: [] });
	const uid = $props.id();
	/** @type {HTMLElement | undefined} */
	let card = $state();

	/** Déverrouillé, le terminal devient le shell ; LOCK le rend au journal. */
	const shellView = $derived(access.unlocked);

	async function readAccess() {
		const response = await fetch('/api/terminal').catch(() => null);
		const answer = response?.ok ? await response.json().catch(() => null) : null;
		// L'extérieur est refusé avant l'API : LOCKED y dit pourquoi.
		if (answer) access = answer;
		else if (response?.status === 403) access = { off: false, unlocked: false, machines: [] };
	}

	/** Le cadre change de contenu : le même glitch qu'un changement d'onglet. */
	async function glitch() {
		await tick();
		glitchCard(card?.querySelector('section') ?? null);
	}

	// Le mode admin s'ouvre ou se referme, d'ici ou d'ailleurs : la carte suit.
	$effect(() => {
		void adminMode.unlocked;
		if (source === 'mock' || kiosk) return;
		untrack(async () => {
			const before = access.unlocked;
			await readAccess();
			if (access.unlocked !== before) await glitch();
		});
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

	/** Le verrou est retombé pendant la session (inactivité, redémarrage du serveur). */
	async function locked() {
		await refreshAdmin();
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
		tag={shellView ? 'SHELL' : `TERMINAL//${linkState}`}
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
			{#if !access.off && !kiosk}
				{#if access.unlocked}
					<button
						id="{uid}-lock"
						type="button"
						class="cw-card-action"
						title={t('Refermer le mode admin et revenir au journal')}
						onclick={closeAdmin}>LOCK</button
					>
				{:else}
					<button
						type="button"
						class="cw-card-action lock"
						popovertarget="{uid}-unlock"
						aria-label={t('LOCKED : déverrouiller le terminal')}
						title={t('Terminal verrouillé : déverrouille-le pour ouvrir le shell de Preemdesk.')}
						>LOCKED ▾</button
					>
					<div
						id="{uid}-unlock"
						popover
						class="menu font-mono"
						role="group"
						aria-label={t('Déverrouiller le terminal')}
						ontoggle={placeMenu}
					>
						<AdminLogin />
					</div>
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
