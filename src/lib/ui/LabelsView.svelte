<script>
	import { parseDataKey } from '#lib/config/instances.js';
	import { decode } from '#lib/fx/decode.js';
	import { glitchCard, glitchSection } from '#lib/fx/glitch.js';
	import { CARD_SIZES, PLATEAU_CELL_REM } from '#lib/widgets/plateau.js';
	import { WIDGETS } from '#lib/widgets/registry.js';
	import { summaryOf } from '#lib/widgets/summary.js';
	import { CARD_CATEGORIES } from '#lib/widgets/types.js';

	/**
	 * La vue en étiquettes d'un desk : à gauche le dock, les cartes de tous les desks en étiquettes rangées en
	 * socles, qui ne bouge pas ; à droite la scène, où s'ouvrent les cartes cliquées. Rien ne défile dans le
	 * dock : quand la place manque, les puces perdent leur chiffre, se serrent, puis le dock s'élargit.
	 * @type {{
	 *   slots: import('#lib/widgets/layout.js').Slot[],
	 *   group?: string,
	 *   pinned?: string[],
	 *   propsOf: (key: string) => any,
	 *   card: import('svelte').Snippet<[any]>,
	 *   animated: boolean,
	 *   active: boolean,
	 *   onsave?: (labels: { group?: string, pinned?: string[] }) => Promise<string | null>
	 * }}
	 */
	let { slots, group = 'triage', pinned = [], propsOf, card, animated, active, onsave } = $props();

	/** Les cartes ouvertes dans la scène : les gardées au chargement. */
	let open = $state(/** @type {string[]} */ ([]));
	let opened = false;
	$effect(() => {
		if (opened) return;
		opened = true;
		open = pinned.filter((key) => slots.some((slot) => slot.key === key));
	});
	/** Le choix de socles de cette visite, en attendant que le YAML le garde. */
	let chosenGroup = $state(/** @type {string | null} */ (null));
	const grouping = $derived(chosenGroup ?? group);
	let message = $state('');

	/** Le nom d'une étiquette : le titre de la carte, et sa source quand elle en nomme une. */
	/** @param {any} slot */
	function nameOf(slot) {
		const title = (WIDGETS[slot.type]?.meta.title ?? slot.type).toUpperCase();
		const { sources } = parseDataKey(slot.dataKey);
		return { title, source: sources.join('+').toUpperCase() };
	}

	const labels = $derived(
		slots
			.filter((slot) => WIDGETS[slot.type])
			.map((slot) => ({
				slot,
				...nameOf(slot),
				category: WIDGETS[slot.type].meta.category ?? 'tools',
				summary: summaryOf(slot.type, propsOf(slot.dataKey))
			}))
	);
	/** @param {{ summary: { level: string } }} label */
	const alarm = (label) => label.summary.level === 'warn' || label.summary.level === 'down';

	const socles = $derived.by(() => {
		const byCategory = CARD_CATEGORIES.map(({ id, label }) => ({
			id,
			name: label,
			watch: false,
			items: labels.filter(
				(item) => item.category === id && (grouping !== 'triage' || !alarm(item))
			)
		}));
		const known = new Set(CARD_CATEGORIES.map(({ id }) => id));
		const others = labels.filter(
			(item) => !known.has(item.category) && (grouping !== 'triage' || !alarm(item))
		);
		if (others.length)
			byCategory.push({ id: 'other', name: 'AUTRES', watch: false, items: others });
		const rest = byCategory.filter((socle) => socle.items.length);
		if (grouping !== 'triage') return rest;
		const watch = labels
			.filter(alarm)
			.sort((a, b) => Number(b.summary.level === 'down') - Number(a.summary.level === 'down'));
		return [{ id: 'watch', name: 'À SURVEILLER', watch: true, items: watch }, ...rest];
	});

	const two = (/** @type {number} */ n) => String(n).padStart(2, '0');

	const openSlots = $derived(
		open.map((key) => slots.find((slot) => slot.key === key)).filter((slot) => slot !== undefined)
	);
	const servicesSlot = $derived(slots.find((slot) => slot.type === 'services'));
	const calm = $derived(labels.filter((item) => !alarm(item)).length);
	const worst = $derived(
		labels.some((item) => item.summary.level === 'down')
			? 'down'
			: labels.some((item) => item.summary.level === 'warn')
				? 'warn'
				: 'ok'
	);

	/* ---------- Ouvrir, fermer, garder ---------- */
	let jacking = $state('');
	/** @param {string} key */
	function toggle(key) {
		if (open.includes(key)) {
			open = open.filter((other) => other !== key);
			return;
		}
		open = [...open, key];
		if (!animated) return;
		// Se brancher : la carte s'ouvre sous une ligne de balayage, et glitche une fois.
		jacking = key;
		setTimeout(() => {
			glitchCard(document.querySelector(`[data-scene="${CSS.escape(key)}"] section`));
		}, 60);
		setTimeout(() => {
			if (jacking === key) jacking = '';
		}, 420);
	}

	/** @param {{ group?: string, pinned?: string[] }} change */
	async function save(change) {
		if (!onsave) return;
		message = (await onsave({ group: grouping, pinned, ...change })) ?? '';
	}
	/** @param {string} key */
	function pin(key) {
		const next = pinned.includes(key) ? pinned.filter((other) => other !== key) : [...pinned, key];
		save({ pinned: next });
	}
	/** @param {string} next */
	function regroup(next) {
		chosenGroup = next;
		save({ group: next });
	}

	/* ---------- Le dock tient sur l'écran ---------- */
	/** @type {HTMLElement | undefined} */
	let dock = $state();
	/** @type {HTMLElement | undefined} */
	let view = $state();
	/**
	 * Chaque cran, du plus discret au plus coûteux pour la scène : sans chiffre, serrées, un dock plus large,
	 * puis ses socles sur deux colonnes. Posés à la main : la mesure doit voir chaque cran aussitôt.
	 */
	const STEPS = [
		['', '27%'],
		['bare', '27%'],
		['bare tight', '27%'],
		['bare tight', '33%'],
		['bare tight', '40%'],
		['bare tight two', '40%']
	];
	function fit() {
		if (!dock || !view || !active) return;
		for (const [level, width] of STEPS) {
			dock.dataset.fit = level;
			view.style.setProperty('--dock', width);
			if (dock.scrollHeight <= dock.clientHeight + 1) break;
		}
	}
	$effect(() => {
		void socles;
		void active;
		fit();
	});
	$effect(() => {
		if (!view) return;
		const observer = new ResizeObserver(() => fit());
		observer.observe(view);
		return () => observer.disconnect();
	});

	/* ---------- Une alerte qui naît : un glitch, une fois, et son résumé se décode ---------- */
	let seen = /** @type {Set<string> | null} */ (null);
	let decoding = $state(/** @type {Record<string, string>} */ ({}));
	$effect(() => {
		const now = new Set(labels.filter(alarm).map((item) => item.slot.key));
		const before = seen;
		seen = now;
		// Au premier relevé, rien ne naît : ce qui est déjà en alerte l'était avant l'arrivée.
		if (!before || !animated) return;
		for (const key of now) {
			if (before.has(key)) continue;
			const text = labels.find((item) => item.slot.key === key)?.summary.text ?? '';
			requestAnimationFrame(() => {
				const row = dock?.querySelector(`[data-label="${CSS.escape(key)}"]`);
				if (row) glitchSection(row);
			});
			decode(text, 520, (frame) => (decoding = { ...decoding, [key]: frame }));
			setTimeout(() => {
				const { [key]: _, ...others } = decoding;
				decoding = others;
			}, 560);
		}
	});

	/* ---------- La fiche de survol ---------- */
	let hud = $state(/** @type {null | { label: any, x: number, y: number }} */ (null));
	/** @type {HTMLElement | undefined} */
	let hudBox = $state();
	/** @param {Event} event @param {any} label */
	function showHud(event, label) {
		const box = /** @type {HTMLElement} */ (event.currentTarget).getBoundingClientRect();
		hud = { label, x: box.right + 10, y: box.top + box.height / 2 };
	}
	$effect(() => {
		if (!hud || !hudBox) return;
		// Pas de place à droite : la fiche passe à gauche de l'étiquette ; elle reste dans l'écran.
		const width = hudBox.offsetWidth;
		const height = hudBox.offsetHeight;
		if (hud.x + width > innerWidth - 8) hudBox.style.left = `${Math.max(8, hud.x - width - 20)}px`;
		hudBox.style.top = `${Math.min(innerHeight - height - 8, Math.max(8, hud.y - height / 2))}px`;
	});
	/** @type {Record<string, string>} */
	const WORDS = { ok: 'EN ORDRE', warn: 'ALERTE', down: 'EN PANNE', loading: 'RELEVÉ EN COURS' };

	/** La place d'une carte ouverte : sa taille d'ajout, sans dépasser la scène. @param {string} type */
	function sizeOf(type) {
		const [w, h] = CARD_SIZES[type]?.def ?? [18, 10];
		return `width:min(100%, ${w * PLATEAU_CELL_REM}rem);height:${h * PLATEAU_CELL_REM}rem`;
	}
