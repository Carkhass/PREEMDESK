<script>
	import { goto } from '$app/navigation';
	import { appearanceQuery } from '#lib/theme/appearance.js';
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
		},
		{
			key: 'center',
			label: 'Bloc central',
			options: [
				['traffic', 'trafic'],
				['flow', 'flux'],
				['diagram', 'diagramme'],
				['services-xl', 'services XL']
			]
		}
	];
	const RANGES = [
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
		const query = appearanceQuery({ ...appearance, [key]: value });
		goto(query ? `?${query}` : '?', { replaceState: true });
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
		<label class="field">
			<span class="cw-label">{choice.label}</span>
			<select
				class="control"
				value={read(choice.key)}
				onchange={(e) => update(choice.key, e.currentTarget.value)}
			>
				{#each choice.options as [value, text] (value)}
					<option {value}>{text}</option>
				{/each}
			</select>
		</label>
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
		--card-bg: rgb(0 0 0 / 0.94);
	}
	.appearance:not(:popover-open) {
		display: none;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.control {
		min-height: var(--hit);
		padding: 0 0.6rem;
		background: #000;
		border: 1px solid var(--color-line);
		color: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 0.8rem;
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
