<script>
	import { page } from '$app/state';
	import { FitAddon } from '@xterm/addon-fit';
	import { Terminal } from '@xterm/xterm';
	import { assistantPanel, showShellOutput } from '#lib/assistant/panel.svelte.js';
	import { t } from '#lib/i18n/t.js';
	import '@xterm/xterm/css/xterm.css';
	import { KEYS, SOCKET_PATH, withCtrl } from '#lib/terminal/protocol.js';
	import { preview } from '#lib/theme/preview.svelte.js';
	import { themeVars } from '#lib/theme/themes.js';

	/**
	 * Le shell de Preemdesk, dans la carte Terminal déverrouillée : xterm.js d'un côté, le WebSocket du
	 * serveur de l'autre, qui tient le pseudo-terminal. Ce composant et xterm.js ne se chargent qu'au
	 * déverrouillage : une carte restée en journal ne coûte rien de plus. Sous le shell, les machines que
	 * Preemdesk connaît : un clic colle leur commande, sans la lancer.
	 * @type {{
	 *   machines: { name: string, role: string, command: string }[],
	 *   onlocked: () => void,
	 *   onexit: () => void
	 * }}
	 */
	let { machines, onlocked, onexit } = $props();

	/** @type {HTMLElement | undefined} */
	let screen = $state();
	let phase = $state(/** @type {'connecting' | 'ready' | 'closed' | 'error'} */ ('connecting'));
	let note = $state('');
	/** Ctrl de la barre du téléphone : la prochaine lettre part avec lui. */
	let ctrl = $state(false);
	/** Le texte choisi dans le shell, que MONTRER À L'IA envoie. */
	let selected = $state('');
	/** Relancer la connexion : RECONNECTER incrémente ce compteur. */
	let attempt = $state(0);
	/** Le terminal ouvert, pour changer ses couleurs sans couper la session. @type {Terminal | undefined} */
	let terminal = $state.raw();
	const theme = $derived(themeVars({ ...page.data.appearance, ...preview.values }));
	/** @type {(text: string) => void} */
	let sendKeys = () => {};

	/** Les couleurs de la carte, pour que le shell parle le même langage que le reste. */
	function themeOf(/** @type {HTMLElement} */ element) {
		const css = getComputedStyle(element);
		const read = (/** @type {string} */ name, /** @type {string} */ fallback) =>
			css.getPropertyValue(name).trim() || fallback;
		const acc = read('--acc', '#fcee0a');
		const sec = read('--sec', '#3ad6e0');
		return {
			background: '#00000000',
			foreground: read('--color-ink', '#b4b4b4'),
			cursor: acc,
			cursorAccent: '#000000',
			selectionBackground: `${sec}55`,
			black: '#0b0b10',
			red: '#ff4d5e',
			green: read('--color-green', '#7ad46a'),
			yellow: '#fcee0a',
			blue: '#5aa9ff',
			magenta: '#ff55a8',
			cyan: '#3ad6e0',
			white: '#d4d4d4',
			// Le gris des libellés, pas plus sombre : il reste lisible sur le noir.
			brightBlack: read('--color-label', '#8a8a8a'),
			brightRed: '#ff7a86',
			brightGreen: '#a4e896',
			brightYellow: '#fff57a',
			brightBlue: '#8cc4ff',
			brightMagenta: '#ff8cc6',
			brightCyan: '#7ae8ef',
			brightWhite: '#ffffff'
		};
	}

	/** Un refus avant l'ouverture : le verrou est-il retombé, ou la machine refusée ? */
	async function explainRefusal() {
		const answer = await fetch('/api/terminal')
			.then((response) => response.json())
			.catch(() => null);
		if (answer && !answer.unlocked) onlocked();
		else note ||= t('connexion refusée par le serveur');
	}

	$effect(() => {
		void attempt;
		const element = /** @type {HTMLElement} */ (screen);
		phase = 'connecting';
		note = '';
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		const term = new Terminal({
			fontFamily: getComputedStyle(element).fontFamily,
			fontSize: Math.round(rem * 0.78),
			lineHeight: 1.15,
			theme: themeOf(element),
			allowTransparency: true,
			cursorBlink: true,
			scrollback: 3000
		});
		const fit = new FitAddon();
		term.loadAddon(fit);
		term.open(element);
		fit.fit();
		terminal = term;

		// Maj+Échap rend la main à la page : sans ça, Tab resterait prisonnier du shell.
		term.attachCustomKeyEventHandler((event) => {
			if (event.type === 'keydown' && event.key === 'Escape' && event.shiftKey) {
				term.blur();
				onexit();
				return false;
			}
			return true;
		});

		const url = new URL(SOCKET_PATH, location.href);
		url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
		url.searchParams.set('cols', String(term.cols));
		url.searchParams.set('rows', String(term.rows));
		const ws = new WebSocket(url);
		ws.binaryType = 'arraybuffer';
		let opened = false;

		/** @param {string} text */
		const send = (text) => {
			if (ws.readyState === WebSocket.OPEN && opened) ws.send(JSON.stringify({ t: 'd', d: text }));
		};
		sendKeys = (text) => {
			send(text);
			term.focus();
		};

		ws.onmessage = (event) => {
			if (typeof event.data !== 'string') {
				term.write(new Uint8Array(event.data));
				return;
			}
			/** @type {any} */
			let message;
			try {
				message = JSON.parse(event.data);
			} catch {
				// Pas un avis : du texte du shell, affiché plutôt que perdu.
				term.write(event.data);
				return;
			}
			if (message.t === 'ready') {
				opened = true;
				phase = 'ready';
				ws.send(JSON.stringify({ t: 'r', cols: term.cols, rows: term.rows }));
				term.focus();
			} else if (message.t === 'error') {
				phase = 'error';
				note = message.message;
			} else if (message.t === 'locked') onlocked();
		};
		ws.onclose = () => {
			if (!opened && phase !== 'error') {
				phase = 'error';
				explainRefusal();
			} else if (phase === 'ready') phase = 'closed';
		};

		const typing = term.onData((text) => {
			send(ctrl ? withCtrl(text) : text);
			ctrl = false;
		});
		const selecting = term.onSelectionChange(() => (selected = term.getSelection()));
		const resizing = term.onResize(({ cols, rows }) => {
			if (opened && ws.readyState === WebSocket.OPEN) {
				ws.send(JSON.stringify({ t: 'r', cols, rows }));
			}
		});
		const observer = new ResizeObserver(() => {
			// Masqué (vue JOURNAL), le cadre n'a pas de taille : la fenêtre du shell garde la sienne.
			if (element.clientWidth && element.clientHeight) fit.fit();
		});
		observer.observe(element);

		return () => {
			observer.disconnect();
			typing.dispose();
			selecting.dispose();
			resizing.dispose();
			ws.close();
			terminal = undefined;
			term.dispose();
		};
	});

	// Le thème change, aperçu du panneau compris : xterm.js ne relit pas les variables de la page.
	$effect(() => {
		void theme;
		if (terminal) terminal.options.theme = themeOf(/** @type {HTMLElement} */ (screen));
	});

	const BAR = [
		{ id: 'esc', label: t('ÉCHAP') },
		{ id: 'tab', label: 'TAB' },
		{ id: 'up', label: '↑' },
		{ id: 'down', label: '↓' },
		{ id: 'left', label: '←' },
		{ id: 'right', label: '→' }
	];
