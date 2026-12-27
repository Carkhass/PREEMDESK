<script>
	import { tick } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	import { DEFAULT_NOTE, noteTitle, parseNote, toggleTask } from '#lib/notes.js';
	import Panel from '#lib/ui/Panel.svelte';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', options?: { file?: string } }} */
	let { data, status, options } = $props();

	const file = $derived(options?.file ?? DEFAULT_NOTE);
	const noteSource = $derived(noteTitle(file));
	const remote = $derived(data?.files?.[file]);

	/** La dernière version écrite d'ici : le relevé du serveur peut encore être plus ancien. */
	let saved = $state(/** @type {{ file: string, text: string, mtime: number } | null} */ (null));
	const note = $derived(
		saved && saved.file === file && (!remote || saved.mtime >= remote.mtime) ? saved : remote
	);
	const blocks = $derived(parseNote(note?.text ?? ''));
	const writable = $derived(Boolean(data?.writable) && Boolean(note) && !note?.tooBig);

	/** Le texte en cours d'édition ; `null` en lecture. @type {string | null} */
	let draft = $state(null);
	/** La date de la version ouverte : si le fichier a bougé depuis, rien n'est écrasé sans le dire. */
	let opened = 0;
	let busy = $state(false);
	let conflict = $state(false);
	let problem = $state('');
	/** @type {HTMLTextAreaElement | undefined} */
	let area = $state();

	async function startEditing() {
		draft = note?.text ?? '';
		opened = note?.mtime ?? 0;
		conflict = false;
		problem = '';
		await tick();
		area?.focus();
	}

	function stopEditing() {
		draft = null;
		conflict = false;
		problem = '';
	}

	/**
	 * @param {string} text
	 * @param {number} mtime
	 * @param {boolean} [force]
	 * @returns {Promise<boolean>} Vrai si la note est écrite.
	 */
	async function write(text, mtime, force = false) {
		busy = true;
		problem = '';
		try {
			const response = await fetch('/api/notes', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ file, text, mtime, force })
			});
			if (response.status === 409) {
				conflict = true;
				return false;
			}
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const result = await response.json();
			saved = { file, text, mtime: result.mtime };
			return true;
		} catch {
			problem = t('La note n’a pas pu être écrite.');
			return false;
		} finally {
			busy = false;
		}
	}

	async function commit() {
		if (draft === null || busy) return;
		if (await write(draft, opened, conflict)) stopEditing();
	}

	/** @param {number} line */
	async function toggle(line) {
		if (!writable || busy || !note) return;
		await write(toggleTask(note.text, line), note.mtime);
		// Une coche sur une version dépassée : le prochain relevé montre la bonne.
		conflict = false;
	}

	/** @param {KeyboardEvent} event */
	function onkeydown(event) {
		if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
			event.preventDefault();
			commit();
		}
		// Échap ne jette jamais un texte modifié : ANNULER est là pour ça.
		if (event.key === 'Escape' && draft === (note?.text ?? '')) stopEditing();
	}
</script>

