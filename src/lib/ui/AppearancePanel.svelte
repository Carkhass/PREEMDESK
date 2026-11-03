<script>
	import { applyAppearance } from '#lib/theme/apply.js';
	import { THEMES } from '#lib/theme/themes.js';

	/** @type {{ appearance: import('#lib/theme/appearance.js').Appearance }} */
	let { appearance } = $props();

	/** @type {{ key: string, label: string, options: [string, string][] }[]} */
	const CHOICES = [
		{
			key: 'theme',
			label: 'Thème',
			options: Object.keys(THEMES).map((name) => [name, name])
		},
		{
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
			key: 'horizon',
			label: 'Horizon rétro',
			options: [
				['mountains', 'montagnes'],
				['city', 'ville']
			]
		},
		{
			key: 'cards',
			label: 'Cartes',
			options: [
				['holo', 'holo'],
				['glass', 'verre']
			]
		}
	];
	const RANGES = [
		{ key: 'scale', label: "Taille de l'interface", min: 80, max: 130, step: 5 },
		{ key: 'cardOpacity', label: 'Opacité des cartes', min: 30, max: 95, step: 5 },
		{ key: 'scanlines', label: 'Scanlines', min: 0, max: 100, step: 5 }
	];
	const TOGGLES = [
		{ key: 'animations', label: 'Animations' },
		{ key: 'counters', label: 'Compteurs' },
		{ key: 'terminal', label: 'Terminal' },
		{ key: 'cameras', label: 'Caméras' }
	];

	/**
	 * @param {string} key
	 * @param {string | number | boolean} value
	 */
	function update(key, value) {
		applyAppearance(appearance, key, value);
	}

	/** @param {string} key */
	const read = (key) => /** @type {any} */ (appearance)[key];
</script>

<div id="appearance" popover role="dialog" class="cw-panel appearance" aria-label="Apparence">
	<div class="flex items-center justify-between gap-3">
		<h2 class="cw-tag">APPARENCE</h2>
		<button
			type="button"
			class="close font-mono text-data"
			popovertarget="appearance"
			popovertargetaction="hide">FERMER</button
		>
	</div>

	{#each CHOICES as choice (choice.key)}
		{#if choice.key !== 'horizon' || appearance.background === 'retro'}
			<fieldset class="field">
				<legend class="cw-label">{choice.label}</legend>
				<div class="choices">
					{#each choice.options as [value, text] (value)}
						<label class="choice">
							<input
								class="sr-only"
								type="radio"
								name={choice.key}
								{value}
								checked={read(choice.key) === value}
								onchange={() => update(choice.key, value)}
							/>
							<span>{text}</span>
						</label>
					{/each}
				</div>
			</fieldset>
		{/if}
	{/each}

	{#each RANGES as range (range.key)}
		<label class="field">
			<span class="cw-label">{range.label} · {read(range.key)} %</span>
			<input
				class="range"
				type="range"
				min={range.min}
				max={range.max}
				step={range.step}
				value={read(range.key)}
				onchange={(e) => update(range.key, Number(e.currentTarget.value))}
			/>
		</label>
	{/each}

	<div class="grid grid-cols-2 gap-x-4">
		{#each TOGGLES as toggle (toggle.key)}
			<label class="toggle">
				<input
					type="checkbox"
					checked={read(toggle.key)}
					onchange={(e) => update(toggle.key, e.currentTarget.checked)}
				/>
				<span class="text-bright">{toggle.label}</span>
			</label>
		{/each}
	</div>

	<p class="m-0 font-mono text-micro leading-relaxed text-label">
		Aperçu non enregistré : ces choix restent dans l'adresse de la page.
	</p>
</div>

<style>
	.appearance {
		position: fixed;
		inset: 5.5rem 1.25rem auto auto;
		width: min(22rem, calc(100vw - 2.5rem));
		max-height: calc(100dvh - 7rem);
		margin: 0;
		border: 0;
		overflow-y: auto;
		color: var(--color-ink);
		--card-bg: #08080c;
	}
	/* Liseré d'accent : le panneau se détache des cartes qu'il recouvre. */
	.appearance::before {
		background: var(--acc);
	}
	.appearance:not(:popover-open) {
		display: none;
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
