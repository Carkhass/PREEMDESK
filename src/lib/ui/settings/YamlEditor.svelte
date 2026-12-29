<script>
	import { onMount, untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';
	import YamlBackups from './YamlBackups.svelte';

	/**
	 * Le fichier de config en entier, pour qui préfère le YAML aux fiches. Chaque frappe est vérifiée
	 * par le serveur, qui seul connaît `.env` ; rien ne s'écrit tant qu'une erreur reste.
	 * L'éditeur (CodeMirror) ne se charge qu'à l'ouverture de cet onglet.
	 * @type {{ active: boolean, pageRevision: number }}
	 */
	let { active, pageRevision } = $props();

	/** @typedef {{ key: string, line: number | null, message: string }} ConfigError */

	const CHECK_DELAY_MS = 600;

	/** @type {HTMLDivElement} */
	let host;
	/** @type {import('@codemirror/view').EditorView | undefined} */
	let view;
	/** @type {((text: string) => import('@codemirror/state').EditorState) | undefined} */
	let makeState;
	/** @type {typeof import('@codemirror/lint').setDiagnostics | undefined} */
	let setDiagnostics;

	let phase = $state(/** @type {'loading' | 'ready' | 'blocked' | 'failed'} */ ('loading'));
	let blocked = $state(/** @type {ConfigError[]} */ ([]));
	let errors = $state(/** @type {ConfigError[]} */ ([]));
	let dirty = $state(false);
	let checking = $state(false);
	let saving = $state(false);
	let conflict = $state(false);
	let notice = $state('');
	let revision = $state(0);
	/** La sauvegarde chargée par RESTAURER, jusqu'à l'enregistrement : le serveur s'y fie pour ses références. */
	let restoredFrom = $state(/** @type {string | null} */ (null));
	let original = '';
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer;

	const text = () => view?.state.doc.toString() ?? '';

	/** @param {ConfigError[]} list */
	function mark(list) {
		errors = list;
		if (!view || !setDiagnostics) return;
		const doc = view.state.doc;
		const diagnostics = list.map(({ key, line, message }) => {
			const at = doc.line(Math.min(Math.max(line ?? 1, 1), doc.lines));
			return {
				from: at.from,
				to: at.to,
				severity: /** @type {const} */ ('error'),
				message: t('{name} : {message}', { name: key, message })
			};
		});
		view.dispatch(setDiagnostics(view.state, diagnostics));
	}

	/** @param {boolean} save */
	async function post(save) {
		const sent = text();
		const response = await fetch('/api/settings/yaml', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				revision,
				text: sent,
				save,
				...(restoredFrom ? { restoredFrom } : {})
			})
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		return { status: response?.status ?? 0, result, sent };
	}

	async function check() {
		clearTimeout(timer);
		checking = true;
		const { status, result, sent } = await post(false);
		checking = false;
		if (status === 401) return invalidateAll();
		// Le texte a changé pendant la vérification : une autre est déjà prévue.
		if (sent !== text() || !result) return;
		mark(result.errors ?? []);
	}

	function scheduleCheck() {
		clearTimeout(timer);
		timer = setTimeout(check, CHECK_DELAY_MS);
	}

	async function save() {
		if (saving || !view) return true;
		clearTimeout(timer);
		saving = true;
		notice = '';
		const { status, result, sent } = await post(true);
		saving = false;
		if (status === 401) {
			await invalidateAll();
		} else if (status === 409) {
			conflict = true;
		} else if (result?.saved) {
			original = sent;
			revision = result.revision;
			restoredFrom = null;
			dirty = sent !== text();
			mark([]);
			notice = t('Enregistré. L’ancienne version est dans les sauvegardes, plus bas.');
			await invalidateAll();
		} else if (result?.errors) {
			mark(result.errors);
			const first = result.errors[0];
			notice = first
				? t('Rien n’a été écrit ({line}{key} : {message}).', {
						line: first.line ? `L${first.line} · ` : '',
						key: first.key,
						message: first.message
					})
				: t('Rien n’a été écrit : corrige les lignes signalées.');
		} else {
			notice = t('Enregistrement refusé ({reason}).', {
				reason: status || t('serveur injoignable')
			});
		}
		return true;
	}

	/** @param {boolean} [discard] RECHARGER : les modifications en cours sont abandonnées. */
	async function load(discard = false) {
		const response = await fetch('/api/settings/yaml').catch(() => null);
		if (response?.status === 401) return invalidateAll();
		const result = await response?.json().catch(() => null);
		// Une frappe pendant la relecture : elle passe avant, l'enregistrement dira le conflit.
		if (dirty && !discard) return;
		dirty = false;
		if (!response?.ok || !result) {
			phase = 'failed';
			return;
		}
		revision = result.revision;
		conflict = false;
		notice = '';
		if (result.blocked.length) {
			blocked = result.blocked;
			phase = 'blocked';
			return;
		}
		blocked = [];
		original = result.text;
		view?.setState(/** @type {NonNullable<typeof makeState>} */ (makeState)(result.text));
		phase = 'ready';
		await check();
	}

	/** Revient au fichier enregistré, en une étape que Ctrl+Z peut défaire. */
	function revert() {
		if (!view) return;
		restoredFrom = null;
		view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: original } });
		notice = '';
		view.focus();
	}

	/**
	 * Charge une sauvegarde dans l'éditeur, en une étape que Ctrl+Z peut défaire : rien ne s'écrit avant
	 * ENREGISTRER, avec les vérifications habituelles.
	 * @param {string} file
	 * @param {string} content
	 * @param {string} label
	 */
	function restore(file, content, label) {
		if (!view || phase !== 'ready') return;
		view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: content } });
		restoredFrom = file;
		notice = t(
			'Version « {label} » chargée : relis-la, puis clique sur ENREGISTRER. Ctrl+Z revient en arrière.',
			{ label }
		);
		host.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	}

	/** @param {number | null} line */
	function jump(line) {
		if (!view || !line) return;
		const at = view.state.doc.line(Math.min(line, view.state.doc.lines));
		view.dispatch({ selection: { anchor: at.from }, scrollIntoView: true });
		view.focus();
	}

	onMount(() => {
		let cancelled = false;
		(async () => {
			const [{ basicSetup }, { EditorView, keymap }, { EditorState }, { indentWithTab }, cm] =
				await Promise.all([
					import('codemirror'),
					import('@codemirror/view'),
					import('@codemirror/state'),
					import('@codemirror/commands'),
					Promise.all([
						import('@codemirror/lang-yaml'),
						import('@codemirror/lint'),
						import('@codemirror/language'),
						import('@lezer/highlight'),
						import('./yaml-help.js')
					])
				]);
			if (cancelled) return;
			const [
				{ yaml },
				lint,
				{ HighlightStyle, indentUnit, syntaxHighlighting },
				{ tags },
				{ yamlHelp }
			] = cm;
			setDiagnostics = lint.setDiagnostics;

			const style = HighlightStyle.define([
				{ tag: tags.definition(tags.propertyName), color: 'var(--acc)' },
				{ tag: tags.lineComment, color: 'var(--color-label)', fontStyle: 'italic' },
				{ tag: tags.string, color: 'var(--color-green)' },
				{ tag: tags.special(tags.string), color: 'var(--color-green)' },
				{ tag: [tags.labelName, tags.typeName], color: 'var(--color-pink)' },
				{ tag: [tags.separator, tags.meta], color: 'var(--color-label)' },
				{ tag: tags.content, color: 'var(--color-bright)' }
			]);

			makeState = (doc) =>
				EditorState.create({
					doc,
					extensions: [
						basicSetup,
						yaml(),
						yamlHelp,
						lint.lintGutter(),
						indentUnit.of('  '),
						EditorState.tabSize.of(2),
						syntaxHighlighting(style),
						keymap.of([
							{ key: 'Mod-s', preventDefault: true, run: () => (save(), true) },
							indentWithTab
						]),
						EditorView.contentAttributes.of({ 'aria-label': t('Fichier de configuration YAML') }),
						EditorView.updateListener.of((update) => {
							if (!update.docChanged) return;
							dirty = update.state.doc.toString() !== original;
							conflict = false;
							scheduleCheck();
						})
					]
				});
			view = new EditorView({ parent: host, state: makeState('') });
			await load();
		})().catch(() => (phase = 'failed'));

		/** @param {BeforeUnloadEvent} event */
		const guard = (event) => {
			if (dirty) event.preventDefault();
		};
		window.addEventListener('beforeunload', guard);
		return () => {
			cancelled = true;
			clearTimeout(timer);
			window.removeEventListener('beforeunload', guard);
			view?.destroy();
		};
	});

	// Une fiche de l'onglet API a écrit le fichier : sans modification en cours, on relit, même bloqué ou après
	// une lecture ratée. Une relecture qui laisse la même phase ne relance pas l'effet.
	$effect(() => {
		if (active && pageRevision !== untrack(() => revision) && phase !== 'loading' && !dirty && view)
			load();
	});

	const status = $derived(
		saving
			? t('Enregistrement…')
			: checking
				? t('Vérification…')
				: errors.length
					? t({ one: '{n} erreur', other: '{n} erreurs' }, { n: errors.length })
					: dirty
						? t('Valide, non enregistré')
						: t('Valide, enregistré')
	);
