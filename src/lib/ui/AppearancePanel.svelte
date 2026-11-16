<script>
	import { LIGHT_FORCED } from '#lib/theme/appearance.js';
	import { applyAppearance } from '#lib/theme/apply.js';
	import { accentFill, THEMES } from '#lib/theme/themes.js';
	import WallpaperPicker from './WallpaperPicker.svelte';

	/**
	 * @type {{
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   alertTest: boolean,
	 *   ontest: () => void,
	 *   pending: number,
	 *   onsave?: () => Promise<boolean>,
	 *   saveMessage: string
	 * }}
	 */
	let { appearance, alertTest, ontest, pending, onsave, saveMessage } = $props();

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
						['logo', 'logo'],
						['custom', 'image']
					]
				},
				{ kind: 'wallpapers', key: 'wallpaper', label: 'Image' },
				{
					kind: 'choice',
					key: 'horizon',
					label: 'Horizon',
					options: [
						['mountains', 'montagnes'],
						['city', 'ville'],
						['bay', 'baie']
					]
				},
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
				{
					kind: 'choice',
					key: 'metricStyle',
					label: "Mesures de l'hyperviseur",
					options: [
						['bars', 'barres'],
						['chart', 'graphiques']
					]
				},
				{
					kind: 'choice',
					key: 'cpuView',
					label: "CPU de l'hyperviseur",
					options: [
						['ring', 'anneau'],
						['beat', 'battement'],
						['scope', 'oscilloscope'],
						['ridges', 'crêtes']
					]
				},
				{
					kind: 'choice',
					key: 'ramView',
					label: "RAM de l'hyperviseur",
					options: [
						['ring', 'anneau'],
						['level', 'niveau'],
						['matrix', 'matrice']
					]
				},
				{
					kind: 'toggle',
					key: 'nodeStacked',
					label: "CPU et RAM de l'hyperviseur l'un sous l'autre"
				},
				{ kind: 'toggle', key: 'frameLinks', label: 'Ouvrir les services dans la page' },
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
	const DEPENDS_ON = { horizon: 'retro', wallpaper: 'custom' };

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
	class="cw-panel cw-menu appearance"
	aria-label="Réglages"
	onbeforetoggle={place}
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
								</div>
							</fieldset>
						{:else if item.kind === 'wallpapers'}
							{#if appearance.background === DEPENDS_ON[item.key] && !forced('background')}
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
		--control: max(2.25rem, 32px);
		--card-bg: #08080c;
		position: fixed;
		inset: var(--panel-top, 5.5rem) 1.25rem auto auto;
		width: min(52rem, calc(100vw - 2.5rem));
		max-height: calc(100dvh - var(--panel-top, 5.5rem) - 0.5rem);
		margin: 0;
		border: 0;
		color: var(--color-ink);
	}
	/* Au doigt, les commandes reprennent leur taille de cible tactile. */
	@media (pointer: coarse) {
		.appearance {
			--control: var(--hit);
		}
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
	/* Le cadre, le titre et l'enregistrement restent en place : seul le corps défile. */
	.panel-head {
		flex: none;
		margin: -0.4rem -1.1rem -0.75rem;
		padding: 0 1.1rem 0.5rem;
		border-bottom: 1px solid var(--color-line);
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
	.group {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		margin-bottom: 1.1rem;
		break-inside: avoid;
	}
	.group-title {
		margin: 0;
		color: var(--color-bright);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}
	.group-body {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.55rem 1rem;
	}
	.wide {
		grid-column: 1 / -1;
	}
	/* Liseré d'accent : le panneau se détache des cartes qu'il recouvre. */
	.appearance::before {
		background: var(--acc);
	}
	.field {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
		font-size: 0.85rem;
	}
	legend {
		padding: 0 0 0.3rem;
	}
	/*
	 * Un choix tient sur une ligne, libellé à gauche : légende retirée du flux pour s'aligner. Trop long
	 * pour un téléphone (les six fonds), il passe sous son libellé plutôt que de déborder.
	 */
	.field.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.3rem 0.8rem;
		min-height: var(--control);
	}
	.field.row legend {
		float: left;
		padding: 0;
		line-height: var(--control);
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
		grid-template-columns: repeat(5, minmax(0, 1fr));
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
	.segments {
		display: flex;
		margin-left: auto;
		border: 1px solid var(--color-line);
	}
	.segment {
		cursor: pointer;
	}
	.segment + .segment {
		border-left: 1px solid var(--color-line);
	}
	.segment span {
		display: grid;
		place-items: center;
		min-height: calc(var(--control) - 2px);
		padding: 0 0.6rem;
		color: var(--color-label);
		font-size: 0.72rem;
		white-space: nowrap;
	}
	.segment:hover span {
		color: #fff;
	}
	/* Sélection en clair, comme les actions des cartes : le texte s'allume, sans aplat de couleur. */
	.segment input:checked + span {
		background: rgb(255 255 255 / 0.1);
		color: #fff;
		font-weight: 700;
		box-shadow: inset 0 -2px 0 var(--acc);
	}
	.segment input:focus-visible + span {
		outline: 2px solid var(--sec);
		outline-offset: -2px;
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: var(--control);
		color: var(--color-bright);
		font-size: 0.85rem;
		cursor: pointer;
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
	.toggle input {
		flex: none;
		width: 1rem;
		height: 1rem;
		accent-color: var(--acc);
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
	.save:disabled {
		border: 1px solid var(--color-line);
		background: none;
		color: var(--color-label);
		cursor: default;
	}
	.close {
		min-height: var(--hit);
		padding: 0 0.5rem;
		color: var(--color-label);
		letter-spacing: 0.14em;
	}
	.close:hover {
		color: #fff;
	}
</style>
