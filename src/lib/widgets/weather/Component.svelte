<script>
	import { locale, t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';
	import WeatherIcon from './WeatherIcon.svelte';

	/**
	 * La météo d'un lieu. Elle s'adapte à sa largeur : petite, le temps qu'il fait ; moyenne, en plus les
	 * prochaines heures ; large, en plus les 5 jours. Sur le plateau, sa hauteur compte aussi, en CSS
	 * (`@container card`, la mesure du mode édition le voit) : ce qui ne tient pas ne s'affiche pas, et
	 * étirée, la courbe des heures grandit.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', options?: { hide?: string[] }, onhide?: (hide: string[]) => Promise<string> }}
	 */
	let { data, status, options = {}, onhide } = $props();
	const hidden = $derived(hiddenOf('weather', options.hide));

	const hour = $derived(new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: undefined }));
	const weekday = $derived(new Intl.DateTimeFormat(locale(), { weekday: 'short' }));

	/** @param {number | null | undefined} value */
	const deg = (value) => (typeof value === 'number' ? `${value}°` : '—');

	const hours = $derived(/** @type {any[]} */ (data?.hours ?? []));
	const days = $derived(/** @type {any[]} */ (data?.days ?? []));

	/** La courbe des températures sur les prochaines heures, dans un repère de 300 × 60. */
	const curve = $derived.by(() => {
		const temps = hours.map((h) => h.temp).filter((t) => typeof t === 'number');
		if (temps.length < 2) return null;
		const low = Math.min(...temps);
		const span = Math.max(1, Math.max(...temps) - low);
		const step = 300 / Math.max(1, hours.length - 1);
		const points = hours
			.map((h, i) =>
				typeof h.temp === 'number'
					? `${(i * step).toFixed(1)},${(8 + (1 - (h.temp - low) / span) * 30).toFixed(1)}`
					: null
			)
			.filter(Boolean)
			.join(' ');
		const rain = Math.max(0, ...hours.map((h) => h.rain ?? 0));
		return { points, step, low, high: Math.max(...temps), rain };
	});

	/** @type {HTMLElement | undefined} */
	let box = $state();
	/** La température monte à droite de l'étiquette si elle a la place, sans la toucher. */
	let beside = $state(false);
	$effect(() => {
		// Sans données (chargement, source tombée), le cadre n'affiche pas ce bloc : rien à mesurer.
		if (!box) return;
		const tag = box.closest('.cw-panel')?.querySelector('.cw-tag');
		const measureBeside = () => {
			const main = box?.querySelector('.main');
			// Monter ne change pas la position en largeur : on compare le bord de l'étiquette à celui de la température.
			beside =
				!!tag &&
				!!main &&
				// Un titre posé sur le trait de la carte n'est plus sur la ligne de l'en-tête.
				getComputedStyle(tag).position !== 'absolute' &&
				tag.getBoundingClientRect().right + 12 <= main.getBoundingClientRect().left;
		};
		const sides = new ResizeObserver(measureBeside);
		if (tag) sides.observe(tag);
		sides.observe(box);
		return () => sides.disconnect();
	});

	const rainText = $derived(
		data?.rainSoon
			? data.rainSoon.inHours === 0
				? t('pluie {pct} % maintenant', { pct: data.rainSoon.pct })
				: t('pluie {pct} % dans {hours} h', {
						pct: data.rainSoon.pct,
						hours: data.rainSoon.inHours
					})
			: null
	);
</script>

