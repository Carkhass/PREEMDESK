<script>
	import { applyAppearance } from '#lib/theme/apply.js';
	import { THEMES } from '#lib/theme/themes.js';

	/**
	 * @type {{
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   alertTest: boolean,
	 *   ontest: () => void
	 * }}
	 */
	let { appearance, alertTest, ontest } = $props();

	/**
	 * Réglages par catégorie, du plus visible au plus fin.
	 * @typedef {{ kind: 'choice', key: string, label: string, options: [string, string][] }} Choice
	 * @typedef {{ kind: 'range', key: string, label: string, min: number, max: number, step: number }} Range
	 * @typedef {{ kind: 'toggle', key: string, label: string }} Toggle
	 * @type {{ title: string, items: (Choice | Range | Toggle)[] }[]}
	 */
	const GROUPS = [
		{
			title: 'Ambiance',
			items: [
				{
					kind: 'choice',
					key: 'theme',
					label: 'Thème',
					options: Object.keys(THEMES).map((name) => [name, name])
				},
				{
					kind: 'choice',
					key: 'background',
					label: 'Fond',
					options: [
						['oled', 'oled'],
						['crt', 'crt'],
						['neon', 'néon'],
						['retro', 'rétro']
					]
				},
				{
					kind: 'choice',
					key: 'horizon',
					label: 'Horizon rétro',
					options: [
						['mountains', 'montagnes'],
						['city', 'ville']
					]
				},
				{ kind: 'range', key: 'scanlines', label: 'Scanlines', min: 0, max: 100, step: 5 }
			]
		},
		{
			title: 'Cartes',
			items: [
				{
					kind: 'choice',
					key: 'cards',
					label: 'Style',
					options: [
						['holo', 'holo'],
						['glass', 'verre']
					]
				},
				{ kind: 'range', key: 'cardOpacity', label: 'Opacité', min: 30, max: 95, step: 5 }
			]
		},
		{
			title: 'Effets',
			items: [
				{
					kind: 'choice',
					key: 'effects',
					label: 'Glitch et points de statut',
					options: [
						['permanent', 'permanents'],
						['state', "liés à l'état"]
					]
				},
				{ kind: 'toggle', key: 'animations', label: 'Animations' },
				{ kind: 'range', key: 'artifacts', label: 'Artefacts du logo', min: 0, max: 100, step: 10 },
				{ kind: 'range', key: 'logoGlitch', label: 'Glitch du logo', min: 0, max: 100, step: 10 }
			]
		},
		{
			title: 'Affichage',
			items: [
				{ kind: 'range', key: 'scale', label: "Taille de l'interface", min: 80, max: 130, step: 5 },
				{
					kind: 'choice',
					key: 'metricStyle',
					label: 'Mesures du nœud',
					options: [
						['bars', 'barres'],
						['chart', 'graphiques']
					]
				}
			]
		},
		{
			title: 'Blocs visibles',
			items: [
				{ kind: 'toggle', key: 'centerBlock', label: 'Bloc central' },
				{ kind: 'toggle', key: 'counters', label: 'Compteurs' },
				{ kind: 'toggle', key: 'terminal', label: 'Terminal' },
				{ kind: 'toggle', key: 'cameras', label: 'Caméras' }
			]
		},
		{
			title: 'Alerte critique',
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

	/** @param {string} key */
	const read = (key) => /** @type {any} */ (appearance)[key];
</script>

<svelte:window onresize={place} onscroll={place} />

<div
	bind:this={panel}
	id="appearance"
	popover
	role="dialog"
	class="cw-panel appearance"
	aria-label="Réglages"
	onbeforetoggle={place}
>
	<div class="panel-head flex items-center justify-between gap-3">
		<h2 class="cw-tag">RÉGLAGES</h2>
		<button
			type="button"
			class="close font-mono text-data"
			popovertarget="appearance"
			popovertargetaction="hide">FERMER</button
		>
	</div>

	<div class="panel-body">
		{#each GROUPS as group (group.title)}
			<div class="group" role="group" aria-label={group.title}>
				<h3 class="group-title font-mono">{group.title}</h3>
				<div class="group-body">
					{#each group.items as item (item.key)}
						{#if item.kind === 'toggle'}
							<label class="toggle">
								<input
									type="checkbox"
									checked={read(item.key)}
									onchange={(e) => update(item.key, e.currentTarget.checked)}
								/>
								<span class="text-bright">{item.label}</span>
							</label>
						{:else if item.kind === 'range'}
							<label class="field wide">
								<span class="cw-label">{item.label} · {read(item.key)} %</span>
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
						{:else if item.key !== 'horizon' || appearance.background === 'retro'}
							<fieldset class="field wide">
								<legend class="cw-label">{item.label}</legend>
								<div class="choices">
									{#each item.options as [value, text] (value)}
										<label class="choice">
											<input
												class="sr-only"
												type="radio"
												name={item.key}
												{value}
												checked={read(item.key) === value}
												onchange={() => update(item.key, value)}
											/>
											<span>{text}</span>
										</label>
									{/each}
								</div>
							</fieldset>
						{/if}
					{/each}
				</div>
			</div>
		{/each}

		<button type="button" class="test font-mono" onclick={ontest}>
			{alertTest ? "TERMINER LE TEST D'ALERTE" : "TESTER L'ALERTE"}
		</button>

		<p class="m-0 font-mono text-micro leading-relaxed text-label">
			Aperçu non enregistré : ces choix restent dans l'adresse de la page.
		</p>
	</div>
</div>

<style>
	.appearance {
		position: fixed;
		inset: var(--panel-top, 5.5rem) 1.25rem auto auto;
		width: min(22rem, calc(100vw - 2.5rem));
		max-height: calc(100dvh - var(--panel-top, 5.5rem) - 0.5rem);
		margin: 0;
		border: 0;
		color: var(--color-ink);
		--card-bg: #08080c;
	}
	/* Le cadre et le titre restent en place : seul le corps défile, barre collée au bord. */
	.panel-head {
		flex: none;
		margin: -0.4rem -1.1rem -0.75rem;
		padding: 0 1.1rem 0.5rem;
		border-bottom: 1px solid var(--color-line);
	}
	.panel-body {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		margin: 0 -1.1rem -1rem;
		padding: 0.75rem 1.1rem 1rem;
		overflow-y: auto;
	}
	.test {
		flex: none;
		min-height: var(--hit);
		border: 1px solid var(--color-red);
		color: var(--color-bright);
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.test:hover {
		background: var(--color-red);
		color: #000;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding-top: 0.6rem;
		border-top: 1px solid var(--color-line);
	}
	.group-title {
		margin: 0;
		color: var(--acc);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}
	.group-body {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem 1rem;
	}
	.wide {
		grid-column: 1 / -1;
	}
	/* Liseré d'accent : le panneau se détache des cartes qu'il recouvre. */
	.appearance::before {
		background: var(--acc);
	}
	/* Hologramme : un trait qui s'élargit depuis le bouton, puis la fenêtre se déroule. */
	.appearance {
		transform-origin: top right;
		transition:
			display 0.2s allow-discrete,
			overlay 0.2s allow-discrete;
	}
	.appearance:popover-open {
		animation: holo-open 0.34s linear both;
	}
	.appearance:not(:popover-open) {
		display: none;
		animation: holo-close 0.2s linear both;
	}
	:global(.still) .appearance {
		transition: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.appearance {
			transition: none;
		}
	}
	@keyframes holo-open {
		0% {
			opacity: 0;
			transform: scale(0.03, 0.006);
			filter: brightness(2.5);
		}
		10% {
			opacity: 1;
		}
		36% {
			transform: scale(1, 0.006);
			filter: brightness(2.5);
		}
		40% {
			transform: translateX(-6px) scale(1, 0.014);
			filter: drop-shadow(3px 0 0 #ff1a1a) drop-shadow(-3px 0 0 #3ad6e0);
		}
		44% {
			transform: scale(1, 0.006);
			filter: brightness(1.8);
		}
		80% {
			transform: scale(1, 1);
			filter: brightness(1.2);
		}
		84% {
			transform: translateX(5px);
			filter: drop-shadow(-3px 0 0 #ff1a1a) drop-shadow(3px 0 0 #3ad6e0);
		}
		90% {
			transform: translateX(-3px);
			filter: drop-shadow(2px 0 0 #3ad6e0);
		}
		95%,
		100% {
			opacity: 1;
			transform: none;
			filter: none;
		}
	}
	@keyframes holo-close {
		0% {
			opacity: 1;
			transform: none;
			filter: none;
		}
		14% {
			transform: translateX(5px);
			filter: drop-shadow(-3px 0 0 #ff1a1a) drop-shadow(3px 0 0 #3ad6e0);
		}
		24% {
			transform: translateX(-4px);
			filter: drop-shadow(3px 0 0 #3ad6e0);
		}
		62% {
			transform: scale(1, 0.006);
			filter: brightness(2);
		}
		70% {
			transform: translateX(4px) scale(1, 0.014);
			filter: drop-shadow(3px 0 0 #ff1a1a);
		}
		100% {
			opacity: 0;
			transform: scale(0.03, 0.006);
			filter: brightness(2.5);
		}
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.field legend {
		padding: 0 0 0.3rem;
	}
	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	.choice {
		flex: 1 1 auto;
		cursor: pointer;
	}
	.choice span {
		display: grid;
		place-items: center;
		min-height: var(--hit);
		padding: 0 0.6rem;
		border: 1px solid var(--color-line);
		color: var(--color-ink);
		font-family: var(--font-mono);
		font-size: 0.75rem;
	}
	.choice:hover span {
		border-color: var(--color-label);
		color: #fff;
	}
	.choice input:checked + span {
		border-color: transparent;
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	.choice input:focus-visible + span {
		outline: 2px solid var(--sec);
		outline-offset: 2px;
	}
	.range,
	.toggle input {
		accent-color: var(--acc);
	}
	.range {
		min-height: 1.75rem;
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: var(--hit);
	}
	.toggle input {
		width: 1rem;
		height: 1rem;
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
