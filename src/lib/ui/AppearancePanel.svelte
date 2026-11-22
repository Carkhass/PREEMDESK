<script>
	import { LIGHT_FORCED } from '#lib/theme/appearance.js';
	import { applyAppearance } from '#lib/theme/apply.js';
	import { accentFill, CUSTOM_THEME, THEMES, themeOf } from '#lib/theme/themes.js';
	import {
		DARK_COLOR_MESSAGE,
		HEX_COLOR,
		isReadableColor,
		readablePalette
	} from '#lib/theme/color.js';

	import WallpaperPicker from './WallpaperPicker.svelte';

	/**
	 * @type {{
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   alertTest: boolean,
	 *   ontest: () => void,
	 *   pending: number,
	 *   onsave?: () => Promise<boolean>,
	 *   saveMessage: string,
	 *   auth?: { via: 'proxy' | 'password' | null, user: string | null }
	 * }}
	 */
	let { appearance, alertTest, ontest, pending, onsave, saveMessage, auth } = $props();

	/** Ferme l'accès de ce navigateur, puis l'écran de verrouillage s'affiche. */
	async function logout() {
		// En JSON : sans type, SvelteKit prendrait ce DELETE pour un formulaire d'un autre site.
		await fetch('/api/auth', {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		}).catch(() => null);
		location.reload();
	}

	/** Le temps de lire ENREGISTRÉ avant que le panneau se ferme. */
	const SAVED_PAUSE_MS = 500;
	let saving = $state(false);

	/** Une écriture réussie termine la tâche : le panneau se ferme. Sur un refus, il reste ouvert et dit pourquoi. */
	async function save() {
		if (!onsave || saving) return;
		saving = true;
		const saved = await onsave();
		if (saved) await new Promise((done) => setTimeout(done, SAVED_PAUSE_MS));
		saving = false;
		if (saved && panel?.matches(':popover-open')) panel.hidePopover();
	}

	/**
	 * Une famille par sujet, réparties sur deux colonnes : le panneau se lit sans défiler sur un écran
	 * courant. Une nouvelle option rejoint la famille de son sujet, ou en ouvre une si aucune ne convient.
	 * @typedef {{ kind: 'themes', key: string, label: string }} Themes
	 * @typedef {{ kind: 'choice', key: string, label: string, options: [string, string][] }} Choice
	 * @typedef {{ kind: 'range', key: string, label: string, min: number, max: number, step: number, unit?: string, zero?: string }} Range
	 * @typedef {{ kind: 'toggle', key: string, label: string, note?: string, slider?: { key: string, label: string, min: number, max: number, step: number } }} Toggle
	 * @typedef {{ kind: 'wallpapers', key: string, label: string }} Wallpapers
	 * @type {{ title: string, items: (Themes | Choice | Range | Toggle | Wallpapers)[], test?: boolean }[]}
	 */
	const GROUPS = [
		{
			title: 'Ambiance',
			items: [
				{ kind: 'themes', key: 'theme', label: 'Thème' },
				{
					kind: 'choice',
					key: 'background',
					label: 'Fond',
					options: [
						['oled', 'oled'],
						['crt', 'crt'],
						['neon', 'néon'],
						['retro', 'rétro'],
						['custom', 'image']
					]
				},
				{ kind: 'wallpapers', key: 'wallpaper', label: 'Image' },
				{
					kind: 'choice',
					key: 'cards',
					label: 'Cartes',
					options: [
						['holo', 'holo'],
						['glass', 'verre']
					]
				},
				{
					kind: 'range',
					key: 'cardOpacity',
					label: 'Opacité des cartes',
					min: 30,
					max: 100,
					// Au pour cent : près de 100, chaque cran compte.
					step: 1
				},
				{
					kind: 'choice',
					key: 'cardEdgeColor',
					label: 'Trait des cartes',
					options: [
						['line', 'discret'],
						['accent', 'principal'],
						['second', 'secondaire']
					]
				},
				{
					kind: 'range',
					key: 'cardEdge',
					label: 'Épaisseur du trait',
					min: 1,
					max: 4,
					step: 1,
					unit: 'px'
				},
				{ kind: 'range', key: 'scanlines', label: 'Scanlines', min: 0, max: 100, step: 5 }
			]
		},
		{
			title: 'Affichage',
			items: [
				{ kind: 'range', key: 'scale', label: "Taille de l'interface", min: 80, max: 130, step: 5 },
				{
					kind: 'choice',
					key: 'gaugeStyle',
					label: 'Jauges',
					options: [
						['segments', 'crantées'],
						['neon', 'néon']
					]
				},
				{ kind: 'toggle', key: 'frameLinks', label: 'Ouvrir les services dans la page' },
				{ kind: 'toggle', key: 'headerWeather', label: "Météo dans l'en-tête" },
				{ kind: 'toggle', key: 'greeting', label: 'Salutation au chargement' },
				{
					kind: 'choice',
					key: 'webSearch',
					label: 'Recherche web (Entrée)',
					options: [
						['off', 'non'],
						['duckduckgo', 'DDG'],
						['google', 'Google'],
						['qwant', 'Qwant'],
						['startpage', 'Startpage'],
						['brave', 'Brave']
					]
				},
				{ kind: 'toggle', key: 'smallCards', label: 'Cartes plus petites que leur contenu' },
				{ kind: 'toggle', key: 'ticker', label: 'Bandeau NET//FEED' },
				{
					kind: 'choice',
					key: 'tickerSpeed',
					label: 'Vitesse du bandeau',
					options: [
						['slow', 'lent'],
						['normal', 'normal'],
						['fast', 'rapide']
					]
				}
			]
		},
		{
			title: 'Performances',
			items: [
				{
					kind: 'toggle',
					key: 'lightMode',
					label: 'Mode léger',
					note: "Le mouvement s'arrête, pas les données. Fond noir, sans halo ; une anomalie clignote."
				},
				{
					kind: 'choice',
					key: 'refreshRate',
					label: 'Rafraîchissement',
					options: [
						['fast', 'vif'],
						['normal', 'normal'],
						['eco', 'éco']
					]
				},
				{ kind: 'toggle', key: 'showRefresh', label: 'Afficher le rythme des cartes' },
				{ kind: 'toggle', key: 'cameras', label: 'Images des caméras' }
			]
		},
		{
			title: 'Effets',
			items: [
				{ kind: 'toggle', key: 'animations', label: 'Animations' },
				{ kind: 'toggle', key: 'glitches', label: 'Glitchs' },
				{
					kind: 'toggle',
					key: 'glow',
					label: 'Glow',
					slider: { key: 'glowLevel', label: 'Intensité du glow', min: 10, max: 200, step: 10 }
				},
				{
					kind: 'choice',
					key: 'effects',
					label: 'Logo animé',
					options: [
						['permanent', 'en permanence'],
						['state', 'sur incident']
					]
				},
				{ kind: 'range', key: 'artifacts', label: 'Artefacts du logo', min: 0, max: 100, step: 10 },
				{ kind: 'range', key: 'logoGlitch', label: 'Glitch du logo', min: 0, max: 100, step: 10 },
				{
					kind: 'range',
					key: 'titleSeconds',
					label: 'Titre affiché',
					min: 4,
					max: 120,
					step: 1,
					unit: 's'
				},
				{
					kind: 'range',
					key: 'badgeSeconds',
					label: 'Badge affiché',
					min: 0,
					max: 30,
					step: 1,
					unit: 's',
					zero: 'jamais'
				},
				{
					kind: 'range',
					key: 'decodeMs',
					label: 'Décodage du titre',
					min: 0,
					max: 3000,
					step: 100,
					unit: 'ms',
					zero: 'aucun'
				},
				{
					kind: 'choice',
					key: 'cometSpeed',
					label: 'Comètes de Ressources',
					options: [
						['slow', 'lentes'],
						['normal', 'normales'],
						['fast', 'rapides']
					]
				}
			]
		},
		{
			title: 'Alerte critique',
			test: true,
			items: [
				{ kind: 'toggle', key: 'alertEcg', label: 'Tracé ECG' },
				{ kind: 'toggle', key: 'alertEdges', label: 'Bords rouges' },
				{ kind: 'toggle', key: 'alertBeacon', label: 'Gyrophare' },
				{ kind: 'toggle', key: 'alertBreach', label: 'Intrusion' },
				{ kind: 'toggle', key: 'alertSlow', label: 'Rythme lent' },
				{ kind: 'toggle', key: 'alertSound', label: 'Son' }
			]
		}
	];

	/**
	 * @param {string} key
	 * @param {string | number | boolean} value
	 */
	function update(key, value) {
		applyAppearance(appearance, key, value);
	}

	/**
	 * Le thème perso se choisit dans une palette de teintes toutes lisibles sur les cartes : rien de trop
	 * sombre n'y figure. Le champ `#rrggbb` prend une couleur exacte, et dit dès la frappe si elle l'est.
	 */
	const PALETTE = readablePalette();
	const COLOR_KEYS = /** @type {const} */ (['accent', 'second']);
	/** La couleur que la palette règle : l'accent, ou la secondaire. */
	let colorTarget = $state(/** @type {'accent' | 'second'} */ ('accent'));
	let hexDraft = $state('');
	const colorOf = (/** @type {'accent' | 'second'} */ key) =>
		key === 'accent' ? appearance.accent : appearance.second || themeOf(appearance).sec;
	const hexProblem = $derived(
		HEX_COLOR.test(hexDraft) && !isReadableColor(hexDraft) ? DARK_COLOR_MESSAGE : ''
	);
	/** @param {'accent' | 'second'} key */
	function target(key) {
		colorTarget = key;
		hexDraft = colorOf(key);
	}
	/** @param {string} value */
	function pickColor(value) {
		if (!isReadableColor(value)) return;
		hexDraft = value;
		update(colorTarget, value);
	}

	/** Ouvert au moins une fois : ce qu'il charge attend jusque-là. */
	let opened = $state(false);
	/** @type {HTMLElement | undefined} */
	let panel = $state();

	/** Le panneau s'ouvre juste sous la ligne de son bouton, aligné à droite de l'interface. */
	function place() {
		const button = document.querySelector('[popovertarget="appearance"]');
		if (!panel || !button) return;
		const box = button.getBoundingClientRect();
		panel.style.setProperty('--panel-top', `${Math.max(8, box.bottom + 8)}px`);
	}

	/** Une option propre à un fond ne s'affiche qu'avec lui. @type {Record<string, string>} */
	const DEPENDS_ON = { wallpaper: 'custom' };

	/** @param {string} key */
	const read = (key) => /** @type {any} */ (appearance)[key];
	/** Une option que le mode léger impose ne se règle plus. @param {string} key */
	const forced = (key) => read('lightMode') && key in LIGHT_FORCED;
