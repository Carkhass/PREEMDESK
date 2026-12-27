<script>
	import { onMount, tick, untrack } from 'svelte';
	import { appendLiveLines, MASK } from '#lib/blackbox/logs.js';
	import { locale, t } from '#lib/i18n/t.js';

	/**
	 * Lecteur de journaux en direct pour un conteneur Docker ou Portainer.
	 * Interroge `/api/containers/<source>/<name>/logs` toutes les 2 s tant que la fenêtre est ouverte,
	 * active et non mise en pause. Réseau local et session admin uniquement ; secrets masqués côté serveur.
	 * @type {{ source: string, name: string, onclose: () => void }}
	 */
	let { source, name, onclose } = $props();

	const EVERY_MS = 2000;
	const MAX_LINES = 1000;
	const TAIL_CHOICES = [100, 200, 500, 1000];

	/** @typedef {{ t: number, text: string, err: boolean }} LogLine */

	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();
	/** @type {HTMLOListElement | undefined} */
	let list = $state();
	/** @type {LogLine[]} */
	let rows = $state([]);
	let loading = $state(true);
	let locked = $state(false);
	let unlockable = $state(false);
	let password = $state('');
	let denied = $state('');
	let problem = $state('');
	let paused = $state(false);
	let follow = $state(true);
	let filter = $state('');
	let tail = $state(200);
	let copied = $state(false);
	const uid = $props.id();

	let lastT = 0;
	/** @type {Map<string, number>} */
	let seenAtLast = new Map();
	let initialized = false;
	let inFlight = false;
	let gen = 0;

	onMount(() => {
		filter = '';
		dialog?.showModal();
	});

	/** @param {number} ts */
	const clock = (ts) => new Date(ts).toLocaleTimeString(locale());

	const visible = $derived.by(() => {
		const needle = filter.trim().toLowerCase();
		if (!needle) return rows;
		return rows.filter((row) => row.text.toLowerCase().includes(needle));
	});

	async function scrollBottom() {
		await tick();
		if (list && follow) list.scrollTop = list.scrollHeight;
	}

	function onScroll() {
		if (!list) return;
		follow = list.scrollHeight - list.scrollTop - list.clientHeight < 28;
	}

	function jumpBottom() {
		follow = true;
		if (list) list.scrollTop = list.scrollHeight;
	}

	/**
	 * @param {boolean} reset
	 * @param {AbortSignal} [signal]
	 */
	async function poll(reset, signal) {
		if (!reset && inFlight) return;
		const mine = reset ? ++gen : gen;
		inFlight = true;
		try {
			const params = new URLSearchParams();
			if (reset || !initialized || !lastT) {
				params.set('tail', String(tail));
				params.set('since', '0');
			} else {
				// 1 s de marge : `since` de Docker est en secondes entières ; `appendLiveLines` dédoublonne.
				params.set('since', String(Math.max(0, Math.floor(lastT / 1000) - 1)));
				params.set('tail', '500');
			}
			const url = `/api/containers/${encodeURIComponent(source)}/${encodeURIComponent(name)}/logs?${params}`;
			const response = await fetch(url, { signal, cache: 'no-store' });
			if (mine !== gen) return;
			const body = await response.json().catch(() => null);
			if (mine !== gen) return;
			if (response.status === 401) {
				locked = true;
				unlockable = !!body?.unlockable;
				loading = false;
				problem = '';
				return;
			}
			if (!response.ok) {
				problem =
					body?.message ??
					t('Impossible de lire les journaux (HTTP {status}).', { status: response.status });
				loading = false;
				return;
			}
			locked = false;
			problem = '';
			loading = false;
			/** @type {LogLine[]} */
			const incoming = Array.isArray(body?.lines) ? body.lines : [];
			if (reset || !initialized) {
				const next = appendLiveLines([], incoming, { max: MAX_LINES });
				rows = next.lines;
				lastT = next.lastT;
				seenAtLast = next.seenAtLast;
				initialized = true;
				if (follow) await scrollBottom();
			} else {
				const next = appendLiveLines(rows, incoming, { lastT, seenAtLast, max: MAX_LINES });
				if (next.added) {
					rows = next.lines;
					lastT = next.lastT;
					seenAtLast = next.seenAtLast;
					if (follow) await scrollBottom();
				}
			}
		} catch (error) {
			if (signal?.aborted || mine !== gen) return;
			problem = t('Source Docker ou Portainer injoignable.');
			loading = false;
		} finally {
			if (mine === gen) inFlight = false;
		}
	}

	$effect(() => {
		void source;
		void name;
		void tail;
		const controller = new AbortController();
		untrack(() => {
			rows = [];
			lastT = 0;
			seenAtLast = new Map();
			initialized = false;
			loading = true;
			problem = '';
			follow = true;
			poll(true, controller.signal);
		});
		const timer = setInterval(() => {
			if (!paused && !locked && !document.hidden) poll(false, controller.signal);
		}, EVERY_MS);
		return () => {
			controller.abort();
			clearInterval(timer);
		};
	});

	function togglePause() {
		paused = !paused;
		if (!paused && !locked) poll(!initialized);
	}

	function clear() {
		rows = [];
		lastT = Math.max(lastT, Date.now());
		seenAtLast = new Map();
	}

	async function copy() {
		const text = visible.map((row) => `${clock(row.t)} ${row.text}`).join('\n');
		if (!text) return;
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// Presse-papiers refusé (contexte non sécurisé ou permission absente).
		}
	}

	/** @param {SubmitEvent} event */
	async function unlock(event) {
		event.preventDefault();
		denied = '';
		const response = await fetch('/api/settings/session', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ password })
		}).catch(() => null);
		password = '';
		if (response?.ok) {
			locked = false;
			loading = true;
			await poll(!initialized);
		} else {
			denied = (await response?.json().catch(() => null))?.message ?? t('Connexion impossible.');
		}
	}