{#snippet inline(/** @type {import('#lib/notes.js').Inline[]} */ parts)}
	{#each parts as part, i (i)}{#if part.t === 'link'}<a
				href={part.href}
				target="_blank"
				rel="noopener noreferrer"
				data-external>{part.v}</a
			>{:else if part.t === 'bold'}<strong>{part.v}</strong>{:else if part.t === 'italic'}<em
				>{part.v}</em
			>{:else if part.t === 'strike'}<s>{part.v}</s>{:else if part.t === 'code'}<code>{part.v}</code
			>{:else if part.t === 'wiki'}<span class="wiki">{part.v}</span>{:else}{part.v}{/if}{/each}
{/snippet}

{#snippet tagAction()}
	{#if writable}
		<!-- Un seul bouton : VALIDER apparaît à la place d'ÉDITER, sous le pointeur. -->
		<button
			type="button"
			class="cw-card-action"
			disabled={busy}
			onclick={draft === null ? startEditing : commit}
			>{draft === null ? t('ÉDITER') : conflict ? t('ÉCRASER') : t('VALIDER')}</button
		>
		{#if draft !== null}
			<button type="button" class="cw-card-action" disabled={busy} onclick={stopEditing}
				>{t('ANNULER')}</button
			>
		{/if}
	{/if}
{/snippet}

<Panel
	tag={t('NOTES')}
	source={noteSource && noteSource.toUpperCase() !== t('NOTES').toUpperCase()
		? noteSource
		: undefined}
	{status}
	hasData={!!data}
	{tagAction}
>
	{#if conflict && draft !== null}
		<p class="alert font-mono" role="alert">
			{t(
				'Cette note a changé ailleurs depuis son ouverture. ÉCRASER remplace l’autre version, ANNULER la garde.'
			)}
		</p>
	{/if}
	{#if problem}<p class="alert font-mono" role="alert">{problem}</p>{/if}

	{#if draft !== null}
		<textarea
			bind:this={area}
			bind:value={draft}
			{onkeydown}
			class="editor font-mono"
			aria-label={t('Texte de la note, en Markdown')}
			spellcheck="false"></textarea>
	{:else if data?.hidden}
		<p class="empty font-mono">{t('Notes masquées hors du réseau local.')}</p>
	{:else if !note}
		<p class="empty font-mono">
			{t('Fichier invalide : `options.file` attend un chemin relatif en .md.')}
		</p>
	{:else if note.tooBig}
		<p class="empty font-mono">{t('Cette note est trop lourde pour une carte.')}</p>
	{:else if !blocks.length}
		<p class="empty font-mono">
			{writable ? t('Aucune note pour le moment. ÉDITER pour en écrire une.') : t('Aucune note.')}
		</p>
	{:else}
		<div class="note" data-search>
			{#each blocks as block, i (i)}
				{#if block.type === 'heading'}
					<p class="heading" class:big={block.level === 1}>{@render inline(block.parts)}</p>
				{:else if block.type === 'task'}
					<label class="task" class:done={block.checked} style="--depth:{block.depth}">
						<input
							type="checkbox"
							checked={block.checked}
							disabled={!writable || busy}
							onchange={() => toggle(block.line)}
						/>
						<span>{@render inline(block.parts)}</span>
					</label>
				{:else if block.type === 'item'}
					<p class="item" style="--depth:{block.depth}">
						<span class="mark" aria-hidden="true">{block.mark}</span>
						<span>{@render inline(block.parts)}</span>
					</p>
				{:else if block.type === 'quote'}
					<blockquote>{@render inline(block.parts)}</blockquote>
				{:else if block.type === 'code'}
					<pre class="font-mono">{block.text}</pre>
				{:else if block.type === 'rule'}
					<hr />
				{:else}
					<p>{@render inline(block.parts)}</p>
				{/if}
			{/each}
		</div>
	{/if}
</Panel>

<style>
	/* Une note longue défile dans sa carte, partout où sa hauteur est imposée (plateau, scène des étiquettes). */
	.note {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		color: var(--color-ink);
		font-size: 0.9rem;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.note p,
	blockquote,
	pre {
		margin: 0;
	}
	.heading {
		margin-top: 0.3rem;
		color: var(--color-bright);
		font-family: var(--font-display);
		font-size: 1.05rem;
		font-weight: 700;
		letter-spacing: 0.04em;
	}
	.heading.big {
		color: var(--acc);
		font-size: 1.25rem;
	}
	.heading:first-child {
		margin-top: 0;
	}
	.item,
	.task {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		padding-left: calc(var(--depth, 0) * 1.1rem);
	}
	.task {
		cursor: pointer;
	}
	.task input {
		flex: none;
		width: 0.9rem;
		height: 0.9rem;
		margin: 0;
		accent-color: var(--acc);
		cursor: inherit;
		translate: 0 0.1rem;
	}
	.task input:disabled {
		cursor: default;
	}
	.task.done span {
		color: var(--color-label);
		text-decoration: line-through;
	}
	.mark {
		flex: none;
		color: var(--acc);
		font-family: var(--font-mono);
		font-size: 0.8rem;
	}
	blockquote {
		padding-left: 0.6rem;
		border-left: 2px solid var(--color-line);
		color: var(--color-label);
	}
	pre {
		padding: 0.4rem 0.6rem;
		overflow-x: auto;
		background: rgb(255 255 255 / 0.06);
		font-size: 0.78rem;
		overflow-wrap: normal;
	}
	code {
		padding: 0 0.25rem;
		background: rgb(255 255 255 / 0.08);
		font-family: var(--font-mono);
		font-size: 0.85em;
	}
	hr {
		width: 100%;
		margin: 0.2rem 0;
		border: 0;
		border-top: 1px solid var(--color-line);
	}
	strong {
		color: var(--color-bright);
	}
	.wiki {
		color: var(--sec);
	}
	.note a {
		color: var(--acc);
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}
	.empty {
		margin: 0;
		color: var(--color-label);
		font-size: 0.78rem;
	}
	.alert {
		margin: 0 0 0.4rem;
		color: var(--color-red);
		font-size: 0.72rem;
	}
	.editor {
		display: block;
		width: 100%;
		height: 100%;
		min-height: 6rem;
		padding: 0.5rem 0.6rem;
		resize: none;
		border: 1px solid var(--color-line);
		background: rgb(0 0 0 / 0.45);
		color: var(--color-bright);
		font-size: 0.82rem;
		line-height: 1.4;
	}
	.editor:focus-visible {
		outline: 1px solid var(--acc);
		outline-offset: -1px;
	}
	/* Au doigt : 44 px par tâche, et un texte que le téléphone ne zoome pas. */
	@media (pointer: coarse) {
		.task {
			align-items: center;
			min-height: 44px;
		}
		.task input {
			width: 1.2rem;
			height: 1.2rem;
			translate: none;
		}
		.editor {
			font-size: 1rem;
		}
	}
</style>