</script>

<svelte:window onresize={place} onscroll={place} />

<div
	bind:this={panel}
	id="appearance"
	popover
	role="dialog"
	class="cw-panel cw-menu cw-settings appearance"
	aria-label="Réglages"
	onbeforetoggle={place}
	ontoggle={(event) => (opened ||= /** @type {ToggleEvent} */ (event).newState === 'open')}
>
	<div class="panel-head flex items-center justify-between gap-3">
		<h2 class="cw-tag">RÉGLAGES</h2>
		{#if onsave}
			<a class="connect cw-card-action" href="/settings" data-sveltekit-reload data-active
				>API ET SERVICES →</a
			>
		{/if}
		<button
			type="button"
			class="close font-mono text-data"
			popovertarget="appearance"
			popovertargetaction="hide">FERMER</button
		>
	</div>

	<div class="settings-body">
		{#each GROUPS as group (group.title)}
			<div class="group" role="group" aria-label={group.title}>
				<h3 class="group-title font-mono">{group.title}</h3>
				<div class="group-body">
					{#each group.items as item (item.key)}
						{#if item.kind === 'toggle'}
							<label class="toggle">
								<input
									type="checkbox"
									checked={read(item.key) && !forced(item.key)}
									disabled={forced(item.key)}
									onchange={(e) => update(item.key, e.currentTarget.checked)}
								/>
								<span>{item.label}</span>
							</label>
							{#if item.note && read(item.key)}
								<p class="note font-mono">{item.note}</p>
							{/if}
							{#if item.slider && read(item.key) && !forced(item.key)}
								<label class="level">
									<span class="sr-only">{item.slider.label}</span>
									<input
										class="range"
										type="range"
										min={item.slider.min}
										max={item.slider.max}
										step={item.slider.step}
										value={read(item.slider.key)}
										onchange={(e) => update(item.slider?.key ?? '', Number(e.currentTarget.value))}
									/>
									<span class="value font-mono">{read(item.slider.key)} %</span>
								</label>
							{/if}
						{:else if item.kind === 'range'}
							<label class="field wide">
								<span class="line">
									<span>{item.label}</span>
									<span class="value font-mono">
										{item.zero && read(item.key) === 0
											? item.zero
											: `${read(item.key)} ${item.unit ?? '%'}`}
									</span>
								</span>
								<input
									class="range"
									type="range"
									min={item.min}
									max={item.max}
									step={item.step}
									value={read(item.key)}
									onchange={(e) => update(item.key, Number(e.currentTarget.value))}
								/>
							</label>
						{:else if item.kind === 'themes'}
							<fieldset class="field wide">
								<legend>{item.label}</legend>
								<!-- Seul endroit du panneau où la couleur parle : c'est elle qu'on choisit. -->
								<div class="themes">
									{#each Object.entries(THEMES) as [name, theme] (name)}
										<label class="theme">
											<input
												class="sr-only"
												type="radio"
												name={item.key}
												value={name}
												checked={read(item.key) === name}
												onchange={() => update(item.key, name)}
											/>
											<span class="swatch" style="background:{accentFill(theme)}"></span>
											<span class="theme-name font-mono">{name}</span>
										</label>
									{/each}
									<label class="theme">
										<input
											class="sr-only"
											type="radio"
											name={item.key}
											value={CUSTOM_THEME}
											checked={read(item.key) === CUSTOM_THEME}
											onchange={() => update(item.key, CUSTOM_THEME)}
										/>
										<span
											class="swatch"
											style="background:{accentFill(
												themeOf({ ...appearance, theme: CUSTOM_THEME })
											)}"
										></span>
										<span class="theme-name font-mono">{CUSTOM_THEME}</span>
									</label>
								</div>
								{#if read(item.key) === CUSTOM_THEME}
									<!-- Le thème perso : l'accent, et la secondaire si on veut la choisir. -->
									<div class="custom-colors">
										{#each COLOR_KEYS as key (key)}
											<button
												type="button"
												class="color-target font-mono"
												aria-pressed={colorTarget === key}
												onclick={() => target(key)}
											>
												<span class="chip" style="background:{colorOf(key)}"></span>
												{key === 'accent'
													? 'accent'
													: appearance.second
														? 'secondaire'
														: 'secondaire : auto'}
											</button>
										{/each}
										{#if appearance.second}
											<button
												type="button"
												class="auto font-mono"
												onclick={() => update('second', '')}>AUTO</button
											>
										{/if}
									</div>
									<div
										class="palette"
										role="group"
										aria-label={colorTarget === 'accent'
											? "Couleur d'accent"
											: 'Couleur secondaire'}
									>
										{#each PALETTE as row, r (r)}
											<div class="palette-row">
												{#each row as color (color)}
													<button
														type="button"
														class="dot"
														class:on={colorOf(colorTarget) === color}
														style="background:{color}"
														title={color}
														aria-label={color}
														onclick={() => pickColor(color)}
													></button>
												{/each}
											</div>
										{/each}
									</div>
									<label class="hex font-mono">
										<span>#rrggbb</span>
										<input
											value={hexDraft || colorOf(colorTarget)}
											maxlength="7"
											spellcheck="false"
											oninput={(e) => (hexDraft = e.currentTarget.value.trim())}
											onchange={(e) => pickColor(e.currentTarget.value.trim())}
										/>
									</label>
									{#if hexProblem}<p class="color-problem" role="alert">{hexProblem}</p>{/if}
								{/if}
							</fieldset>
						{:else if item.kind === 'wallpapers'}
							<!-- Les vignettes ne se chargent qu'à la première ouverture du panneau, pas avec la page. -->
							{#if opened && appearance.background === DEPENDS_ON[item.key] && !forced('background')}
								<WallpaperPicker
									value={read(item.key)}
									label={item.label}
									onchoose={(name) => update(item.key, name)}
								/>
							{/if}
						{:else if (DEPENDS_ON[item.key] ?? appearance.background) === appearance.background}
							<fieldset class="field row wide">
								<legend>{item.label}</legend>
								<div class="segments">
									{#each item.options as [value, text] (value)}
										<label class="segment">
											<input
												class="sr-only"
												type="radio"
												name={item.key}
												{value}
												checked={read(item.key) === value}
												onchange={() => update(item.key, value)}
											/>
											<span class="font-mono">{text}</span>
										</label>
									{/each}
								</div>
							</fieldset>
						{/if}
					{/each}
				</div>
				{#if group.test}
					<button type="button" class="test font-mono" onclick={ontest}>
						{alertTest ? "TERMINER LE TEST D'ALERTE" : "TESTER L'ALERTE"}
					</button>
				{/if}
			</div>
		{/each}
	</div>

	<div class="panel-foot">
		{#if auth?.via}
			<!-- Qui est entré, et comment en sortir : seule une session par mot de passe se ferme ici. -->
			<p class="who m-0 font-mono text-micro text-label">
				{auth.via === 'proxy' ? `connecté : ${auth.user}` : 'connecté par mot de passe'}
				{#if auth.via === 'password'}
					<button type="button" class="logout font-mono" onclick={logout}>SE DÉCONNECTER</button>
				{/if}
			</p>
		{/if}
		<p class="m-0 font-mono text-micro leading-snug text-label" role="status">
			{saveMessage ||
				(onsave
					? pending
						? "En aperçu dans l'adresse de la page, pas encore dans le YAML."
						: 'Tout est enregistré dans le YAML.'
					: "Aperçu non enregistré : ces choix restent dans l'adresse de la page.")}
		</p>
		{#if onsave}
			<button type="button" class="save font-mono" disabled={!pending || saving} onclick={save}>
				{#if saving && pending}
					ÉCRITURE…
				{:else}
					{pending ? `ENREGISTRER ${pending} RÉGLAGE${pending > 1 ? 'S' : ''}` : 'ENREGISTRÉ'}
				{/if}
			</button>
		{/if}
	</div>
</div>

<style>
	.appearance {
		position: fixed;
		inset: var(--panel-top, 5.5rem) 1.25rem auto auto;
		width: min(52rem, calc(100vw - 2.5rem));
		max-height: calc(100dvh - var(--panel-top, 5.5rem) - 0.5rem);
		margin: 0;
		border: 0;
		color: var(--color-ink);
	}
	/* Téléphone : le panneau prend tout l'écran, quelle que soit la position de son bouton. */
	@media (max-width: 640px) {
		.appearance {
			inset: 0;
			width: 100%;
			height: 100dvh;
			max-height: 100dvh;
			padding-bottom: max(1rem, env(safe-area-inset-bottom));
		}
	}
	.settings-body {
		flex: 1;
		min-height: 0;
		columns: 2 20rem;
		column-gap: 1.8rem;
		margin: 0 -1.1rem -0.75rem;
		padding: 0.9rem 1.1rem 0.4rem;
		overflow-y: auto;
	}
	.panel-foot {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.5rem 1rem;
		margin: 0 -1.1rem -0.4rem;
		padding: 0.6rem 1.1rem 0;
		border-top: 1px solid var(--color-line);
	}
	.panel-foot p {
		flex: 1 1 14rem;
	}
	.line {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.value {
		color: var(--color-bright);
		font-size: 0.75rem;
	}
	.range {
		display: block;
		width: 100%;
		height: 1.2rem;
		accent-color: var(--acc);
	}
	.themes {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 0.4rem;
	}
	.theme {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		cursor: pointer;
	}
	.swatch {
		display: block;
		height: 1.5rem;
		outline: 1px solid transparent;
		outline-offset: 2px;
	}
	.theme-name {
		overflow: hidden;
		color: var(--color-label);
		font-size: 0.66rem;
		text-align: center;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.theme:hover .swatch {
		outline-color: var(--color-label);
	}
	.theme input:checked ~ .swatch {
		outline: 2px solid #fff;
	}
	.theme input:checked ~ .theme-name {
		color: #fff;
		font-weight: 700;
	}
	.theme input:focus-visible ~ .swatch {
		outline: 2px solid var(--sec);
	}
	.custom-colors {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
		margin-top: 0.6rem;
	}
	.color-target {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-height: var(--control);
		padding: 0 0.5rem;
		border: 1px solid transparent;
		color: var(--color-ink);
		font-size: 0.72rem;
	}
	.color-target[aria-pressed='true'] {
		border-color: var(--color-line);
		color: #fff;
	}
	.chip {
		width: 1.6rem;
		height: 1rem;
	}
	.palette {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin-top: 0.5rem;
	}
	/* Neuf par ligne : les teintes restent alignées d'une clarté à l'autre, quelle que soit la largeur. */
	.palette-row {
		display: grid;
		grid-template-columns: repeat(9, minmax(0, 1.6rem));
		gap: 0.25rem;
	}
	.dot {
		aspect-ratio: 1;
		outline: 1px solid transparent;
		outline-offset: 1px;
	}
	.dot:hover,
	.dot:focus-visible {
		outline-color: var(--color-label);
	}
	.dot.on {
		outline: 2px solid #fff;
	}
	.hex {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.5rem;
		color: var(--color-label);
		font-size: 0.7rem;
	}
	.hex input {
		width: 6.5rem;
		min-height: var(--control);
		padding: 0 0.4rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.75rem;
	}
	@media (pointer: coarse) {
		.palette-row {
			grid-template-columns: repeat(9, minmax(0, 2.2rem));
		}
	}
	.auto {
		min-height: var(--control);
		padding: 0 0.6rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.66rem;
	}
	.color-problem {
		margin: 0.4rem 0 0;
		color: var(--color-warn);
		font-size: 0.8rem;
	}

	/* Le curseur d'une coche, à côté d'elle : il apparaît sans décaler le reste du panneau. */
	.level {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		min-height: var(--control);
	}
	.level .range {
		flex: 1;
		min-width: 0;
	}
	.level .value {
		flex: none;
		min-width: 3.2em;
		text-align: right;
	}
	.test {
		min-height: var(--control);
		border: 1px solid var(--color-line);
		color: var(--color-bright);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.test:hover {
		border-color: var(--color-red);
		background: var(--color-red);
		color: #000;
	}
	.save {
		flex: none;
		min-height: var(--control);
		padding: 0 1rem;
		background: var(--acc-fill);
		color: #000;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	/*
	 * Ouvre une autre page, et ne ressemble à aucune option : la seconde couleur du thème le met à part,
	 * à la hauteur du titre voisin. Le panneau est un menu, où une commande perd sa forme : celle-ci la garde.
	 */
	.appearance .connect {
		justify-content: center;
		min-height: 0;
		margin-right: auto;
		padding: 0.25rem 1.1rem;
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
		background: color-mix(in srgb, var(--sec) 22%, transparent);
		color: var(--sec);
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.14em;
	}
	.appearance .connect:hover {
		background: var(--sec);
		color: #000;
	}
	@media (pointer: coarse) {
		.appearance .connect {
			min-height: var(--hit);
		}
	}
	/* Trop étroit pour trois sur une ligne : le titre et FERMER restent ensemble, le lien passe dessous. */
	@media (max-width: 30rem) {
		.panel-head {
			flex-wrap: wrap;
		}
		.appearance .connect {
			order: 1;
			flex: 1 0 100%;
			margin-right: 0;
		}
		/* Cinq noms sur une ligne étroite : ils se serrent plutôt que d'être coupés. */
		.theme-name {
			font-size: 0.62rem;
			letter-spacing: -0.02em;
		}
	}
	.note {
		margin: 0.2rem 0 0.4rem;
		color: var(--color-label);
		font-size: 0.68rem;
		line-height: 1.4;
	}
	.who {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		flex-basis: 100%;
		overflow-wrap: anywhere;
	}
	.logout {
		min-height: var(--hit);
		padding: 0 0.5rem;
		color: var(--color-label);
		letter-spacing: 0.14em;
	}
	.logout:hover {
		color: #fff;
	}
	.save:disabled {
		border: 1px solid var(--color-line);
		background: none;
		color: var(--color-label);
		cursor: default;
	}
</style>