</script>

<div class="labels" class:animated bind:this={view}>
	<aside class="dock" bind:this={dock} aria-label="Étiquettes" data-fit="">
		<div class="dock-tools">
			<span class="font-mono text-micro text-label" id="labels-group">SOCLES</span>
			<div class="seg" role="group" aria-labelledby="labels-group">
				{#each [['triage', 'TRIAGE'], ['category', 'RUBRIQUE']] as [id, text] (id)}
					<button
						type="button"
						class="font-mono"
						aria-pressed={grouping === id}
						onclick={() => regroup(id)}>{text}</button
					>
				{/each}
			</div>
			{#if message}<span class="message" role="alert">{message}</span>{/if}
		</div>
		{#each socles as socle, i (socle.id)}
			<section class="socle" class:watch={socle.watch} aria-label={socle.name}>
				<h3 class="socle-head font-mono">
					<span class="addr" aria-hidden="true">0x{two(i + 1)} //</span>
					{socle.name}
					<span class="count" aria-hidden="true">
						{#if socle.watch}
							{socle.items.length ? `· ${two(socle.items.length)} À VOIR` : ''}
						{:else}
							· {two(socle.items.length)}
							{socle.items.length > 1 ? 'MODULES' : 'MODULE'}
						{/if}
					</span>
				</h3>
				{#if !socle.items.length}
					<p class="quiet font-mono">Rien à signaler.</p>
				{/if}
				{#each socle.items.filter(alarm) as label (label.slot.key)}
					{@const isOpen = open.includes(label.slot.key)}
					<button
						type="button"
						class="row {label.summary.level}"
						class:open={isOpen}
						data-label={label.slot.key}
						aria-expanded={isOpen}
						onclick={() => toggle(label.slot.key)}
						onpointerenter={(event) => showHud(event, label)}
						onpointerleave={() => (hud = null)}
						onfocus={(event) => showHud(event, label)}
						onblur={() => (hud = null)}
					>
						<span class="dot {label.summary.level}"></span>
						<span class="name">{label.title}</span>
						<span class="text font-mono"
							>{decoding[label.slot.key] ?? (label.summary.text || label.source)}</span
						>
						<span class="caret font-mono" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
					</button>
				{/each}
				{#if socle.items.some((item) => !alarm(item))}
					<div class="chips">
						{#each socle.items.filter((item) => !alarm(item)) as label (label.slot.key)}
							{@const isOpen = open.includes(label.slot.key)}
							<button
								type="button"
								class="chip"
								class:open={isOpen}
								data-label={label.slot.key}
								aria-expanded={isOpen}
								aria-label="{label.title}{label.source ? ` ${label.source}` : ''}, {label.summary
									.text || WORDS[label.summary.level]}"
								onclick={() => toggle(label.slot.key)}
								onpointerenter={(event) => showHud(event, label)}
								onpointerleave={() => (hud = null)}
								onfocus={(event) => showHud(event, label)}
								onblur={() => (hud = null)}
							>
								<span class="dot {label.summary.level}"></span>
								<span class="name">{label.title}</span>
								{#if label.summary.short}<span class="short font-mono">{label.summary.short}</span
									>{/if}
							</button>
						{/each}
					</div>
				{/if}
			</section>
		{/each}
	</aside>

	<div class="scene" aria-label="Scène">
		{#each openSlots as slot (slot.key)}
			{@const { title, source } = nameOf(slot)}
			<div class="scene-cell" class:jack={jacking === slot.key} style={sizeOf(slot.type)}>
				<div class="scene-bar font-mono">
					<span class="scene-name">{title}{source ? ` // ${source}` : ''}</span>
					{#if onsave}
						<button
							type="button"
							aria-pressed={pinned.includes(slot.key)}
							title="Garder ouverte au chargement"
							onclick={() => pin(slot.key)}
							>{pinned.includes(slot.key) ? '◆ GARDÉE' : '◇ GARDER'}</button
						>
					{/if}
					<button type="button" onclick={() => toggle(slot.key)} aria-label="Fermer {title}"
						>✕</button
					>
				</div>
				<div class="scene-card" data-scene={slot.key}>{@render card(slot)}</div>
			</div>
		{:else}
			<div class="zen">
				<p class="zen-state {worst}">
					<strong
						>{worst === 'down'
							? 'EN PANNE'
							: worst === 'warn'
								? 'À SURVEILLER'
								: 'SYSTÈME NOMINAL'}</strong
					>
					<span class="font-mono">
						{two(calm)} / {two(labels.length)} modules au calme · une étiquette s'ouvre ici
					</span>
				</p>
				{#if servicesSlot}
					<!-- À sa hauteur d'ajout : étirée sur toute la scène, sa matrice devenait énorme. -->
					<div
						class="scene-cell zen-services"
						style="height:{CARD_SIZES.services.def[1] * PLATEAU_CELL_REM}rem"
					>
						<div class="scene-card">{@render card(servicesSlot)}</div>
					</div>
				{/if}
			</div>
		{/each}
	</div>

	{#if hud}
		{@const { label } = hud}
		<div
			class="hud {label.summary.level}"
			role="tooltip"
			bind:this={hudBox}
			style="left:{hud.x}px;top:{hud.y}px"
		>
			<div class="hud-head">
				<span>{label.title}</span><small class="font-mono">{label.source}</small>
			</div>
			{#if label.summary.text}<div class="hud-text font-mono">{label.summary.text}</div>{/if}
			<div class="hud-state font-mono">{WORDS[label.summary.level]}</div>
		</div>
	{/if}
</div>

<style>
	/* Le dock à gauche, la scène à droite ; le dock ne défile pas, il se resserre (voir `fit`). */
	.labels {
		--trace: color-mix(in srgb, var(--acc) 22%, transparent);
		--pad: color-mix(in srgb, var(--acc) 30%, #000);
		display: grid;
		grid-template-columns: minmax(15rem, var(--dock, 27%)) minmax(0, 1fr);
		gap: 0.75rem;
		height: 100%;
		min-height: 0;
	}
	.dock {
		min-height: 0;
		overflow-y: auto;
		display: grid;
		gap: 0.5rem;
		align-content: start;
	}
	.dock-tools {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex-wrap: wrap;
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--color-line);
	}
	.seg button {
		min-height: var(--hit);
		padding: 0 0.75rem;
		font-size: var(--text-micro);
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	.seg button + button {
		border-left: 1px solid var(--color-line);
	}
	.seg button[aria-pressed='true'] {
		color: #fff;
		background: rgb(255 255 255 / 0.08);
		box-shadow: inset 0 -2px 0 var(--acc);
		font-weight: 700;
	}
	.message {
		color: var(--color-warn);
		font-size: 0.8rem;
	}

	/* Un socle : un bus le long du bord, une piste par rangée de puces, une pastille de chaque côté. */
	.socle {
		position: relative;
		border: 1px solid var(--color-line-soft);
		background: rgb(11 11 13 / 0.85);
	}
	.socle::before {
		content: '';
		position: absolute;
		left: 3px;
		top: 1.9rem;
		bottom: 0.5rem;
		width: 1px;
		background: var(--trace);
	}
	.socle.watch {
		border-color: color-mix(in srgb, var(--color-warn) 50%, transparent);
	}
	.socle-head {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 0;
		padding: 0.25rem 0.6rem;
		border-bottom: 1px solid var(--color-line-soft);
		font-size: 0.78rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--color-bright);
	}
	.socle.watch .socle-head {
		color: var(--color-warn);
	}
	.addr {
		color: var(--acc);
		font-weight: 400;
		letter-spacing: 0.04em;
	}
	.socle.watch .addr {
		color: var(--color-warn);
	}
	.count {
		margin-left: auto;
		font-weight: 400;
		color: var(--color-label);
		letter-spacing: 0.08em;
	}
	.quiet {
		margin: 0;
		padding: 0.5rem 0.6rem;
		font-size: 0.75rem;
		color: var(--color-label);
	}

	.dot {
		flex: none;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: var(--color-green);
		opacity: 0.6;
	}
	.dot.warn {
		background: var(--color-warn);
		opacity: 1;
		box-shadow: 0 0 0.5rem var(--color-warn);
	}
	.dot.down {
		background: var(--color-red);
		opacity: 1;
		box-shadow: 0 0 0.5rem var(--color-red);
	}
	.dot.loading {
		background: var(--color-label);
	}
	.name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 0.82rem;
		letter-spacing: 0.1em;
		color: var(--color-label);
		white-space: nowrap;
	}

	/* Une étiquette en alerte : sa ligne entière, avec son résumé. */
	.row {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		min-height: var(--hit);
		padding: 0 0.5rem 0 0.75rem;
		border-bottom: 1px solid var(--color-line-soft);
		text-align: left;
	}
	.row .name,
	.row:hover .name,
	.row.open .name {
		color: #fff;
	}
	.row .text {
		flex: 1;
		min-width: 0;
		font-size: 0.72rem;
		line-height: 1.25;
		color: var(--color-bright);
		overflow-wrap: anywhere;
	}
	.caret {
		color: var(--color-label);
	}
	.row.open {
		background: color-mix(in srgb, var(--acc) 8%, transparent);
	}
	.row::before {
		content: '';
		position: absolute;
		left: 1px;
		top: 50%;
		width: 4px;
		height: 4px;
		margin-top: -2px;
		background: var(--pad);
	}
	.row.warn::before {
		background: var(--color-warn);
		box-shadow: 0 0 6px var(--color-warn);
	}
	.row.down::before {
		background: var(--color-red);
		box-shadow: 0 0 6px var(--color-red);
	}

	/* Les puces : les étiquettes au calme, côte à côte, sur leur piste. */
	.chips {
		--pitch: calc(var(--hit) + 4px);
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding: 6px;
		background: repeating-linear-gradient(
			to bottom,
			transparent 0 calc(var(--hit) / 2 - 1px),
			var(--trace) calc(var(--hit) / 2 - 1px) calc(var(--hit) / 2),
			transparent calc(var(--hit) / 2) var(--pitch)
		);
		background-position: 0 6px;
	}
	.chip {
		position: relative;
		flex: 1 1 auto;
		min-height: var(--hit);
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0 0.6rem;
		border: 1px solid var(--color-line-soft);
		background: #0b0b0d;
		text-align: left;
	}
	.chip:hover {
		border-color: var(--color-line);
	}
	.chip:hover .name,
	.chip.open .name {
		color: #fff;
	}
	.chip.open {
		border-color: var(--acc);
		background: color-mix(in srgb, var(--acc) 7%, #0b0b0d);
	}
	.chip::before,
	.chip::after {
		content: '';
		position: absolute;
		top: 50%;
		width: 4px;
		height: 4px;
		margin-top: -2px;
		background: var(--pad);
	}
	.chip::before {
		left: -3px;
	}
	.chip::after {
		right: -3px;
	}
	.chip:hover::before,
	.chip:hover::after,
	.chip.open::before,
	.chip.open::after {
		background: var(--acc);
		box-shadow: 0 0 6px var(--acc);
	}
	.short {
		margin-left: auto;
		font-size: 0.72rem;
		color: var(--color-bright);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	/* Les crans du dock, posés par `fit` quand la place manque. */
	.dock:global([data-fit~='bare']) .short {
		display: none;
	}
	.dock:global([data-fit~='bare']) .chip {
		flex: 0 1 auto;
	}
	.dock:global([data-fit~='bare']) .chips {
		--pitch: calc(var(--hit) + 3px);
		gap: 3px;
	}
	.dock:global([data-fit~='tight']) .chip {
		padding: 0 0.4rem;
		gap: 0.3rem;
	}
	.dock:global([data-fit~='tight']) .name {
		font-size: 0.72rem;
		letter-spacing: 0.06em;
	}
	.dock:global([data-fit~='two']) {
		display: block;
		columns: 2;
		column-gap: 0.5rem;
	}
	.dock:global([data-fit~='two']) > * {
		break-inside: avoid;
		margin-bottom: 0.5rem;
	}

	/* La scène : les cartes ouvertes à leur taille d'ajout ; elle seule peut défiler. */
	.scene {
		min-height: 0;
		overflow: auto;
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: 0.75rem;
	}
	.scene-cell {
		position: relative;
		display: flex;
		flex-direction: column;
		max-width: 100%;
		min-height: 0;
	}
	.scene-bar {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		font-size: var(--text-micro);
		color: var(--color-label);
	}
	.scene-name {
		margin-right: auto;
		letter-spacing: 0.1em;
	}
	.scene-bar button {
		min-width: var(--hit);
		min-height: 2rem;
		padding: 0 0.5rem;
		letter-spacing: 0.08em;
		color: var(--color-label);
	}
	.scene-bar button:hover,
	.scene-bar button[aria-pressed='true'] {
		color: var(--acc);
	}
	.scene-card {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.scene-card > :global(.slot) {
		flex: 1;
		min-height: 0;
		container: card / size;
	}
	/* Se brancher : la carte se dévoile de haut en bas, par paliers, sous une ligne de balayage. */
	.animated .scene-cell.jack .scene-card {
		animation: jack-in 340ms steps(9) both;
	}
	.animated .scene-cell.jack::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		height: 2px;
		z-index: 4;
		pointer-events: none;
		background: var(--acc);
		box-shadow: 0 0 14px var(--acc);
		animation: scan 340ms linear forwards;
	}
	@keyframes jack-in {
		from {
			clip-path: inset(0 0 100% 0);
		}
		to {
			clip-path: inset(0 0 0 0);
		}
	}
	@keyframes scan {
		from {
			top: 2rem;
			opacity: 1;
		}
		90% {
			opacity: 1;
		}
		to {
			top: 100%;
			opacity: 0;
		}
	}

	/* ZEN : la scène vide dit l'état d'ensemble et garde les services sous la main. */
	.zen {
		display: grid;
		gap: 1rem;
		align-content: start;
		width: 100%;
		height: 100%;
		min-height: 0;
		grid-template-rows: auto minmax(0, auto);
	}
	.zen-state {
		display: flex;
		align-items: baseline;
		gap: 1rem;
		flex-wrap: wrap;
		margin: 0;
	}
	.zen-state strong {
		font: 700 2.2rem/1 var(--font-display);
		letter-spacing: 0.06em;
		color: var(--color-green);
	}
	.zen-state.warn strong {
		color: var(--color-warn);
	}
	.zen-state.down strong {
		color: var(--color-red);
	}
	.zen-state span {
		font-size: 0.8rem;
		color: var(--color-label);
	}
	.zen-services {
		width: 100%;
		max-height: 100%;
		min-height: 0;
	}

	/* La fiche de survol : angles coupés, liseré à la couleur de l'état. */
	.hud {
		position: fixed;
		z-index: 50;
		width: 16rem;
		padding: 0.6rem 0.75rem;
		pointer-events: none;
		display: grid;
		gap: 0.35rem;
		background: rgb(11 11 13 / 0.96);
		border-left: 2px solid var(--acc);
		box-shadow:
			inset 0 1px 0 var(--color-line),
			inset -1px 0 0 var(--color-line),
			inset 0 -1px 0 var(--color-line);
		clip-path: polygon(
			0 0,
			calc(100% - 10px) 0,
			100% 10px,
			100% 100%,
			10px 100%,
			0 calc(100% - 10px)
		);
		transform: translateY(-50%);
	}
	.hud.warn {
		border-left-color: var(--color-warn);
	}
	.hud.down {
		border-left-color: var(--color-red);
	}
	.hud-head {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		font: 700 0.86rem var(--font-display);
		letter-spacing: 0.12em;
		color: #fff;
	}
	.hud-head small {
		margin-left: auto;
		font-size: 0.66rem;
		color: var(--color-label);
	}
	.hud-text {
		font-size: 0.78rem;
		color: var(--color-bright);
	}
	.hud-state {
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		color: var(--color-green);
	}
	.hud.warn .hud-state {
		color: var(--color-warn);
	}
	.hud.down .hud-state {
		color: var(--color-red);
	}

	@media (max-width: 760px) {
		.labels {
			grid-template-columns: minmax(0, 1fr);
			height: auto;
		}
		.dock {
			overflow: visible;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.animated .scene-cell.jack .scene-card,
		.animated .scene-cell.jack::after {
			animation: none;
		}
	}
</style>