</script>

<div class="yaml">
	<p class="intro">{t('settings.yaml.intro')}</p>

	{#if phase === 'blocked'}
		<Panel tag={t('CLÉS EN CLAIR')} tagColor="var(--color-warn)">
			<p class="text">{t('settings.yaml.blocked')}</p>
			<ul class="issues">
				{#each blocked as issue (issue.key)}
					<li class="issue font-mono">
						<span class="where">{issue.line ? `L${issue.line}` : '—'}</span>
						<span>{issue.key}</span>
					</li>
				{/each}
			</ul>
		</Panel>
	{:else if phase === 'failed'}
		<Panel tag={t('FICHIER YAML')} status="down" hasData={false}>
			<p class="text">{t('Lecture impossible.')}</p>
		</Panel>
	{/if}

	<div class:hidden={phase === 'blocked' || phase === 'failed'}>
		<Panel tag={t('FICHIER YAML')}>
			{#snippet aside()}
				<p
					class="status font-mono"
					class:bad={errors.length}
					class:pending={dirty && !errors.length}
					role="status"
				>
					{phase === 'loading' ? t('Chargement…') : status}
				</p>
			{/snippet}
			<div class="editor" bind:this={host}></div>

			{#if errors.length}
				<ul class="issues" aria-label={t('Erreurs')}>
					{#each errors as issue, i (`${issue.key}-${issue.line}-${i}`)}
						<li>
							<button
								type="button"
								class="issue jump font-mono"
								disabled={!issue.line}
								onclick={() => jump(issue.line)}
							>
								<span class="where">{issue.line ? `L${issue.line}` : '—'}</span>
								<span class="key">{issue.key}</span>
								<span class="what">{issue.message}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}

			<div class="foot">
				<p class="notice font-mono" role="status">
					{#if conflict}
						{t(
							'Le fichier a changé ailleurs depuis son ouverture. Clique sur RECHARGER pour reprendre la version du disque et abandonner tes modifications.'
						)}
					{:else}
						{notice}
					{/if}
				</p>
				<div class="cw-chain">
					{#if conflict}
						<button type="button" class="cmd cw-chain-item" onclick={() => load(true)}
							>{t('RECHARGER')}</button
						>
					{/if}
					<button
						type="button"
						class="cmd cw-chain-item"
						disabled={!dirty || saving}
						onclick={revert}>{t('ANNULER LES MODIFICATIONS')}</button
					>
					<button
						type="button"
						class="cmd save cw-chain-item"
						disabled={!dirty || saving || conflict || phase !== 'ready'}
						onclick={save}>{t('ENREGISTRER')}</button
					>
				</div>
			</div>
		</Panel>
	</div>

	{#if phase === 'ready'}
		<YamlBackups revision={pageRevision + revision} onrestore={restore} />
	{/if}
</div>

<style>
	.yaml {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.hidden {
		display: none;
	}
	.intro {
		max-width: 70ch;
		margin: 0;
		color: var(--color-ink);
		font-size: 0.95rem;
	}
	.text {
		margin: 0;
		color: var(--color-ink);
	}
	.status {
		margin: 0;
		color: var(--color-green);
		font-size: 0.75rem;
	}
	.status.pending {
		color: var(--color-warn);
	}
	.status.bad {
		color: var(--color-red);
	}
	.editor {
		height: max(22rem, calc(100dvh - 22rem));
		border: 1px solid var(--color-line);
		background: #000;
	}
	.editor :global(.cm-editor) {
		height: 100%;
		color: var(--color-bright);
		font-size: 0.82rem;
	}
	.editor :global(.cm-editor.cm-focused) {
		outline: 1px solid var(--acc);
	}
	.editor :global(.cm-scroller) {
		overflow-x: auto;
		font-family: var(--font-mono);
		line-height: 1.55;
	}
	.editor :global(.cm-content) {
		caret-color: var(--acc);
	}
	.editor :global(.cm-cursor) {
		border-left-color: var(--acc);
	}
	.editor :global(.cm-gutters) {
		position: sticky;
		left: 0;
		z-index: 2;
		border-right: 1px solid var(--color-line-soft);
		background: #000;
		color: var(--color-label);
	}
	.editor :global(.cm-activeLine),
	.editor :global(.cm-activeLineGutter) {
		background: rgb(255 255 255 / 0.05);
	}
	.editor :global(.cm-selectionBackground),
	.editor :global(.cm-focused .cm-selectionBackground),
	.editor :global(.cm-content ::selection) {
		background: color-mix(in srgb, var(--acc) 30%, transparent) !important;
	}
	.editor :global(.cm-selectionMatch) {
		background: rgb(255 255 255 / 0.1);
	}
	.editor :global(.cm-matchingBracket) {
		outline: 1px solid var(--acc);
		background: none;
	}
	.editor :global(.cm-foldPlaceholder) {
		border: 1px solid var(--color-line);
		background: #111;
		color: var(--color-label);
	}
	.editor :global(.cm-lintRange-error) {
		background-image: none;
		text-decoration: underline wavy var(--color-red);
		text-underline-offset: 3px;
	}
	.editor :global(.cm-tooltip),
	.editor :global(.cm-panels) {
		border: 1px solid var(--color-line);
		background: #0a0a0a;
		color: var(--color-bright);
		font-family: var(--font-mono);
	}
	.editor :global(.cm-keydoc) {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-width: min(32rem, 80vw);
		padding: 0.55rem 0.7rem;
		font-size: 0.75rem;
		line-height: 1.45;
	}
	.editor :global(.cm-keydoc p) {
		margin: 0;
	}
	.editor :global(.cm-keydoc-path) {
		color: var(--acc);
	}
	.editor :global(.cm-keydoc-text) {
		color: var(--color-bright);
		font-family: var(--font-display);
		font-size: 0.9rem;
	}
	.editor :global(.cm-keydoc-facts),
	.editor :global(.cm-keydoc-choices) {
		color: var(--color-label);
	}
	.editor :global(.cm-tooltip-autocomplete ul li[aria-selected]) {
		background: color-mix(in srgb, var(--acc) 30%, transparent);
		color: var(--color-bright);
	}
	.editor :global(.cm-completionInfo) {
		max-width: 22rem;
		padding: 0.4rem 0.6rem;
		font-family: var(--font-display);
		font-size: 0.85rem;
	}
	.editor :global(.cm-panels input),
	.editor :global(.cm-panels button) {
		min-height: 2rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
	}
	.issues {
		display: flex;
		flex-direction: column;
		max-height: 10rem;
		margin: 0.6rem 0 0;
		padding: 0;
		overflow-y: auto;
		list-style: none;
	}
	.issue {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.2rem 0.7rem;
		width: 100%;
		padding: 0.35rem 0.3rem;
		color: var(--color-ink);
		font-size: 0.75rem;
		text-align: left;
	}
	.jump {
		min-height: 2.2rem;
	}
	.jump:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.07);
	}
	.jump:disabled {
		cursor: default;
	}
	.where {
		min-width: 3.5ch;
		color: var(--color-red);
	}
	.key {
		color: var(--color-bright);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.8rem;
		margin-top: 0.8rem;
	}
	.notice {
		flex: 1 1 20rem;
		margin: 0;
		color: var(--color-ink);
		font-size: 0.75rem;
	}
	.cmd {
		min-height: 2.2rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.72rem;
	}
	.cmd:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.2);
		color: #fff;
	}
	.cmd:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.save,
	.save:hover:not(:disabled) {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	@media (pointer: coarse) {
		.cmd,
		.jump {
			min-height: 44px;
		}
	}
</style>
