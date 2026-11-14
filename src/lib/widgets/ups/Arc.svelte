<script>
	/**
	 * Un arc électrique sur la borne de la batterie : quelques éclairs en zigzag et des étincelles qui
	 * s'envolent. Chaque décharge se dessine au hasard, puis disparaît. Rien ne reste à l'écran.
	 * `burst` : la décharge franche (dépôt de la carte, coupure, retour du courant). `crackle` : le petit
	 * grésillement d'une coupure qui dure.
	 */

	const BURST_MS = 650;

	/** @type {{ id: number, bolts: string[], sparks: { dx: number, dy: number, delay: number }[] }[]} */
	let shocks = $state([]);
	let next = 0;

	/** @param {number} min @param {number} max */
	const between = (min, max) => min + Math.random() * (max - min);

	/**
	 * Un éclair qui saute de la borne au boîtier, comme un court-circuit : une ligne brisée de `from` à
	 * `to`, bombée vers l'extérieur de la batterie et déviée à chaque segment.
	 * @param {[number, number]} from
	 * @param {[number, number]} to
	 * @param {number} bulge Vers le haut si négatif.
	 */
	function bolt([x1, y1], [x2, y2], bulge) {
		const steps = 7;
		const points = [];
		for (let i = 0; i <= steps; i++) {
			const t = i / steps;
			const edge = i === 0 || i === steps;
			const x = x1 + (x2 - x1) * t + (edge ? 0 : between(-3, 3));
			const y = y1 + (y2 - y1) * t + 4 * bulge * t * (1 - t) + (edge ? 0 : between(-3.5, 3.5));
			points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
		}
		return points.join(' ');
	}

	/** Le haut et le bas du boîtier, vus de la borne, en unités du dessin (1 rem = 16). */
	const EDGE_Y = 19;

	/** @param {'burst' | 'crackle'} kind */
	export function fire(kind) {
		const strong = kind === 'burst';
		const id = next++;
		const sides = strong ? [-1, 1, Math.random() < 0.5 ? -1 : 1] : [Math.random() < 0.5 ? -1 : 1];
		const bolts = sides.map((side) =>
			bolt(
				[1, side * between(2, 6)],
				[-between(14, strong ? 60 : 34), side * EDGE_Y],
				side * between(strong ? 10 : 6, strong ? 20 : 12)
			)
		);
		const sparks = Array.from({ length: strong ? 12 : 4 }, () => {
			// Vers le haut ou le bas, jamais vers les chiffres à droite.
			const angle = (Math.random() < 0.5 ? -1 : 1) * between(0.9, 2.5);
			const distance = between(strong ? 16 : 10, strong ? 40 : 22);
			return {
				dx: Math.cos(angle) * distance,
				// Les étincelles retombent un peu : un arc, pas une étoile.
				dy: Math.sin(angle) * distance + between(4, 12),
				delay: between(0, strong ? 120 : 60)
			};
		});
		shocks = [...shocks, { id, bolts, sparks }];
		setTimeout(() => (shocks = shocks.filter((shock) => shock.id !== id)), BURST_MS + 150);
	}
</script>

{#each shocks as shock (shock.id)}
	<svg class="arc" viewBox="-60 -60 120 120" aria-hidden="true">
		{#each shock.bolts as points, i (i)}
			<polyline class="bolt" {points} style="animation-delay:{i * 40}ms" />
		{/each}
		{#each shock.sparks as spark, i (i)}
			<line
				class="spark"
				x1="0"
				y1="0"
				x2={(spark.dx * 0.12).toFixed(1)}
				y2={(spark.dy * 0.12).toFixed(1)}
				style="--dx:{spark.dx.toFixed(1)}px;--dy:{spark.dy.toFixed(
					1
				)}px;animation-delay:{spark.delay.toFixed(0)}ms"
			/>
		{/each}
	</svg>
{/each}

<style>
	/* Posé sur la borne : le centre du dessin est le point de contact. */
	.arc {
		position: absolute;
		top: 50%;
		left: 100%;
		width: 7.5rem;
		height: 7.5rem;
		margin: -3.75rem 0 0 -3.75rem;
		overflow: visible;
		pointer-events: none;
		z-index: 2;
	}
	.bolt {
		fill: none;
		stroke: #fff;
		stroke-width: 1.4;
		stroke-linejoin: bevel;
		opacity: 0;
		filter: var(
			--no-glow,
			drop-shadow(0 0 3px var(--c)) drop-shadow(0 0 calc(6px * var(--glow)) var(--c))
		);
		animation: ups-bolt 0.45s steps(1) both;
	}
	/* Un arc ne fond pas : il claque, s'éteint, reclaque. */
	@keyframes ups-bolt {
		0% {
			opacity: 1;
		}
		18% {
			opacity: 0.15;
		}
		30% {
			opacity: 1;
		}
		52% {
			opacity: 0.3;
		}
		64% {
			opacity: 0.9;
		}
		82%,
		100% {
			opacity: 0;
		}
	}
	.spark {
		stroke: color-mix(in srgb, var(--c) 40%, #fff);
		stroke-width: 1.2;
		stroke-linecap: round;
		opacity: 0;
		animation: ups-spark 0.55s cubic-bezier(0.2, 0.7, 0.4, 1) both;
	}
	@keyframes ups-spark {
		0% {
			opacity: 1;
			transform: translate(0, 0);
		}
		70% {
			opacity: 0.9;
		}
		100% {
			opacity: 0;
			transform: translate(var(--dx), var(--dy));
		}
	}
</style>
