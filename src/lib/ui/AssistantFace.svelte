<script>
	/**
	 * La bouille de l'assistant : un casque de netrunner, visière noire, deux yeux en LED et une prise neurale
	 * à la tempe. Au repos, il cligne de loin en loin ; quand il lit et réfléchit, ses yeux balaient la
	 * visière et sa bouche, un petit vumètre, s'agite ; éteint, ses yeux sont gris. Tout s'arrête sous
	 * `prefers-reduced-motion`, en mode léger ou sans animations.
	 * @type {{ mood?: 'idle' | 'busy' | 'off' | 'error' }}
	 */
	let { mood = 'idle' } = $props();
</script>

<svg class="face {mood}" viewBox="0 0 48 48" aria-hidden="true">
	<polygon class="helmet" points="13,5 35,5 42,13 42,31 34,43 14,43 6,31 6,13" />
	<polygon class="mark" points="21,8 27,8 24,11.5" />
	<polygon class="visor" points="8,17 40,17 38,27 10,27" />
	<rect class="eye" x="14" y="20" width="7" height="3.5" />
	<rect class="eye" x="27" y="20" width="7" height="3.5" />
	<g class="mouth">
		<rect x="17" y="33" width="2" height="4" />
		<rect x="21" y="33" width="2" height="4" />
		<rect x="25" y="33" width="2" height="4" />
		<rect x="29" y="33" width="2" height="4" />
	</g>
	<path class="jack" d="M42 21h3v8h-3" />
</svg>

<style>
	.face {
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.helmet {
		fill: color-mix(in srgb, var(--sec) 10%, #000);
		stroke: var(--sec);
		stroke-width: 1.2;
	}
	.mark {
		fill: var(--acc);
	}
	.visor {
		fill: #000;
		stroke: color-mix(in srgb, var(--sec) 60%, transparent);
		stroke-width: 0.8;
	}
	.eye {
		fill: var(--acc);
		filter: drop-shadow(0 0 1.5px var(--acc));
		transform-box: fill-box;
		transform-origin: center;
	}
	.mouth rect {
		fill: var(--sec);
		transform-box: fill-box;
		transform-origin: bottom;
	}
	.jack {
		fill: none;
		stroke: var(--acc);
		stroke-width: 1.2;
	}
	.off .eye,
	.off .mark {
		fill: var(--color-label);
		filter: none;
	}
	.error .eye {
		fill: var(--color-red);
		filter: drop-shadow(0 0 1.5px var(--color-red));
	}
	/* Au repos : un clignement toutes les 7 s. */
	.idle .eye {
		animation: blink 7s step-end infinite;
	}
	/* Il lit : les yeux balaient la visière, la bouche s'agite. */
	.busy .eye {
		animation: scan 1.1s ease-in-out infinite alternate;
	}
	.busy .mouth rect {
		animation: talk 0.5s steps(3) infinite alternate;
	}
	.busy .mouth rect:nth-child(2) {
		animation-delay: -0.2s;
	}
	.busy .mouth rect:nth-child(3) {
		animation-delay: -0.35s;
	}
	.busy .mouth rect:nth-child(4) {
		animation-delay: -0.1s;
	}
	@keyframes blink {
		0%,
		96% {
			transform: none;
		}
		97% {
			transform: scaleY(0.15);
		}
	}
	@keyframes scan {
		from {
			transform: translateX(-2.5px);
		}
		to {
			transform: translateX(2.5px);
		}
	}
	@keyframes talk {
		from {
			transform: scaleY(0.3);
		}
		to {
			transform: scaleY(1.2);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.face * {
			animation: none !important;
		}
	}
	:global(.still) .face *,
	:global(.light) .face * {
		animation: none !important;
	}
</style>
