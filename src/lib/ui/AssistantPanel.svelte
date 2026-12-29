<script>
	import { tick, untrack } from 'svelte';
	import { isRisky, MAX_PERSONA_PROMPT } from '#lib/assistant/chat.js';
	import { assistantPanel } from '#lib/assistant/panel.svelte.js';
	import { playUi } from '#lib/fx/ui-sound.js';
	import { locale, t } from '#lib/i18n/t.js';
	import AdminLogin from './AdminLogin.svelte';
	import AssistantFace from './AssistantFace.svelte';
	import { adminMode } from './admin-mode.svelte.js';

	/**
	 * Le chat de l'assistant : une bulle qui se déroule sous son bouton de l'en-tête (au-dessus s'il est en
	 * bas), sur tous les desks. Elle part d'une ligne de saisie et grandit avec la conversation. La
	 * conversation vit le temps de la page ; le serveur appelle le modèle, le navigateur ne voit que les
	 * questions et les réponses.
	 */

	/** @typedef {{ role: 'user' | 'assistant' | 'error', text: string }} Message */
	/** @type {string | null} */
	let id = $state(null);
	/** @type {Message[]} */
	let messages = $state([]);
	let draft = $state('');
	let busy = $state(false);
	/** Le journal ouvert à la place de la conversation, sinon `null`. @type {import('#lib/assistant/journal.js').JournalEntry[] | null} */
	let journal = $state(null);
	/** Panneau de réglage du caractère, ouvert par la roue crantée. */
	let settingsOpen = $state(false);
	let personaChoice = $state(/** @type {'normal' | 'netrunner' | 'custom'} */ ('normal'));
	let personaCustom = $state('');
	let personaBusy = $state(false);
	let personaStatus = $state(/** @type {{ ok: boolean, text: string } | null} */ (null));
	/** Un effacement du journal qui a échoué. */
	let journalProblem = $state('');
	/** TOUT EFFACER attend sa confirmation, au même endroit. */
	let armed = $state(false);
	/** @type {{ login?: boolean, ready?: boolean, message?: string, level?: string, persona?: 'normal' | 'netrunner' | 'custom', personaPrompt?: string, used?: number, budget?: number, name?: string | null } | null} */
	let info = $state(null);
	/** @type {HTMLElement | undefined} */
	let box = $state();
	/** @type {HTMLElement | undefined} */
	let log = $state();
	/** @type {HTMLTextAreaElement | undefined} */
	let input = $state();
	/** Sa place, sous (ou sur) le bouton de l'en-tête. */
	let place = $state('');
	/** @type {Record<string, string>} */
	const LEVELS = { facts: t('FAITS'), logs: t('JOURNAUX'), all: t('TOUT') };
	const GUTTER = 16;
	const GAP = 8;

	const anchor = () => document.querySelector('[data-assistant-anchor]');

	function measure() {
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		const width = Math.min(30 * rem, innerWidth - 2 * GUTTER);
		const at = anchor()?.getBoundingClientRect();
		if (!at) {
			place = `top:${4 * rem}px;right:${GUTTER}px;width:${width}px;--room:${innerHeight * 0.7}px`;
			return;
		}
		// Le bord droit sur celui du bouton, sans sortir de l'écran.
		const right = Math.max(GUTTER, Math.min(innerWidth - at.right, innerWidth - width - GUTTER));
		const below = at.top < innerHeight / 2;
		const room = below ? innerHeight - at.bottom - GAP - GUTTER : at.top - GAP - GUTTER;
		place = `${below ? `top:${at.bottom + GAP}px` : `bottom:${innerHeight - at.top + GAP}px`};right:${right}px;width:${width}px;--room:${room}px`;
	}

	async function refresh() {
		const response = await fetch('/api/assistant/chat').catch(() => null);
		info =
			response?.status === 401
				? { login: true }
				: ((await response?.json().catch(() => null)) ?? {
						ready: false,
						message: t('Assistant injoignable.')
					});
		if (info && !info.login) {
			personaChoice = info.persona ?? 'normal';
			personaCustom = info.personaPrompt ?? '';
		}
		// La main au champ utile : le mot de passe, ou la question.
		await tick();
		if (info?.login) box?.querySelector('input')?.focus();
		else input?.focus();
	}

	function toggleSettings() {
		settingsOpen = !settingsOpen;
		personaStatus = null;
		if (settingsOpen) {
			journal = null;
			armed = false;
			personaChoice = info?.persona ?? 'normal';
			personaCustom = info?.personaPrompt ?? '';
		}
	}

	async function savePersona() {
		if (personaBusy) return;
		personaBusy = true;
		personaStatus = null;
		const response = await fetch('/api/assistant/chat', {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				persona: personaChoice,
				personaPrompt: personaChoice === 'custom' ? personaCustom : ''
			})
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		personaBusy = false;
		if (result?.ok) {
			if (info) {
				info.persona = result.persona;
				info.personaPrompt = result.personaPrompt;
			}
			personaChoice = result.persona;
			personaCustom = result.personaPrompt;
			personaStatus = { ok: true, text: t('Caractère enregistré.') };
		} else {
			personaStatus = { ok: false, text: result?.message ?? t('Impossible pour l’instant.') };
		}
	}

	const scroll = () => tick().then(() => log?.scrollTo({ top: log.scrollHeight }));

	/** @param {string} question */
	async function send(question) {
		const text = question.trim();
		if (!text || busy) return;
		journal = null;
		settingsOpen = false;
		messages.push({ role: 'user', text });
		playUi('tab');
		draft = '';
		busy = true;
		scroll();
		const response = await fetch('/api/assistant/chat', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ id, text })
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		busy = false;
		if (result?.ok) {
			id = result.id;
			messages.push({ role: 'assistant', text: result.reply });
			if (info) info.used = result.used;
			playUi('confirm');
		} else if (response?.status === 401) {
			// La session est retombée : la question revient dans le champ, et UNLOCK prend la place du chat.
			messages.pop();
			draft = text;
			info = { login: true };
		} else {
			messages.push({
				role: 'error',
				text: result?.message ?? t('Pas de réponse du serveur.')
			});
		}
		scroll();
		input?.focus();
	}

	function restart() {
		if (id)
			fetch('/api/assistant/chat', {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ id })
			}).catch(() => {});
		id = null;
		messages = [];
	}

	async function toggleJournal() {
		armed = false;
		journalProblem = '';
		settingsOpen = false;
		if (journal) {
			journal = null;
			return;
		}
		const response = await fetch('/api/assistant/journal').catch(() => null);
		journal = response?.ok ? ((await response.json().catch(() => null)) ?? []) : [];
	}

	/** Une ligne, ou tout le journal (`null`) au second clic. @param {string | null} entry */
	async function erase(entry) {
		if (!entry && !armed) {
			armed = true;
			return;
		}
		armed = false;
		journalProblem = '';
		const response = await fetch('/api/assistant/journal', {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(entry ? { id: entry } : { all: true })
		}).catch(() => null);
		if (!response?.ok) {
			const result = await response?.json().catch(() => null);
			journalProblem = result?.message ?? t('Rien n’est effacé : pas de réponse du serveur.');
		} else if (journal) journal = entry ? journal.filter((one) => one.id !== entry) : [];
	}

	/** @param {number} at */
	const when = (at) =>
		new Date(at).toLocaleString(locale(), {
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});

	function close() {
		assistantPanel.open = false;
		playUi('close');
		// Le focus revient à son bouton, d'où on l'a ouvert.
		/** @type {HTMLElement | null} */ (anchor())?.focus();
	}

	/** Un clic hors de la bulle la referme ; son bouton, lui, la bascule déjà. @param {PointerEvent} event */
	function outside(event) {
		const target = /** @type {Element} */ (event.target);
		if (
			!assistantPanel.open ||
			box?.contains(target) ||
			target.closest?.('[data-assistant-anchor]')
		)
			return;
		assistantPanel.open = false;
	}

	$effect(() => {
		if (!assistantPanel.open) return;
		untrack(() => {
			playUi('open');
			journal = null;
			settingsOpen = false;
			personaStatus = null;
			armed = false;
			measure();
			refresh();
		});
	});
	// ENVOYER À L'IA : une nouvelle conversation, sur cette question. La sortie du shell suit celle en cours, ou attend
	// dans le champ si l'assistant répond encore.
	$effect(() => {
		const ask = assistantPanel.ask;
		const fresh = assistantPanel.fresh;
		if (!assistantPanel.open || !ask) return;
		assistantPanel.ask = '';
		untrack(() => {
			if (fresh) restart();
			if (busy) draft = ask;
			else send(ask);
		});
	});

	// Le mode admin s'ouvre ou se referme pendant que la bulle est là : elle suit.
	let unlocked = adminMode.unlocked;
	$effect(() => {
		if (adminMode.unlocked === unlocked) return;
		unlocked = adminMode.unlocked;
		if (untrack(() => assistantPanel.open)) refresh();
	});

	const mood = $derived.by(() =>
		busy ? 'reading' : messages.at(-1)?.role === 'error' ? 'alert' : info?.ready ? 'idle' : 'off'
	);
