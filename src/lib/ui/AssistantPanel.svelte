<script>
	import { tick, untrack } from 'svelte';
	import { isRisky } from '#lib/assistant/chat.js';
	import { assistantPanel } from '#lib/assistant/panel.svelte.js';

	/**
	 * Le chat de l'assistant, à droite de l'écran, sur tous les desks. La conversation vit le temps de la page ;
	 * le serveur appelle le modèle, le navigateur ne voit que les questions et les réponses.
	 */

	/** @typedef {{ role: 'user' | 'assistant' | 'error', text: string }} Message */
	/** @type {string | null} */
	let id = $state(null);
	/** @type {Message[]} */
	let messages = $state([]);
	let draft = $state('');
	let busy = $state(false);
	/** @type {{ login?: boolean, ready?: boolean, message?: string, level?: string, used?: number, budget?: number, name?: string | null } | null} */
	let info = $state(null);
	/** @type {HTMLElement | undefined} */
	let log = $state();
	/** @type {HTMLTextAreaElement | undefined} */
	let input = $state();
	/** @type {Record<string, string>} */
	const LEVELS = { facts: 'FAITS', logs: 'JOURNAUX', all: 'TOUT' };

	async function refresh() {
		const response = await fetch('/api/assistant/chat').catch(() => null);
		info =
			response?.status === 401
				? { login: true }
				: ((await response?.json().catch(() => null)) ?? {
						ready: false,
						message: 'Assistant injoignable.'
					});
	}

	const scroll = () => tick().then(() => log?.scrollTo({ top: log.scrollHeight }));

	/** @param {string} question */
	async function send(question) {
		const text = question.trim();
		if (!text || busy) return;
		messages.push({ role: 'user', text });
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
		} else {
			messages.push({
				role: 'error',
				text:
					result?.message ??
					(response?.status === 401
						? 'Session expirée : reconnecte-toi dans les réglages.'
						: 'Pas de réponse du serveur.')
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

	$effect(() => {
		if (!assistantPanel.open) return;
		untrack(() => {
			refresh();
			tick().then(() => input?.focus());
		});
	});
	// EN PARLER : une nouvelle conversation, sur cette question.
	$effect(() => {
		const ask = assistantPanel.ask;
		if (!assistantPanel.open || !ask) return;
		assistantPanel.ask = '';
		untrack(() => {
			restart();
			send(ask);
		});
	});
</script>

{#if assistantPanel.open}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<aside
		class="drawer"
		aria-label="Chat de l’assistant"
		onkeydown={(event) => {
			if (event.key === 'Escape') assistantPanel.open = false;
		}}
	>
		<div class="bar">
			<span class="cw-tag">ASSISTANT</span>
			<div class="actions cw-chain">
				<button
					type="button"
					class="cw-card-action cw-chain-item"
					disabled={!messages.length || busy}
					onclick={restart}>NOUVELLE</button
				>
				<button
					type="button"
					class="cw-card-action cw-chain-item"
					onclick={() => (assistantPanel.open = false)}>FERMER</button
				>
			</div>
		</div>
		<p class="state font-mono text-micro text-label">
			{#if info?.login}
				Le mot de passe admin ouvre l’assistant : <a href="/settings"
					>connecte-toi dans les réglages</a
				>.
			{:else if info && !info.ready}
				{info.message}
			{:else if info}
				{info.name} · niveau {LEVELS[info.level ?? 'facts']} · {(info.used ?? 0).toLocaleString(
					'fr-FR'
				)}
				/ {(info.budget ?? 0).toLocaleString('fr-FR')} jetons aujourd’hui
			{:else}
				…
			{/if}
		</p>
		<div class="log" bind:this={log} role="log" aria-live="polite">
			{#if !messages.length}
				<p class="hint">
					En lecture seule : il lit l’état, les services, les conteneurs et la boîte noire, puis
					répond. Une commande qu’il propose se lance à la main, dans le shell ; en rouge, elle
					mérite d’être relue.
				</p>
			{/if}
			{#each messages as message, index (index)}
				<div class="message {message.role}">
					{#each message.text.split('\n') as line, n (n)}
						{#if message.role === 'assistant' && line.startsWith('$ ')}
							<code class="command" class:risky={isRisky(line)}>{line}</code>
						{:else}
							<span class="line">{line}</span>
						{/if}
					{/each}
				</div>
			{/each}
			{#if busy}<p class="hint" role="status">Il lit Preemdesk et réfléchit…</p>{/if}
		</div>
		<form
			class="ask"
			onsubmit={(event) => {
				event.preventDefault();
				send(draft);
			}}
		>
			<label class="sr-only" for="assistant-question">Ta question</label>
			<textarea
				id="assistant-question"
				bind:this={input}
				bind:value={draft}
				rows="2"
				maxlength="4000"
				placeholder="Pourquoi Sonarr est tombé cette nuit ?"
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
				disabled={!info?.ready || busy || !draft.trim()}>ENVOYER</button
			>
		</form>
	</aside>
{/if}

<style>
	/* Pas `.assistant` : une réponse porte cette classe, et la règle la posait sur tout le panneau. */
	.drawer {
		position: fixed;
		top: 0;
		right: 0;
		bottom: 0;
		z-index: 70;
		display: flex;
		flex-direction: column;
		width: min(32rem, 100vw);
		border-left: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.6rem 0.8rem;
	}
	.actions {
		margin-left: auto;
	}
	.state {
		margin: 0;
		padding: 0 0.8rem 0.6rem;
		border-bottom: 1px solid rgb(255 255 255 / 0.12);
	}
	.state a {
		color: var(--acc);
	}
	.log {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		padding: 0.8rem;
		scrollbar-width: thin;
	}
	.hint {
		margin: 0;
		color: var(--color-label);
	}
	.message {
		display: flex;
		flex-direction: column;
		max-width: 100%;
		overflow-wrap: anywhere;
	}
	.message.user {
		align-self: flex-end;
		padding: 0.5rem 0.7rem;
		background: rgb(255 255 255 / 0.08);
	}
	.message.error {
		color: var(--color-warn);
	}
	.line {
		min-height: 1lh;
		white-space: pre-wrap;
	}
	.command {
		margin: 0.2rem 0;
		padding: 0.4rem 0.6rem;
		background: #000;
		color: var(--acc);
		font-family: var(--font-mono);
		font-size: 0.85em;
		white-space: pre-wrap;
		user-select: all;
	}
	.command.risky {
		color: var(--color-red);
		outline: 1px solid var(--color-red);
	}
	.ask {
		display: flex;
		gap: 0.5rem;
		padding: 0.8rem;
		border-top: 1px solid rgb(255 255 255 / 0.12);
	}
	textarea {
		flex: 1;
		min-height: 2.75rem;
		resize: none;
		padding: 0.5rem 0.6rem;
		border: 1px solid rgb(255 255 255 / 0.25);
		background: #000;
		color: var(--color-ink);
		font: inherit;
	}
	textarea:focus-visible {
		outline: 1px solid var(--acc);
	}
	.send {
		min-height: var(--hit, 2.75rem);
	}
</style>