</script>

{#snippet masked(/** @type {string} */ text)}
	{#each text.split(MASK) as part, i (i)}{#if i}<span class="mask">{t('MASQUÉ')}</span
			>{/if}{part}{/each}
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	class="logs-dialog"
	aria-label={t('Journal de {name}', { name })}
	{onclose}
	onclick={(event) => {
		if (event.target === dialog) dialog?.close();
	}}
>
	<header class="bar">
		<span class="cw-tag">LOGS</span>
		<span class="who font-mono">
			<b class="cname">{name}</b>
			<span class="src">{source}</span>
		</span>
		<div class="actions">
			{#if !locked}
				<label class="sr-only" for="{uid}-filter">{t('Filtrer les journaux')}</label>
				<input
					id="{uid}-filter"
					class="filter font-mono"
					type="search"
					placeholder={t('Filtrer…')}
					bind:value={filter}
				/>
				<label class="sr-only" for="{uid}-tail">{t('Nombre de lignes')}</label>
				<select id="{uid}-tail" class="tail font-mono" bind:value={tail}>
					{#each TAIL_CHOICES as count (count)}
						<option value={count}>{count}</option>
					{/each}
				</select>
				<button type="button" class="cw-card-action" aria-pressed={paused} onclick={togglePause}>
					{paused ? t('REPRENDRE') : t('PAUSE')}
				</button>
				<button type="button" class="cw-card-action" onclick={clear} disabled={!rows.length}>
					{t('VIDER')}
				</button>
				<button type="button" class="cw-card-action" onclick={copy} disabled={!visible.length}>
					{copied ? t('COPIÉ') : t('COPIER')}
				</button>
			{/if}
			<button
				type="button"
				class="cw-card-action close"
				aria-label={t('Fermer')}
				onclick={() => dialog?.close()}>✕</button
			>
		</div>
	</header>

	{#if locked}
		<form class="locked" onsubmit={unlock}>
			<b class="font-mono">LOCKED</b>
			<p>{t('Les journaux en direct demandent le mot de passe admin.')}</p>
			{#if unlockable}
				<label class="sr-only" for="{uid}-password">{t('Mot de passe admin')}</label>
				<input
					id="{uid}-password"
					class="font-mono"
					type="password"
					placeholder={t('Mot de passe admin')}
					autocomplete="current-password"
					bind:value={password}
				/>
				<button type="submit" class="cw-card-action" data-active disabled={!password}>
					{t('DÉVERROUILLER')}
				</button>
			{:else}
				<a class="link" href="/settings">{t('Créer le mot de passe admin')}</a>
			{/if}
			{#if denied}<p class="cw-alert-text" role="alert">{denied}</p>{/if}
		</form>
	{:else}
		{#if problem}
			<p class="problem font-mono" role="alert">{problem}</p>
		{/if}
		<div class="body">
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<ol
				class="lines font-mono"
				bind:this={list}
				tabindex="0"
				aria-label={t('Journal de {name}', { name })}
				onscroll={onScroll}
			>
				{#each visible as row, i (`${row.t}|${i}`)}
					<li class:err={row.err}>
						<time>{clock(row.t)}</time>
						<span class="txt">{@render masked(row.text)}</span>
					</li>
				{:else}
					<li class="empty">
						{#if loading}
							{t('Chargement…')}
						{:else if filter.trim()}
							{t('Aucune ligne ne correspond au filtre.')}
						{:else}
							{t('Aucune ligne pour l’instant.')}
						{/if}
					</li>
				{/each}
			</ol>
			{#if !follow && visible.length}
				<button type="button" class="jump cw-card-action font-mono" onclick={jumpBottom}>
					↓ {t('SUIVRE')}
				</button>
			{/if}
		</div>
		<footer class="status font-mono">
			<span class="live" class:off={paused}>
				<i aria-hidden="true"></i>
				{paused ? t('EN PAUSE') : t('EN DIRECT · 2 s')}
			</span>
			<span>
				{#if filter.trim()}
					{t('{shown} / {total} lignes', { shown: visible.length, total: rows.length })}
				{:else}
					{t('{n} lignes', { n: rows.length })}
				{/if}
			</span>
			<span class="note">{t('Secrets masqués')}</span>
		</footer>
	{/if}
</dialog>

<style>
	.logs-dialog {
		position: fixed;
		inset: 4vh 4vw;
		width: auto;
		max-width: 96rem;
		height: auto;
		max-height: none;
		margin: auto;
		padding: 0;
		overflow: hidden;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
		clip-path: polygon(
			12px 0,
			100% 0,
			100% calc(100% - 12px),
			calc(100% - 12px) 100%,
			0 100%,
			0 12px
		);
	}
	.logs-dialog[open] {
		display: flex;
		flex-direction: column;
	}
	.logs-dialog::backdrop {
		background: rgb(0 0 0 / 0.72);
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
		padding: 0.55rem 0.8rem;
		border-bottom: 1px solid var(--color-line);
	}
	.who {
		display: inline-flex;
		align-items: baseline;
		gap: 0.5rem;
		min-width: 0;
		font-size: 0.85rem;
	}
	.cname {
		color: var(--color-bright);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.src {
		color: var(--color-label);
		font-size: var(--text-micro);
		text-transform: uppercase;
		letter-spacing: 0.1em;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
		margin-left: auto;
	}
	.filter,
	.tail {
		min-height: 1.85rem;
		padding: 0 0.5rem;
		border: 1px solid #2a2a2a;
		background: #000;
		color: var(--color-bright);
		font-size: 0.75rem;
	}
	.filter {
		width: min(14rem, 42vw);
	}
	.filter::placeholder {
		color: var(--color-label);
	}
	.tail {
		cursor: pointer;
	}
	.close {
		color: var(--color-bright);
	}
	.body {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.lines {
		flex: 1;
		min-height: 0;
		margin: 0;
		padding: 0.5rem 0.75rem;
		list-style: none;
		overflow-y: auto;
		font-size: 0.75rem;
		line-height: 1.45;
		scrollbar-width: thin;
	}
	.lines li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.75rem;
		padding: 0.08rem 0.35rem;
		border-left: 2px solid transparent;
	}
	.lines li:hover {
		background: rgb(255 255 255 / 0.04);
	}
	.lines li.err {
		border-left-color: var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 8%, transparent);
	}
	.lines li.err .txt {
		color: var(--color-bright);
	}
	.lines time {
		color: var(--color-label);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		user-select: none;
	}
	.lines .txt {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.lines .empty {
		display: block;
		padding: 2rem 0.5rem;
		color: var(--color-label);
		text-align: center;
	}
	.mask {
		padding: 0 0.3em;
		background: #333;
		color: #ddd;
	}
	.jump {
		position: absolute;
		right: 1rem;
		bottom: 0.8rem;
		background: #000;
		border: 1px solid var(--acc);
		color: var(--acc);
	}
	.problem {
		margin: 0;
		padding: 0.45rem 0.8rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-red) 45%, transparent);
		background: color-mix(in srgb, var(--color-red) 10%, transparent);
		color: var(--color-red);
		font-size: 0.75rem;
	}
	.status {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1.2rem;
		padding: 0.4rem 0.8rem;
		border-top: 1px solid var(--color-line);
		color: var(--color-label);
		font-size: var(--text-micro);
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.live {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--color-green);
	}
	.live i {
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 50%;
		background: currentColor;
		animation: pulse 1.8s ease-in-out infinite;
	}
	.live.off {
		color: var(--color-warn);
	}
	.live.off i {
		animation: none;
	}
	.note {
		margin-left: auto;
	}
	.locked {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: center;
		gap: 0.75rem;
		padding: 2rem;
	}
	.locked b {
		color: var(--acc);
		font-size: 1.5rem;
		letter-spacing: 0.2em;
	}
	.locked p {
		margin: 0;
		color: var(--color-label);
		font-size: 0.85rem;
	}
	.locked input {
		min-height: var(--hit);
		width: min(100%, 18rem);
		padding: 0 0.6rem;
		border: 1px solid #2a2a2a;
		background: #000;
		color: var(--color-bright);
	}
	.link {
		color: var(--acc);
		text-decoration: underline;
	}
	@keyframes pulse {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.3;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.live i {
			animation: none;
		}
	}
	@media (pointer: coarse) {
		.filter,
		.tail {
			min-height: var(--hit);
		}
	}
</style>