{#snippet gear()}
	<CardGear title={t('Météo')} fields={CARD_FIELDS['weather']} {hidden} {onhide} />
{/snippet}

<Panel
	tagAction={onhide ? gear : undefined}
	tag={t('MÉTÉO')}
	source={data?.place?.toUpperCase()}
	{status}
	hasData={!!data}
>
	<div class="weather" class:beside bind:this={box} data-search>
		<div class="now">
			<!-- L'icône et la température grandissent avec la largeur de la carte ; moyenne ou large, elles
			     montent à droite de l'étiquette, le temps qu'il fait dessous. -->
			<div class="main">
				<div class="figure">
					<WeatherIcon kind={data.kind} night={data.night} size="1.35em" label={data.label} />
					<div class="reading">
						<span class="temp">{deg(data.temp)}</span>
						{#if !hidden.has('details')}<span class="cw-label feels-small"
								>{t('ressenti {temp}', { temp: deg(data.feels) })}</span
							>{/if}
					</div>
				</div>
				<span class="condition font-mono">{data.label}</span>
			</div>
			<!-- Moyenne et large : une colonne à gauche, sous l'étiquette, la pluie comprise. -->
			{#if !hidden.has('details')}
				<p class="details font-mono">
					<span class="cw-label">{t('ressenti {temp}', { temp: deg(data.feels) })}</span>
					{#if typeof data.wind === 'number'}<span
							>{t('vent {speed} km/h', { speed: data.wind })}{typeof data.humidity === 'number'
								? ` · ${data.humidity} %`
								: ''}</span
						>{/if}
					{#if rainText}<span class="rain">{rainText}</span>{/if}
				</p>
			{/if}
		</div>
		<!-- Petite : la pluie sur sa ligne, sous la température. -->
		{#if rainText && !hidden.has('details')}<p class="rain rain-line font-mono">{rainText}</p>{/if}

		{#if curve && !hidden.has('hours')}
			<!-- La légende dit ce qu'est chaque tracé, et son échelle. -->
			<p class="legend font-mono">
				<span class="key-temp"
					>{t('température {low}° à {high}°', { low: curve.low, high: curve.high })}</span
				>
				<span class="key-rain"
					>{curve.rain
						? t('pluie, jusqu’à {pct} %', { pct: curve.rain })
						: t('pas de pluie prévue')}</span
				>
			</p>
			<svg class="hours" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">
				{#each hours as h, i (h.at)}
					{#if h.rain > 0}
						<rect
							class="drop"
							x={i * curve.step - 4}
							y={60 - (h.rain / 100) * 20}
							width="8"
							height={(h.rain / 100) * 20}
						/>
					{/if}
				{/each}
				<polyline points={curve.points} />
			</svg>
			<div class="ticks font-mono" aria-hidden="true">
				{#each hours as h, i (h.at)}
					{#if i % 4 === 0}<span style="left:{(i / Math.max(1, hours.length - 1)) * 100}%"
							>{hour.format(h.at)}</span
						>{/if}
				{/each}
			</div>
		{/if}

		{#if days.length && !hidden.has('days')}
			<ul class="days">
				{#each days as day (day.at)}
					<li>
						<span class="cw-label">{weekday.format(day.at)}</span>
						<WeatherIcon kind={day.kind} size="1.3rem" />
						<span class="font-mono"
							><b>{deg(day.max)}</b> <span class="min">{deg(day.min)}</span></span
						>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</Panel>

<style>
	/* La carte décide ce qu'elle montre selon sa propre largeur, pas celle de l'écran. */
	.weather {
		container-type: inline-size;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
	}
	/* La température monte dans l'en-tête de la carte : son corps ne doit pas la rogner. Elle n'a pas à
	   défiler, ce qui ne tient pas en hauteur se retire. */
	:global(.plateau-cell .panel-body:has(> .weather)) {
		overflow: visible;
	}
	.now {
		display: flex;
		align-items: center;
		gap: 0.4rem 0.75rem;
		min-width: 0;
	}
	.main {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.15rem;
	}
	.figure {
		display: flex;
		align-items: center;
		gap: 0.3em;
		font-size: clamp(1.9rem, 10cqi, 3.4rem);
	}
	.reading {
		display: flex;
		flex-direction: column;
		line-height: 1.1;
	}
	.temp {
		color: var(--acc);
		font-family: var(--font-mono);
		font-size: 1em;
		font-weight: 700;
	}
	.details {
		display: none;
		flex-direction: column;
		order: -1;
		gap: 0.2rem;
		min-width: 0;
		margin: 0 auto 0 0;
		color: var(--color-label);
		font-size: clamp(0.72rem, 3.2cqi, 0.9rem);
	}
	.condition {
		display: none;
		color: var(--color-bright);
		font-size: clamp(0.8rem, 3.6cqi, 1rem);
		font-weight: 600;
	}
	.rain {
		margin: 0;
		color: var(--sec);
	}
	.rain-line {
		font-size: 0.75rem;
	}
	.hours,
	.ticks,
	.legend,
	.days {
		display: none;
	}
	.legend {
		flex-wrap: wrap;
		gap: 0 0.9rem;
		margin: 0;
		color: var(--color-label);
		font-size: 0.66rem;
	}
	.key-temp::before,
	.key-rain::before {
		content: '';
		display: inline-block;
		margin-right: 0.35em;
		vertical-align: middle;
	}
	.key-temp::before {
		width: 0.9em;
		height: 2px;
		background: var(--acc);
	}
	.key-rain::before {
		width: 0.45em;
		height: 0.7em;
		background: color-mix(in srgb, var(--sec) 45%, transparent);
	}
	.hours {
		width: 100%;
		height: 2.8rem;
		overflow: visible;
	}
	.hours polyline {
		fill: none;
		stroke: var(--acc);
		stroke-width: 2;
		vector-effect: non-scaling-stroke;
	}
	.drop {
		fill: color-mix(in srgb, var(--sec) 45%, transparent);
	}
	.ticks {
		position: relative;
		height: 1rem;
		color: var(--color-label);
		font-size: 0.68rem;
	}
	.ticks span {
		position: absolute;
		translate: -50% 0;
		white-space: nowrap;
	}
	.ticks span:first-child {
		translate: 0 0;
	}
	.days {
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 0.4rem;
		margin: 0.2rem 0 0;
		padding: 0.5rem 0 0;
		border-top: 1px solid var(--color-line);
		list-style: none;
		text-align: center;
	}
	.days li {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.2rem;
		min-width: 0;
		font-size: 0.75rem;
	}
	.days b {
		color: var(--acc);
		font-weight: 600;
	}
	.min {
		color: var(--color-label);
	}
	/* Moyenne : le vent, l'humidité et les prochaines heures. */
	@container (min-width: 16rem) {
		.details,
		.condition {
			display: flex;
		}
		.feels-small {
			display: none;
		}
		.now {
			align-items: flex-start;
		}
		.main {
			margin-left: auto;
		}
		/* La température remonte dans le coin libre, à droite de l'étiquette : la hauteur de l'en-tête. */
		.beside .main {
			margin-top: -2.35rem;
		}
		/* Le haut des chiffres, pas celui de leur boîte (l'interligne et la jambe de la police), s'aligne sur
		   l'étiquette ; l'icône, plus haute, s'en écarte d'autant de part et d'autre. */
		.beside .figure {
			margin-top: -0.24em;
		}
		.rain-line {
			display: none;
		}
		.hours {
			display: block;
		}
		.ticks {
			display: block;
		}
		.legend {
			display: flex;
		}
	}
	/* Large : les 5 jours. */
	@container (min-width: 24rem) {
		.days {
			display: grid;
		}
	}
	/* Sur le plateau, la carte comble sa hauteur : la courbe des heures prend la place, jusqu'à 9 rem. */
	:global(.plateau-cell) .weather {
		flex: 1 1 auto;
		min-height: 0;
	}
	:global(.plateau-cell) .hours {
		flex: 1 1 2.8rem;
		min-height: 2.8rem;
		max-height: 9rem;
	}
	/* Pas la hauteur, quelle que soit la largeur : la carte entière, soit le corps plus 4,4 rem d'en-tête et de
	   marges. D'abord la courbe sans sa légende et fine, puis plus de courbe ; les jours, plus tôt. */
	@container card (max-height: 14.5rem) {
		.weather .legend {
			display: none;
		}
		.weather .hours {
			min-height: 1rem;
		}
	}
	@container card (max-height: 11.1rem) {
		.weather .hours,
		.weather .ticks {
			display: none;
		}
	}
	@container card (max-height: 18.875rem) {
		.weather .days {
			display: none;
		}
	}
</style>