</script>

<svelte:window onresize={() => assistantPanel.open && measure()} onpointerdown={outside} />

{#if assistantPanel.open}
	<div
		class="bubble cw-panel"
		role="dialog"
		tabindex="-1"
		aria-label={t('Chat de l’assistant')}
		style={place}
		bind:this={box}
		onkeydown={(event) => {
			if (event.key !== 'Escape') return;
			// Échap ferme la bulle, pas aussi la vue du desk.
			event.stopPropagation();
			close();
		}}
	>
		<header class="head">
			<span class="avatar"><AssistantFace {mood} /></span>
			<div class="who">
				<p class="crumb">
					<span class="from">ASSISTANT</span><span class="sep" aria-hidden="true">›</span><span
						class="model">{info?.name ?? '…'}</span
					>
				</p>
				<p class="state font-mono">
					{#if info?.login}
						{t('L’assistant nécessite le mot de passe admin.')}
					{:else if info && !info.ready}
						{info.message}
					{:else if info}
						{t('niveau {level} · {used} / {budget} jetons aujourd’hui', {
							level: LEVELS[info.level ?? 'facts'],
							used: (info.used ?? 0).toLocaleString(locale()),
							budget: (info.budget ?? 0).toLocaleString(locale())
						})}
					{:else}
						…
					{/if}
				</p>
			</div>
			{#if info && !info.login}
				<button
					type="button"
					class="gear cw-card-action"
					aria-pressed={settingsOpen}
					title={t('Caractère de l’assistant')}
					aria-label={t('Caractère de l’assistant')}
					onclick={toggleSettings}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<circle cx="12" cy="12" r="3" />
						<path
							d="M12 2.5l1.6 2.6 3-.8.8 3 2.6 1.6-1.4 2.7 1.4 2.7-2.6 1.6-.8 3-3-.8L12 21.5l-1.6-2.6-3 .8-.8-3-2.6-1.6 1.4-2.7-1.4-2.7 2.6-1.6.8-3 3 .8z"
						/>
					</svg>
				</button>
			{/if}
		</header>

		{#if info?.login}<AdminLogin onopen={refresh} />{/if}

		<div class="log" bind:this={log} role="log" aria-live="polite">
			{#if settingsOpen}
				<form
					class="persona cw-settings"
					onsubmit={(event) => {
						event.preventDefault();
						savePersona();
					}}
				>
					<fieldset class="field">
						<legend class="cw-label">{t('CARACTÈRE DE L’ASSISTANT')}</legend>
						<div class="segments font-mono">
							{#each [['normal', t('NORMAL')], ['netrunner', t('NETRUNNER')], ['custom', t('PERSONNALISÉ')]] as [value, label] (value)}
								<label class="segment">
									<input
										type="radio"
										class="sr-only"
										name="assistant-persona"
										{value}
										bind:group={personaChoice}
									/>
									<span>{label}</span>
								</label>
							{/each}
						</div>
					</fieldset>
					<p class="persona-desc">
						{#if personaChoice === 'netrunner'}
							{t(
								'Quelques touches d’argot cyberpunk (choom, preem, nova, trait plat…), tout en restant clair et précis pour dépanner.'
							)}
						{:else if personaChoice === 'custom'}
							{t(
								'Décris le ton ou la personnalité souhaitée. Les règles techniques et le format des commandes restent intacts.'
							)}
						{:else}
							{t('Sobre, direct et factuel.')}
						{/if}
					</p>
					{#if personaChoice === 'custom'}
						<label class="persona-custom">
							<span class="sr-only">{t('Consigne de caractère personnalisé')}</span>
							<textarea
								class="font-mono"
								rows="3"
								maxlength={MAX_PERSONA_PROMPT}
								placeholder={t('Ex. : style terminal Unix très sec, ou bienveillant et pédagogue…')}
								bind:value={personaCustom}></textarea>
							<span class="persona-count font-mono text-micro text-label"
								>{personaCustom.length} / {MAX_PERSONA_PROMPT}</span
							>
						</label>
					{/if}
					<p class="persona-note font-mono text-micro text-label">
						{t(
							'Ce choix modifie le ton de toutes les interactions de l’assistant (chat, Discord, Telegram et diagnostics automatiques).'
						)}
					</p>
					<div class="persona-foot">
						<span
							class="persona-status font-mono text-micro"
							class:ok={personaStatus?.ok}
							role="status">{personaStatus?.text ?? ''}</span
						>
						<button
							type="submit"
							class="cw-card-action"
							data-active
							disabled={personaBusy || (personaChoice === 'custom' && !personaCustom.trim())}
							>{t('ENREGISTRER')}</button
						>
					</div>
				</form>
			{:else if journal}
				{#if !journal.length}
					<p class="msg ai intro">
						{t(
							'Journal vide. Chaque conversation y enregistre un résumé (constat et piste proposée) qui me sert de mémoire pour la suivante.'
						)}
					</p>
				{/if}
				{#each journal as entry (entry.id)}
					<div class="msg ai entry">
						<span class="meta font-mono"
							>{when(entry.at)}{entry.services.length
								? ` · ${entry.services.join(', ')}`
								: ''}</span
						>
						{#if entry.subject}<span class="subject">{entry.subject}</span>{/if}
						<span class="line">{entry.text}</span>
						{#if entry.outcome}
							<!-- Ce que la panne de la capture est devenue depuis : ce que la proposition a donné. -->
							<span
								class="meta font-mono outcome"
								class:ok={entry.outcome.ended && !entry.outcome.back}
								class:back={entry.outcome.back}
								>{entry.outcome.back
									? t('Panne revenue le {date}', { date: when(entry.outcome.back) })
									: entry.outcome.ended
										? t('Panne résolue le {date}, non réapparue', {
												date: when(entry.outcome.ended)
											})
										: t('Panne toujours en cours')}</span
							>
						{/if}
						<button
							type="button"
							class="cw-card-action erase"
							aria-label={t('Effacer : {item}', { item: entry.subject || entry.text })}
							onclick={() => erase(entry.id)}>{t('EFFACER')}</button
						>
					</div>
				{/each}
			{:else if !messages.length}
				<p class="msg ai intro">
					{t(
						'Je consulte l’état du homelab, les services, les conteneurs et la boîte noire, en lecture seule. Les commandes que je propose se lancent manuellement dans le shell ; vérifie bien celles en rouge avant de les exécuter.'
					)}
				</p>
			{/if}
			{#each journal ? [] : messages as message, index (index)}
				<div
					class="msg {message.role === 'user'
						? 'me'
						: message.role === 'error'
							? 'ai error'
							: 'ai'}"
				>
					{#each message.text.split('\n') as line, n (n)}
						{#if message.role === 'assistant' && line.startsWith('$ ')}
							<code class="command" class:risky={isRisky(line)}>{line}</code>
						{:else}
							<span class="line">{line}</span>
						{/if}
					{/each}
				</div>
			{/each}
			{#if busy}
				<p class="msg ai typing" role="status">
					<span class="sr-only">{t('L’assistant analyse les données…')}</span><span
						aria-hidden="true"><i></i><i></i><i></i></span
					>
				</p>
			{/if}
		</div>

		<form
			class="ask"
			onsubmit={(event) => {
				event.preventDefault();
				send(draft);
			}}
		>
			<label class="sr-only" for="assistant-question">{t('Ta question')}</label>
			<span class="prompt font-mono" aria-hidden="true">&gt;</span>
			<textarea
				id="assistant-question"
				bind:this={input}
				bind:value={draft}
				rows="1"
				maxlength="4000"
				placeholder={t('Pourquoi Sonarr est tombé cette nuit ?')}
				disabled={!info?.ready}
				onkeydown={(event) => {
					if (event.key === 'Enter' && !event.shiftKey) {
						event.preventDefault();
						send(draft);
					}
				}}></textarea>
			<button
				type="submit"
				class="cw-card-action send"
				data-active
				aria-keyshortcuts="Enter"
				disabled={!info?.ready || busy || !draft.trim()}>{t('ENVOYER')}</button
			>
		</form>
		{#if journal && journalProblem}
			<p class="persona-status m-0 font-mono text-micro" role="alert">✕ {journalProblem}</p>
		{/if}
		<footer class="keys">
			{#if journal}
				<button
					type="button"
					class="cw-card-action"
					class:armed
					disabled={!journal.length}
					onclick={() => erase(null)}
					><span class="swap"
						><span class:off={armed}>{t('TOUT EFFACER')}</span><span class:off={!armed}
							>{t('CONFIRMER')}</span
						></span
					></button
				>
			{:else}
				<button
					type="button"
					class="cw-card-action"
					disabled={!messages.length || busy}
					onclick={restart}>{t('NOUVELLE')}</button
				>
			{/if}
			<button
				type="button"
				class="cw-card-action"
				aria-pressed={!!journal}
				disabled={!info || info.login}
				onclick={toggleJournal}>≡ {t('JOURNAL')}</button
			>
			<button type="button" class="cw-card-action" aria-keyshortcuts="Escape" onclick={close}
				>{t('FERMER')}</button
			>
		</footer>
	</div>
{/if}

<style>
	/* Le cadre des cartes (cw-panel), opaque : la bulle passe devant elles. */
	.bubble {
		--card-bg: #06060a;
		--card-blur: blur(10px);
		--edge-c: color-mix(in srgb, var(--sec) 55%, transparent);
		position: fixed;
		z-index: 70;
		gap: 0.6rem;
		max-width: calc(100vw - 2rem);
		max-height: min(40rem, var(--room, 70vh));
		padding: 0.8rem 0.9rem 0.6rem;
		color: var(--color-ink);
		animation: unfold 0.16s ease-out both;
	}
	@keyframes unfold {
		from {
			opacity: 0;
			transform: translateY(-6px);
			clip-path: inset(0 0 70% 0);
		}
	}
	:global(.still) .bubble,
	:global(.light) .bubble {
		animation: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.bubble {
			animation: none;
		}
	}

	/* En tête : l'engramme dans sa carte d'identité, puis « ASSISTANT › modèle », souligné de deux traits. */
	.head {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		min-width: 0;
	}
	.avatar {
		flex: none;
		width: 4.4rem;
		padding: 0.2rem;
		border: 1px solid color-mix(in srgb, var(--sec) 50%, transparent);
		background:
			repeating-linear-gradient(
				0deg,
				transparent 0 3px,
				color-mix(in srgb, var(--sec) 8%, transparent) 3px 4px
			),
			#000;
		clip-path: polygon(0 0, 100% 0, 100% calc(100% - 0.5rem), calc(100% - 0.5rem) 100%, 0 100%);
	}
	.who {
		flex: 1;
		min-width: 0;
	}
	.gear {
		flex: none;
		align-self: flex-start;
		display: grid;
		place-items: center;
		min-width: var(--hit);
		padding: 0;
	}
	.gear svg {
		width: var(--icon);
		height: var(--icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linejoin: round;
	}
	.persona {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		padding: 0.2rem 0;
	}
	.persona .field {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.persona .segments {
		margin-left: 0;
		width: fit-content;
	}
	.persona-desc,
	.persona-note {
		margin: 0;
		line-height: 1.45;
	}
	.persona-desc {
		color: var(--color-ink);
		font-size: 0.85rem;
	}
	.persona-custom {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.persona-custom textarea {
		width: 100%;
		padding: 0.45rem 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.78rem;
		line-height: 1.4;
		resize: vertical;
	}
	.persona-custom textarea:focus {
		outline: none;
		border-color: var(--acc);
	}
	.persona-count {
		align-self: flex-end;
	}
	.persona-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding-top: 0.35rem;
		border-top: 1px solid var(--color-line-soft);
	}
	.persona-status {
		color: var(--color-red);
	}
	.persona-status.ok {
		color: var(--color-green);
	}
	.crumb {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.15rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		line-height: 1.2;
	}
	.from,
	.model {
		padding-bottom: 0.15rem;
		border-bottom: 2px solid;
	}
	.from {
		color: var(--sec);
	}
	.model {
		min-width: 0;
		overflow-wrap: anywhere;
		color: var(--color-bright);
		border-color: var(--acc);
	}
	.sep {
		color: var(--color-label);
	}
	.state {
		margin: 0.3rem 0 0;
		color: var(--color-label);
		font-size: 0.68rem;
	}

	/* Les messages : ses réponses à gauche, liseré de la seconde couleur, coin coupé en bas à gauche ; tes
	   questions à droite, à l'accent, coin coupé en bas à droite. Liseré en anneau, comme les cartes. */
	.log {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		min-height: 0;
		overflow-y: auto;
		padding-right: 0.4rem;
		scrollbar-width: thin;
		scrollbar-color: var(--acc) transparent;
	}
	.msg {
		--c: var(--sec);
		--n: 0.6rem;
		--w: 1px;
		--d: calc(var(--w) * 0.41421);
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		flex: none;
		max-width: 88%;
		margin: 0;
		padding: 0.45rem 0.75rem 0.55rem;
		color: var(--color-bright);
		font-family: var(--font-display);
		font-size: 1rem;
		font-weight: 500;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.msg::before,
	.msg::after {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.msg::after {
		z-index: -1;
	}
	.ai {
		align-self: flex-start;
	}
	.ai::before {
		background: var(--c);
		clip-path: polygon(
			evenodd,
			0 0,
			100% 0,
			100% 100%,
			var(--n) 100%,
			0 calc(100% - var(--n)),
			0 0,
			var(--w) var(--w),
			calc(100% - var(--w)) var(--w),
			calc(100% - var(--w)) calc(100% - var(--w)),
			calc(var(--n) + var(--d)) calc(100% - var(--w)),
			var(--w) calc(100% - var(--n) - var(--d)),
			var(--w) var(--w)
		);
	}
	.ai::after {
		background: color-mix(in srgb, var(--c) 9%, #04050a);
		clip-path: polygon(0 0, 100% 0, 100% 100%, var(--n) 100%, 0 calc(100% - var(--n)));
	}
	.me {
		--c: var(--acc);
		align-self: flex-end;
	}
	.me::before {
		background: var(--c);
		clip-path: polygon(
			evenodd,
			0 0,
			100% 0,
			100% calc(100% - var(--n)),
			calc(100% - var(--n)) 100%,
			0 100%,
			0 0,
			var(--w) var(--w),
			calc(100% - var(--w)) var(--w),
			calc(100% - var(--w)) calc(100% - var(--n) - var(--d)),
			calc(100% - var(--n) - var(--d)) calc(100% - var(--w)),
			var(--w) calc(100% - var(--w)),
			var(--w) var(--w)
		);
	}
	.me::after {
		background: color-mix(in srgb, var(--c) 14%, #050505);
		clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--n)), calc(100% - var(--n)) 100%, 0 100%);
	}
	.error {
		--c: var(--color-warn);
		color: var(--color-warn);
	}
	.intro {
		color: var(--color-ink);
	}
	.line {
		min-height: 1lh;
		white-space: pre-wrap;
	}
	/* Le journal : la date et les services en petit, le sujet, le résumé, EFFACER au bout. */
	.entry {
		max-width: 100%;
		align-self: stretch;
	}
	.meta {
		color: var(--color-label);
		font-size: 0.68rem;
	}
	.outcome {
		margin-top: 0.2rem;
	}
	.outcome.ok {
		color: var(--sec);
	}
	.outcome.back {
		color: var(--color-warn);
	}
	.subject {
		font-weight: 700;
	}
	.erase {
		align-self: flex-end;
		margin-top: 0.35rem;
	}
	/* Les deux libellés l'un sur l'autre : CONFIRMER tombe sous le pointeur, à la largeur du plus long. */
	.swap {
		display: grid;
	}
	.swap > * {
		grid-area: 1 / 1;
	}
	.swap .off {
		visibility: hidden;
	}
	.armed:not(:disabled),
	.armed:hover:not(:disabled) {
		background: color-mix(in srgb, var(--color-red) 22%, transparent);
		color: var(--color-red);
	}
	.command {
		margin: 0.3rem 0;
		padding: 0.35rem 0.55rem;
		background: #000;
		color: var(--acc);
		font-family: var(--font-mono);
		font-size: 0.8rem;
		white-space: pre-wrap;
		user-select: all;
	}
	.command.risky {
		color: var(--color-red);
		outline: 1px solid var(--color-red);
	}
	/* Il écrit : trois points qui s'allument tour à tour. */
	.typing span {
		display: inline-flex;
		gap: 0.3rem;
		padding-block: 0.3rem;
	}
	.typing i {
		width: 0.4rem;
		height: 0.4rem;
		background: var(--sec);
		animation: dot 0.9s steps(1) infinite;
	}
	.typing i:nth-child(2) {
		animation-delay: 0.3s;
	}
	.typing i:nth-child(3) {
		animation-delay: 0.6s;
	}
	@keyframes dot {
		0% {
			opacity: 1;
		}
		33% {
			opacity: 0.25;
		}
	}
	:global(.still) .typing i,
	:global(.light) .typing i {
		animation: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.typing i {
			animation: none;
		}
	}

	/* La saisie, puis les commandes de la fenêtre, à la forme de celles des cartes (cw-card-action). */
	.ask {
		display: flex;
		align-items: flex-end;
		gap: 0.5rem;
		padding-top: 0.6rem;
		border-top: 1px solid var(--color-line);
	}
	.prompt {
		align-self: center;
		color: var(--acc);
	}
	textarea {
		flex: 1;
		field-sizing: content;
		min-height: var(--hit);
		max-height: 8rem;
		resize: none;
		padding: 0.6rem 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
		font-family: var(--font-display);
		font-size: 1rem;
	}
	textarea:focus-visible {
		outline: none;
		border-color: var(--acc);
	}
	.keys {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.35rem;
	}
	/* ENVOYER à la hauteur du champ, d'un seul bloc même au doigt. */
	.send {
		align-self: stretch;
		min-height: var(--hit);
		padding-inline: 1.3rem;
		border-block: 0;
	}
	.cw-card-action:focus-visible {
		outline: 1px solid var(--acc);
		outline-offset: 2px;
	}
</style>
