<script>
	/**
	 * Le badge du mode admin. Entier, avec sa puce et sa devise ; `compact`, pour l'en-tête : le triangle,
	 * ADMIN et LOCK, seuls lisibles à cette hauteur. Ses couleurs ne suivent pas le thème : c'est un
	 * avertissement, il tranche sur tous. Décoratif : le bouton ou le texte voisin le nomme.
	 * @type {{ compact?: boolean }}
	 */
	let { compact = false } = $props();

	const uid = $props.id();
	const row = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => i);
	/** Une bande à 45°, entre deux diagonales `x + y`. @param {number} from @param {number} to */
	const stripe = (from, to) => `M0 ${from}L${from} 0H${to}L0 ${to}Z`;
	const FRAME =
		'M38 180 180 38H960L1000 78H2040L2080 38H2468L2538 108V255L2508 285V490L2538 520V647L2468 717H2080L2040 677H1000L960 717H180L38 575Z';
	const LINE =
		'M54 187 187 54H953L993 94H2047L2087 54H2461L2522 115V248L2492 278V497L2522 527V640L2461 701H2087L2047 661H993L953 701H187L54 568Z';
	const PLATE =
		'M94 235 253 77H938L978 117H2050L2090 77H2450L2500 127V272L2475 297V482L2500 507V629L2450 679H2090L2050 639H212L94 521Z';
	const SMALL_FRAME =
		'M16 100 100 16H640L664 40H1100L1124 16H1404L1464 76V344L1404 404H1124L1100 380H664L640 404H100L16 320Z';
</script>