</script>

<div class="shell">
	<div bind:this={screen} class="screen font-mono" aria-label={t('Shell de Preemdesk')}></div>
	{#if phase !== 'ready'}
		<div class="phase font-mono" role="status">
			{#if phase === 'connecting'}
				<span>{t('ouverture du shell…')}</span>
			{:else}
				<span class:bad={phase === 'error'}
					>{phase === 'closed' ? t('session fermée') : note || t('shell indisponible')}</span
				>
				<button type="button" class="cw-card-action" onclick={() => attempt++}
					>{t('RECONNECTER')}</button
				>
			{/if}
		</div>
	{/if}
	{#if assistantPanel.available}
		<!-- L'assistant ne voit pas le shell : on lui montre ce qu'on a choisi, à la suite de la conversation. -->
		<button
			type="button"
			class="cw-card-action show"
			disabled={!selected.trim()}
			title={selected.trim()
				? t('Envoie le texte sélectionné à l’assistant (secrets masqués)')
				: t('Sélectionne d’abord du texte dans le shell')}
			onclick={() => showShellOutput(selected)}>{t('MONTRER À L’IA')}</button
		>
	{/if}
	{#if machines.length}
		<!-- Un clic colle la commande sans la lancer : on corrige le compte si besoin, puis Entrée. -->
		<div class="machines" role="group" aria-label={t('Machines connues')}>
			{#each machines as machine (machine.command)}
				<button
					type="button"
					class="cw-card-action"
					disabled={phase !== 'ready'}
					aria-label={t('Coller {command} ({role} {name}), sans le lancer', {
						command: machine.command,
						role: machine.role,
						name: machine.name
					})}
					title="{machine.command} · {machine.role}"
					onclick={() => sendKeys(machine.command)}>{machine.name}</button
				>
			{/each}
		</div>
	{/if}
	<!-- Au doigt, les touches qu'un clavier de téléphone n'a pas. -->
	<div class="bar" role="group" aria-label={t('Touches du shell')}>
		<button type="button" class="cw-card-action" aria-pressed={ctrl} onclick={() => (ctrl = !ctrl)}
			>CTRL</button
		>
		{#each BAR as key (key.id)}
			<button type="button" class="cw-card-action" onclick={() => sendKeys(KEYS[key.id])}
				>{key.label}</button
			>
		{/each}
	</div>
</div>

<style>
	.shell {
		position: relative;
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 0.4rem;
		min-width: 0;
		min-height: 0;
	}
	/* min-width 0 : la largeur vient de la carte, xterm.js s'y ajuste, et non l'inverse. */
	.screen {
		flex: 1;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}
	.screen :global(.xterm) {
		height: 100%;
	}
	.screen :global(.xterm-viewport) {
		background: transparent !important;
	}
	.phase {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem 0.75rem;
		padding: 0.4rem 0.5rem;
		border-top: 1px solid var(--color-line);
		background: color-mix(in srgb, #000 82%, transparent);
		color: var(--color-label);
		font-size: 0.72rem;
	}
	.bad {
		color: var(--color-red);
	}
	.show {
		align-self: flex-end;
	}
	.machines {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
	}
	.bar {
		display: none;
		flex-wrap: wrap;
		gap: 0.25rem;
	}
	@media (pointer: coarse) {
		.bar {
			display: flex;
		}
		.bar button,
		.show,
		.machines button {
			min-width: 44px;
			min-height: 44px;
		}
	}
	/* Cartes empilées : une hauteur à lui, la largeur reste celle de la carte. */
	@media (max-width: 1180px) {
		.shell {
			height: 20rem;
		}
	}
</style>