{#snippet warning()}
	<path
		d="M555 232 714 518H396Z"
		fill="none"
		stroke="#110e1f"
		stroke-width="29"
		stroke-linejoin="round"
	/>
	<path d="M537 316H574L567 418H543Z" />
	<circle cx="555" cy="462" r="20" />
{/snippet}

{#if compact}
	<svg class="badge" viewBox="0 0 1480 420" aria-hidden="true">
		<defs>
			<linearGradient id="{uid}-fill" x2="0" y2="1">
				<stop stop-color="#fff01f" />
				<stop offset="1" stop-color="#f0d200" />
			</linearGradient>
			<clipPath id="{uid}-band">
				<path d="M44 112 112 44H160L104 100V320L160 376H112L44 308Z" />
			</clipPath>
		</defs>
		<path d={SMALL_FRAME} fill="#141a22" stroke="#2fe0dc" stroke-width="16" />
		<path
			d="M44 112 112 44H628L652 68H1030L950 352H652L628 376H112L44 308Z"
			fill="url(#{uid}-fill)"
		/>
		<g clip-path="url(#{uid}-band)" fill="#110e1f">
			{#each row(6) as i (i)}<path d={stripe(188 + i * 64, 220 + i * 64)} />{/each}
		</g>
		<g fill="#110e1f">
			<g transform="translate(-134 -44) scale(.68)">{@render warning()}</g>
			<text
				class="display"
				x="392"
				y="296"
				font-size="262"
				textLength="540"
				lengthAdjust="spacingAndGlyphs">ADMIN</text
			>
		</g>
		<text
			class="display lock"
			x="1074"
			y="266"
			font-size="172"
			textLength="330"
			lengthAdjust="spacingAndGlyphs">LOCK</text
		>
	</svg>
{:else}
	<svg class="badge" viewBox="0 0 2576 756" aria-hidden="true">
		<defs>
			<linearGradient id="{uid}-fill" x2="0" y2="1">
				<stop stop-color="#fff01f" />
				<stop offset=".6" stop-color="#ffe600" />
				<stop offset="1" stop-color="#edcf00" />
			</linearGradient>
			<linearGradient id="{uid}-dark" x2="0" y2="1">
				<stop stop-color="#252b35" />
				<stop offset="1" stop-color="#0b1017" />
			</linearGradient>
			<pattern id="{uid}-scan" width="8" height="23" patternUnits="userSpaceOnUse">
				<rect width="8" height="4" fill="#110e1f" opacity=".07" />
			</pattern>
			<clipPath id="{uid}-band">
				<path d="M94 235 253 77H318L183 212V545L276 639H212L94 521Z" />
			</clipPath>
		</defs>
		<!-- Le halo : deux traits, pas de filtre à calculer. -->
		<g fill="none" stroke="#2fe0dc" stroke-linejoin="round">
			<path d={FRAME} stroke-width="72" opacity=".3" />
			<path d={FRAME} stroke-width="46" />
		</g>
		<path d={FRAME} fill="url(#{uid}-dark)" />
		<path d={LINE} fill="none" stroke="#24535c" stroke-width="3" />
		<path d={PLATE} fill="url(#{uid}-fill)" />
		<path d={PLATE} fill="url(#{uid}-scan)" />

		<g clip-path="url(#{uid}-band)" fill="#110e1f">
			{#each row(8) as i (i)}<path d={stripe(367 + i * 80, 407 + i * 80)} />{/each}
		</g>

		<!-- Les repères gravés dans le cadre et sur la plaque. -->
		<g fill="#070a0f">
			{#each row(3) as i (i)}
				<path d="M{1422 + i * 39} 77h25l-13 26h-25z" />
				<path d="M{1408 + i * 40} 653h26l16 26h-26z" />
			{/each}
			{#each row(2) as i (i)}<path d="M{2147 + i * 44} 46h26l-13 16h-26z" />{/each}
		</g>
		<g fill="#110e1f" opacity=".3">
			{#each row(3) as i (i)}<path d="M{1912 + i * 35} 118h21l-14 22h-21z" />{/each}
			{#each row(4) as i (i)}<path d="M{1780 + i * 35} 611h22l-15 27h-22z" />{/each}
			<path d="M2433 300h28v5h-28zM2444 324h17v5h-17zM2444 347h17v5h-17zM2433 370h28v5h-28z" />
		</g>
		<path
			d="M349 126H309V166M309 561V601H349M2147 602V636H2111"
			fill="none"
			stroke="#110e1f"
			stroke-width="6"
			opacity=".65"
		/>
		<path
			d="M2152 149H2129V241H2152M2398 149H2422V241H2398"
			fill="none"
			stroke="#110e1f"
			stroke-width="6"
		/>
		{#each [2200, 2275, 2349] as x (x)}
			<circle cx={x} cy="195" r="17" fill="#3ce3dc" stroke="#110e1f" stroke-width="6" />
		{/each}

		<g fill="#110e1f">
			{@render warning()}
			<text
				class="display"
				x="793"
				y="384"
				font-size="252"
				textLength="887"
				lengthAdjust="spacingAndGlyphs">ADMIN</text
			>
			<text
				class="display"
				x="800"
				y="504"
				font-size="97"
				textLength="1330"
				lengthAdjust="spacingAndGlyphs">ROOT_SHELL // AUTH: NETRUNNER</text
			>
		</g>

		<!-- La puce. -->
		<g fill="#4a5058">
			{#each row(5) as i (i)}
				<rect x={2286 + i * 26} y="383" width="13" height="242" rx="3" />
				<rect x="2254" y={437 + i * 29} width="180" height="14" rx="3" />
			{/each}
		</g>
		<rect
			x="2275"
			y="405"
			width="138"
			height="199"
			rx="8"
			fill="#1a1f27"
			stroke="#0b0e13"
			stroke-width="4"
		/>
		<rect
			x="2287"
			y="417"
			width="114"
			height="175"
			rx="5"
			fill="none"
			stroke="#343b45"
			stroke-width="3"
		/>
		<circle cx="2304" cy="435" r="7" fill="#0b0e13" />
		<rect x="2301" y="502" width="86" height="5" fill="#24535c" />
		<g class="mono" fill="#8d9aa8" text-anchor="middle">
			<text x="2344" y="477" font-size="31">0x00</text>
			<text x="2344" y="552" font-size="25">SYS_LVL</text>
		</g>

		<path d="M526 652H778L766 694H510Z" fill="#ffe81a" />
		<g class="mono" fill="#110e1f">
			<text x="566" y="683" font-size="30" textLength="137" lengthAdjust="spacingAndGlyphs"
				>NET_LINK</text
			>
			<circle cx="741" cy="673" r="7" />
		</g>
		<rect x="796" y="664" width="34" height="18" fill="#2fb5b8" />
	</svg>
{/if}

<style>
	.badge {
		display: block;
		width: 100%;
		height: auto;
	}
	.display {
		font-family: var(--font-display);
		font-weight: 700;
	}
	.lock {
		fill: #3ce3dc;
	}
	.mono {
		font-family: var(--font-mono);
		font-weight: 700;
	}
</style>
