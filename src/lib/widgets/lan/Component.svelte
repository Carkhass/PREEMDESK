<script>
	import { t } from '#lib/i18n/t.js';
	import { formatSwitchBitrate } from '#lib/providers/snmp.js';
	import { maskLan } from '#lib/export/mask.js';
	import { saveExport } from '#lib/export/svg-export.js';
	import { adminMode } from '#lib/ui/admin-mode.svelte.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import ExportMenu from '#lib/ui/ExportMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { placeMenu } from '#lib/ui/place-menu.js';
	import WakeButton from '#lib/ui/WakeButton.svelte';
	import { loadWake, wakeState } from '#lib/ui/wake.svelte.js';
	import { buildLanExportSvg } from './export.js';
	import {
		LAN_FILTERS_STORAGE_KEY,
		countHiddenLanDevices,
		defaultLanFilters,
		hasHiddenLanFilter,
		parseLanFilters
	} from './filters.js';
	import {
		DEVICE_KINDS,
		KIND_COLORS,
		KIND_NAMES,
		frameScene,
		layoutScene,
		speedColor,
		speedText
	} from './layout.js';

	/**
	 * La scène du réseau local : le câble en circuit à gauche, une constellation par borne Wi-Fi à droite, des
	 * filtres à bascules au-dessus, la fiche de ce qu'on a choisi à côté.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	let filters = $state(defaultLanFilters());
	// Les filtres restent d'une visite à l'autre, dans ce navigateur ; les classes dépliées, le temps de la page.
	// En mode kiosque (`?kiosk=1`), le bouton FILTRES est retiré : on ignore les masquages enregistrés pour ne jamais
	// laisser un écran dédié avec des appareils cachés impossibles à rétablir.
	const isKiosk =
		typeof location !== 'undefined' && new URLSearchParams(location.search).get('kiosk') === '1';
	$effect(() => {
		if (isKiosk) return;
		try {
			const saved = JSON.parse(localStorage.getItem(LAN_FILTERS_STORAGE_KEY) ?? 'null');
			if (saved && typeof saved === 'object') {
				const parsed = parseLanFilters(saved);
				filters.wifi = parsed.wifi;
				filters.wired = parsed.wired;
				filters.offline = parsed.offline;
				filters.off = parsed.off;
			}
		} catch {
			// Stockage indisponible ou illisible : les filtres par défaut.
		}
	});
	/** @param {Partial<typeof filters>} patch */
	function toggle(patch) {
		Object.assign(filters, patch);
		if (isKiosk) return;
		try {
			const { wifi, wired, offline, off } = filters;
			localStorage.setItem(LAN_FILTERS_STORAGE_KEY, JSON.stringify({ wifi, wired, offline, off }));
		} catch {
			// Le choix durera le temps de la page.
		}
	}
	function showAll() {
		toggle({ wifi: true, wired: true, off: {} });
	}

	const menuId = $props.id();
	let filtersOpen = $state(false);
	/** @type {HTMLElement | undefined} */
	let filterBtn = $state();
	/** @type {HTMLElement | undefined} */
	let filterMenu = $state();
	function placeFilters() {
		if (filterBtn && filterMenu) placeMenu(filterBtn, filterMenu, 6);
	}
	/** @param {ToggleEvent} event */
	function onFiltersToggle(event) {
		placeFilters();
		filtersOpen = event.newState === 'open';
		if (filtersOpen) return;
		// Un clic dans le vide laisse le focus nulle part : il revient au bouton, sauf s'il est parti ailleurs.
		queueMicrotask(() => {
			const at = document.activeElement;
			if (!at || at === document.body || filterMenu?.contains(at)) filterBtn?.focus();
		});
	}
	/** Échap ne ferme que le menu : la vue autour ne le reçoit pas. @param {KeyboardEvent} event */
	function onFiltersKeydown(event) {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		filterMenu?.hidePopover();
		filterBtn?.focus();
	}
	/** @type {string | null} */
	let picked = $state(null);
	let helpOpen = $state(false);
	let stageW = $state(0);
	let stageH = $state(0);
	/** @type {HTMLElement | undefined} */
	let stageEl = $state();
	/** @type {HTMLElement | undefined} */
	let ficheEl = $state();
	let ficheW = $state(0);
	let ready = $state(false);
	let zoom = $state(1);
	let pan = $state({ x: 0, y: 0 });
	let dragging = $state(false);
	/** @type {{ x: number, y: number, px: number, py: number, moved: boolean } | null} */
	let drag = null;
	let skipClick = false;

	const devices = $derived(/** @type {any[]} */ (data?.devices ?? []));
	const byId = $derived(new Map(devices.map((device) => [device.id, device])));
	/** Les plots partagés ouverts ou fermés à la main, le temps de la page. @type {Record<string, boolean>} */
	let unfolded = $state({});
	const stage = $derived({ width: stageW, height: stageH });
	const aspect = $derived(stageW && stageH ? stageW / stageH : 0);
	// La scène au repos, rien de choisi : elle seule décide des plots dépliés et des noms affichés, pour qu'ouvrir une
	// fiche ne réorganise rien. Les plots partagés dépliés seulement si la scène reste lisible ; sinon repliés par
	// défaut (un clic sur un plot le déplie).
	const rest = $derived.by(() => {
		if (!data || !aspect) return { open: false, scale: 1 };
		const [opened, folded] = [true, false].map(
			(open) =>
				frameScene(
					layoutScene(data, filters, { limit: 8, picked: null, unfolded, open, aspect }),
					stage
				).scale
		);
		const open = opened >= 0.72 && opened >= folded * 0.85;
		return { open, scale: open ? opened : folded };
	});
	// Le regroupement suit la place : plus la scène est réduite, plus vite une classe se replie en un point.
	// Une grande carte grossit la scène, affiche plus de noms et replie moins ; une carte large range les étoiles.
	const roomy = $derived(rest.scale * zoom >= 1.1);
	const limit = $derived(
		roomy ? 12 : rest.scale * zoom < 0.65 ? 3 : rest.scale * zoom < 0.9 ? 5 : 8
	);
	const scene = $derived(
		data
			? layoutScene(data, filters, {
					limit,
					picked,
					unfolded,
					roomy,
					open: rest.open,
					aspect,
					viewScale: rest.scale * zoom
				})
			: null
	);
	/** Ce que la fiche prend à droite de la scène, avec un peu d’air ; rien quand elle est à plat (carte étroite). */
	const reserve = $derived(
		stageEl && stageW && ficheEl && ficheW && getComputedStyle(ficheEl).position === 'absolute'
			? stageEl.offsetLeft + stageEl.clientLeft + stageW - ficheEl.offsetLeft + 8
			: 0
	);
	const frame = $derived(scene && aspect ? frameScene(scene, stage, reserve) : { scale: 1, x: 0 });
	// Les hors ligne, en liste à gauche de la scène quand on les affiche.
	const offline = $derived(
		filters.offline
			? devices
					.filter(
						(d) =>
							!d.online &&
							(d.link === 'wifi' ? filters.wifi : filters.wired) &&
							!filters.off[d.kind]
					)
					.sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
			: []
	);
	$effect(() => {
		if (scene && aspect && !ready) requestAnimationFrame(() => (ready = true));
	});

	/** @param {number} next */
	function setZoom(next) {
		const clamped = Math.round(Math.min(2.5, Math.max(1, next)) * 100) / 100;
		zoom = clamped;
		if (clamped <= 1) pan = { x: 0, y: 0 };
	}
	function resetView() {
		zoom = 1;
		pan = { x: 0, y: 0 };
	}
	/** @param {PointerEvent} e */
	function startDrag(e) {
		// Au doigt, un glissé ne donne pas de clic : sa marque avalerait l'appui suivant.
		if (e.isPrimary) skipClick = false;
		if (zoom <= 1 || e.button !== 0 || /** @type {Element} */ (e.target).closest('button, aside'))
			return;
		drag = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
		dragging = true;
		/** @type {HTMLElement} */ (e.currentTarget).setPointerCapture(e.pointerId);
	}
	/** @param {PointerEvent} e */
	function moveDrag(e) {
		if (!drag) return;
		const dx = e.clientX - drag.x;
		const dy = e.clientY - drag.y;
		if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
		const maxX = (stageW * (zoom - 1)) / 2 + 80;
		const maxY = (stageH * (zoom - 1)) / 2 + 80;
		pan = {
			x: Math.max(-maxX, Math.min(maxX, drag.px + dx)),
			y: Math.max(-maxY, Math.min(maxY, drag.py + dy))
		};
	}
	/** @param {PointerEvent} e */
	function endDrag(e) {
		if (!drag) return;
		if (drag.moved) skipClick = true;
		drag = null;
		dragging = false;
		try {
			/** @type {HTMLElement} */ (e.currentTarget).releasePointerCapture(e.pointerId);
		} catch {
			// Déjà relâché.
		}
	}
	/** @param {WheelEvent} e */
	function onWheel(e) {
		if (!e.ctrlKey && !e.metaKey) return;
		e.preventDefault();
		setZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25));
	}

	// Les comptes des filtres : les appareils en ligne, et les hors ligne aussi quand ils sont affichés.
	const count = (/** @type {(d: any) => boolean} */ test) =>
		devices.filter((d) => test(d) && (filters.offline || d.online)).length;
	const kinds = $derived(
		DEVICE_KINDS.filter((kind) => devices.some((device) => device.kind === kind))
	);
	const hiddenCount = $derived(countHiddenLanDevices(devices, filters));
	const anyHidden = $derived(hasHiddenLanFilter(filters));

	/** @param {any} d */
	const nameOf = (d) => d.name || KIND_NAMES[d.kind]?.() || '';
	/** @param {number | null | undefined} down @param {number | null | undefined} up */
	const rateText = (down, up) =>
		down === null || down === undefined
			? ''
			: `↓ ${formatSwitchBitrate(down)} · ↑ ${formatSwitchBitrate(up)}`;
	/** @param {number | null} rate */
	const shortRate = (rate) => (rate === null ? '' : formatSwitchBitrate(rate));

	/**
	 * @param {'svg' | 'png'} format
	 * @param {boolean} anonymized
	 */
	async function handleExport(format, anonymized) {
		if (!data) throw new Error(t('Scène absente'));
		const shown = anonymized ? maskLan(data) : data;
		// La scène entière, tous plots dépliés : ni le zoom, ni la fiche ouverte, ni la taille de la carte n'y comptent.
		const drawn = layoutScene(shown, filters, {
			limit: 12,
			picked: null,
			open: true,
			roomy: true,
			aspect: 16 / 9,
			viewScale: 1,
			allNodeLabels: true
		});
		const out = buildLanExportSvg(drawn, shown, {
			kindColors: KIND_COLORS,
			kindName: (kind) => KIND_NAMES[kind]?.() ?? '',
			anonymized
		});
		await saveExport('preemdesk-lan', format, out);
	}
	/** @param {string} id */
	const pick = (id) => {
		helpOpen = false;
		picked = picked === id ? null : id;
	};

	/** Ce que montre la fiche : un appareil, un groupe, une borne, un port partagé, un port libre/uplink, un switch ou la box. */
	const fiche = $derived.by(
		/** @returns {any} */ () => {
			if (!picked || !scene) return null;
			const device = byId.get(picked);
			if (device) return { type: 'device', device };
			if (picked.startsWith('group:')) {
				const group = scene.groups[picked.slice(6)];
				return group ? { type: 'group', key: picked.slice(6), ...group } : null;
			}
			if (picked.startsWith('star:')) {
				const star = scene.stars.find((s) => s.id === picked?.slice(5));
				return star
					? { type: 'star', star, list: devices.filter((d) => d.star === star.id) }
					: null;
			}
			if (picked === 'box') return { type: 'box' };
			const pad = scene.pads.find((p) => p.id === picked && p.kind === 'hub');
			if (pad) return { type: 'hub', pad };
			const sw = data.switches?.find((/** @type {any} */ s) => picked === `switch:${s.id}`);
			if (sw) return { type: 'switch', sw };
			if (picked.startsWith('switch:')) {
				const [, swId, ...rest] = picked.split(':');
				const portName = rest.join(':');
				const owner = data.switches?.find((/** @type {any} */ s) => s.id === swId);
				const port = owner?.ports?.find((/** @type {any} */ p) => p.name === portName);
				if (owner && port) return { type: 'port', sw: owner, port };
			}
			return null;
		}
	);
	// Qui peut être réveillé : relu uniquement à l'ouverture d'une fiche appareil, si les actions ne sont pas coupées.
	$effect(() => {
		if (adminMode.unlocked && fiche?.type === 'device' && wakeState.enabled !== false) loadWake();
	});
	/** Le port où branche un appareil, en mots. @param {any} place */
	const placeText = (place) =>
		place?.type === 'box'
			? t('box, {port}', { port: place.port })
			: place?.type === 'switch'
				? t('{name}, port {port}', {
						name:
							data.switches?.find((/** @type {any} */ s) => s.id === place.switch)?.name ??
							'switch',
						port: place.port
					})
				: place?.type === 'behind'
					? t('derrière un port partagé')
					: place?.type === 'unknown'
						? t('port inconnu')
						: t('débranché');
	/** @param {any} star */
	const starName = (star) =>
		star.kind === 'box' ? t('Borne de la box') : t('Répéteur {n}', { n: star.id.slice(1) });
</script>

<Panel tag={t('RÉSEAU//LAN')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		{#if data}
			<span class="font-mono text-[.7rem] text-label">
				{t('{online} EN LIGNE · {known} CONNUS', { online: data.online, known: data.known })}
			</span>
		{/if}
	{/snippet}

	{#if scene}
		<div class="lan">
			<div class="filters" role="group" aria-label={t('Filtrer les appareils')}>
				<div class="cw-chain">
					{#if !isKiosk}
						<button
							bind:this={filterBtn}
							type="button"
							class="cw-chain-item toggle lan-filter"
							class:on={anyHidden}
							popovertarget="{menuId}-filters"
							aria-haspopup="dialog"
							aria-expanded={filtersOpen}
							title={hiddenCount
								? t(
										{ one: '{n} appareil masqué', other: '{n} appareils masqués' },
										{ n: hiddenCount }
									)
								: undefined}
						>
							<!-- Le plus long libellé possible tient la place : le compte apparaît sans rien pousser. -->
							<span class="lan-room" aria-hidden="true"
								>{t('FILTRES')}<i class="sep">·</i><b>{devices.length}</b></span
							>
							<span
								>{t('FILTRES')}{#if hiddenCount}<i class="sep" aria-hidden="true">·</i><b
										>{hiddenCount}</b
									>{/if}</span
							>
						</button>
					{/if}
					<button
						type="button"
						class="cw-chain-item toggle"
						aria-pressed={filters.offline}
						onclick={() => toggle({ offline: !filters.offline })}
						>{t('HORS LIGNE')}<i class="sep" aria-hidden="true">·</i><b
							>{devices.filter((d) => !d.online).length}</b
						></button
					>
				</div>
				<div class="lan-export">
					<ExportMenu onexport={handleExport} />
					<CardGear title={t('Réseau local')} align="end" />
				</div>
			</div>
			<div
				bind:this={filterMenu}
				id="{menuId}-filters"
				popover
				role="dialog"
				tabindex="-1"
				class="cw-panel cw-menu cw-settings filter-pop"
				aria-label={t('Filtrer les appareils')}
				onbeforetoggle={placeFilters}
				ontoggle={onFiltersToggle}
				onkeydown={onFiltersKeydown}
			>
				<div class="panel-head flex items-center justify-between gap-3">
					<h2 class="cw-tag">{t('FILTRES')}</h2>
					<button
						type="button"
						class="close cw-card-action"
						popovertarget="{menuId}-filters"
						popovertargetaction="hide">{t('FERMER')} <span aria-hidden="true">✕</span></button
					>
				</div>
				<div class="filter-body">
					<fieldset class="field wide lan-show">
						<legend class="sr-only">{t('AFFICHER')}</legend>
						<div class="lan-show-head">
							<span class="lan-show-title font-mono" aria-hidden="true">{t('AFFICHER')}</span>
							<button
								type="button"
								class="cw-card-action lan-reset font-mono"
								disabled={!anyHidden}
								onclick={showAll}>{t('TOUT AFFICHER')}</button
							>
						</div>
						<div class="lan-sub font-mono">{t('Connexion')}</div>
						<label class="toggle wide lan-opt">
							<input
								type="checkbox"
								checked={filters.wired}
								onchange={() => toggle({ wired: !filters.wired })}
							/>
							<i class="kdot lan-wired" aria-hidden="true"></i>
							<span class="lan-lbl">{t('Câble')}</span>
							<span class="lan-cnt font-mono">{count((d) => d.link !== 'wifi')}</span>
						</label>
						<label class="toggle wide lan-opt">
							<input
								type="checkbox"
								checked={filters.wifi}
								onchange={() => toggle({ wifi: !filters.wifi })}
							/>
							<i class="kdot lan-wifi" aria-hidden="true"></i>
							<span class="lan-lbl">{t('Wi-Fi')}</span>
							<span class="lan-cnt font-mono">{count((d) => d.link === 'wifi')}</span>
						</label>
						{#if kinds.length}
							<div class="lan-sub font-mono">{t('Types d’appareils')}</div>
							{#each kinds as kind (kind)}
								<label class="toggle wide lan-opt">
									<input
										type="checkbox"
										checked={!filters.off[kind]}
										onchange={() => toggle({ off: { ...filters.off, [kind]: !filters.off[kind] } })}
									/>
									<i class="kdot" style:background={KIND_COLORS[kind]} aria-hidden="true"></i>
									<span class="lan-lbl">{KIND_NAMES[kind]()}</span>
									<span class="lan-cnt font-mono">{count((d) => d.kind === kind)}</span>
								</label>
							{/each}
						{/if}
					</fieldset>
					<p class="m-0 font-mono text-micro leading-snug text-label">
						{t('Filtres enregistrés dans ce navigateur, jamais dans le YAML.')}
					</p>
				</div>
			</div>

			<!-- Échap ferme la fiche, où que soit le focus dans la carte ; la vue autour ne le reçoit pas. -->
			<!-- `tabindex` : un clic garde le focus ici, même dans du texte ou sur un bouton de Safari, qui n'en prend pas. -->
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="body"
				tabindex="-1"
				onkeydown={(e) => {
					if (e.key !== 'Escape' || !(picked || helpOpen)) return;
					e.preventDefault();
					picked = null;
					helpOpen = false;
				}}
			>
				{#if filters.offline}
					<aside class="offlist font-mono" aria-label={t('Appareils hors ligne')}>
						<span class="strip"
							>{t('HORS LIGNE')}<i class="sep" aria-hidden="true">·</i>{offline.length}</span
						>
						<ul>
							{#each offline as d (d.id)}
								<li>
									<button
										type="button"
										class:sel={picked === d.id}
										aria-pressed={picked === d.id}
										onclick={() => pick(d.id)}
									>
										<i class="kdot" style:background={KIND_COLORS[d.kind]}></i>
										<b>{nameOf(d).toUpperCase()}</b>
										<small
											>{d.link === 'wifi'
												? t('WI-FI')
												: d.link === 'wired'
													? t('CÂBLE')
													: '—'}</small
										>
									</button>
								</li>
							{/each}
						</ul>
					</aside>
				{/if}
				<div class="board">
					<!-- Le clic dans le vide est un raccourci ; au clavier, Échap fait de même. -->
					<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
					<div
						class="stage"
						class:zoomed={zoom > 1}
						class:dragging
						role="group"
						aria-label={t(
							'Réseau local : à gauche le câble, de la box aux switchs et à chaque appareil ; à droite une constellation par borne Wi-Fi'
						)}
						bind:this={stageEl}
						bind:clientWidth={stageW}
						bind:clientHeight={stageH}
						onpointerdown={startDrag}
						onpointermove={moveDrag}
						onpointerup={endDrag}
						onpointercancel={endDrag}
						onwheel={onWheel}
						onclick={(e) => {
							if (skipClick) {
								skipClick = false;
								return;
							}
							// Un clic dans le vide rend la main : plus rien de choisi.
							if (!(/** @type {Element} */ (e.target).closest('button, aside'))) {
								picked = null;
								helpOpen = false;
							}
						}}
					>
						<div class="stage-tools font-mono" style:translate="{-reserve}px">
							{#if zoom > 1}
								<button
									type="button"
									class="st-btn"
									title={t('Vue entière')}
									aria-label={t('Vue entière')}
									onclick={resetView}>1:1</button
								>
							{/if}
							<button
								type="button"
								class="st-btn"
								title={t('Zoom arrière')}
								aria-label={t('Zoom arrière')}
								disabled={zoom <= 1}
								onclick={() => setZoom(zoom - 0.35)}>−</button
							>
							<button
								type="button"
								class="st-btn"
								title={t('Zoom avant')}
								aria-label={t('Zoom avant')}
								disabled={zoom >= 2.5}
								onclick={() => setZoom(zoom + 0.35)}>+</button
							>
							<button
								type="button"
								class="st-btn"
								class:active={helpOpen && !fiche}
								title={t('Légende du scan')}
								aria-label={t('Légende du scan')}
								aria-pressed={helpOpen && !fiche}
								onclick={() => {
									picked = null;
									helpOpen = !helpOpen;
								}}>?</button
							>
						</div>
						<div
							class="scene"
							class:ready
							class:dragging
							style:width="{scene.width}px"
							style:height="{scene.height}px"
							style:transform="translate(calc(-50% + {frame.x + pan.x}px), calc(-50% + {pan.y}px))
							scale({frame.scale * zoom})"
						>
							<!-- Sans viewBox : un pixel de la scène reste un pixel du SVG quand la scène change de taille. -->
							<svg aria-hidden="true">
								<defs>
									<radialGradient id="lan-halo">
										<stop offset="0" stop-color="var(--sec)" stop-opacity="0.24"></stop>
										<stop offset="1" stop-color="var(--sec)" stop-opacity="0"></stop>
									</radialGradient>
								</defs>
								{#each scene.stars as star (star.id)}
									<circle
										class="halo"
										style:cx="{star.x}px"
										style:cy="{star.y}px"
										style:r="{90 * star.sz}px"
										fill="url(#lan-halo)"
									></circle>
								{/each}
								{#each scene.rings as ring, i (i)}
									<path d={ring.d} style:d="path('{ring.d}')" class="ring"></path>
								{/each}
								{#each scene.ringLabels as label, i (i)}
									<text
										class="ring-label slide"
										style:transform="translate({label.x}px, {label.y}px)">{label.text}</text
									>
								{/each}
								{#each scene.arcs as arc, i (i)}
									<path d={arc.d} style:d="path('{arc.d}')" class="arc" stroke={arc.color}></path>
								{/each}
								{#each scene.arcLabels as label (label.id)}
									<text
										class="arc-label slide"
										data-kind={label.kind}
										data-star={label.star}
										text-anchor={label.anchor}
										dominant-baseline="central"
										fill={label.color}
										style:font-size="{label.size}px"
										style:transform="translate({label.x}px, {label.y}px)">{label.text}</text
									>
								{/each}
								{#each scene.traces as tr (tr.id)}
									{@const grow = tr.k !== undefined}
									<path
										d={tr.d}
										style:d="path('{tr.d}')"
										class="trace-glow"
										class:grow
										style:--k={tr.k}
										pathLength={grow ? 1 : undefined}
										stroke={tr.color}
									></path>
									<path
										d={tr.d}
										style:d="path('{tr.d}')"
										class="trace"
										class:faint={tr.faint}
										class:grow
										style:--k={tr.k}
										pathLength={grow ? 1 : undefined}
										stroke={tr.color}
										stroke-dasharray={tr.dash ?? 'none'}
									></path>
									{#if tr.ex !== null}
										<circle
											r="3"
											class="end"
											style:transform="translate({tr.ex}px, {tr.ey}px)"
											stroke={tr.color}
										></circle>
									{/if}
								{/each}
								{#each scene.links as link (link.id)}
									<path
										d="M{link.x1},{link.y1} L{link.x2},{link.y2}"
										style:d="path('M{link.x1},{link.y1} L{link.x2},{link.y2}')"
										class="link"
										class:picked={picked === link.id}
										stroke-width={link.w}
									></path>
								{/each}
								{#each scene.flows as flow (flow.id)}
									<path
										d={flow.d}
										style:d="path('{flow.d}')"
										class="flow"
										class:fast={flow.fast}
										class:wave={flow.wave}
										stroke={flow.color}
									></path>
								{/each}
								{#each scene.links.filter((l) => l.flow >= 20000) as link (link.id)}
									<path
										d="M{link.x1},{link.y1} L{link.x2},{link.y2}"
										style:d="path('M{link.x1},{link.y1} L{link.x2},{link.y2}')"
										class="flow"
										class:fast={link.flow >= 500000}
										stroke="var(--sec)"
									></path>
								{/each}
								{#each scene.labels as label (label.star)}
									<g class="slide" style:transform="translate({label.x}px, {label.y}px)">
										<text class="relay">{t('RÉPÉTEUR')}</text>
										{#if label.wired}
											<text y="13" class="relay wave">{t('câble')}</text>
										{:else if label.signal !== null}
											<text y="13" class="relay wave">{label.signal} dBm</text>
										{/if}
									</g>
								{/each}
								{#if scene.chip.internet}
									{@const g = scene.globe}
									<g
										class="globe slide"
										class:cut={scene.chip.internet.state !== 'up'}
										style:transform="translate({g.x}px, {g.y}px)"
									>
										<circle r={g.r} class="sphere"></circle>
										<ellipse rx={g.r * 0.35} ry={g.r} class="mesh"></ellipse>
										<ellipse rx={g.r * 0.72} ry={g.r} class="mesh"></ellipse>
										<path
											d="M{-g.r} 0 H{g.r} M{-g.r * 0.87} {-g.r / 2} H{g.r * 0.87} M{-g.r *
												0.87} {g.r / 2} H{g.r * 0.87}"
											class="mesh"
										></path>
										<g class="orbit">
											<ellipse
												rx={g.r * 1.6}
												ry={g.r * 0.42}
												transform="rotate(-18)"
												class="ring-orbit"
											></ellipse>
											<circle cx={g.r * 1.52} cy={-g.r * 0.5} r="2.2" class="sat"></circle>
										</g>
									</g>
								{/if}
								<g
									class="router slide"
									class:sel={picked === 'box'}
									style:transform="translate({scene.chip.x}px, {scene.chip.y}px) scale({scene.chip
										.s})"
								>
									<line x1={30} y1={20} x2={26} y2={-22} class="antenna"></line>
									<line x1={96} y1={24} x2={100} y2={-18} class="antenna"></line>
									<circle cx={26} cy={-22} r="2.5" class="tip"></circle>
									<circle cx={100} cy={-18} r="2.5" class="tip"></circle>
									<polygon points="{0},{30} {64},{62} {64},{110} {0},{78}" class="face-front"
									></polygon>
									<polygon points="{64},{62} {120},{34} {120},{82} {64},{110}" class="face-side"
									></polygon>
									<polygon points="{0},{30} {56},{2} {120},{34} {64},{62}" class="face-top"
									></polygon>
									<polyline points="{0},{30} {64},{62} {120},{34}" class="edge"></polyline>
									{#each [0, 1, 2, 3] as k (k)}
										<line x1={74} y1={72 + k * 7} x2={108} y2={55 + k * 7} class="vent"></line>
									{/each}
									<circle cx={112} cy={70} r="2" class="status"></circle>
									{#each scene.leds as led, i (i)}
										<line
											x1={3}
											y1={led.y + 1.5}
											x2={9}
											y2={led.y + 4.5}
											class="led"
											stroke={led.color}
										></line>
									{/each}
									<g transform="matrix(1 0.5 0 1 {14} {50})">
										<text class="router-name">{(data.source ?? 'box').toUpperCase()}</text>
										<text y="10" class="router-sub">{t('{n} EN LIGNE', { n: data.online })}</text>
									</g>
								</g>
							</svg>

							{#if scene.chip.internet}
								<div
									class="internet"
									style:left="{scene.globe.x + scene.globe.r * 1.8}px"
									style:top="{scene.globe.y - 15}px"
								>
									<b>{t('INTERNET')}</b>
									<span>
										{scene.chip.internet.state === 'up'
											? rateText(scene.chip.internet.down, scene.chip.internet.up)
											: t('ligne coupée')}
									</span>
								</div>
							{/if}
							<button
								type="button"
								class="chip"
								class:sel={picked === 'box'}
								style:left="{scene.chip.x - 4}px"
								style:top="{scene.chip.y - 26 * scene.chip.s}px"
								style:width="{128 * scene.chip.s}px"
								style:height="{140 * scene.chip.s}px"
								aria-pressed={picked === 'box'}
								aria-label={t('La box : {n} appareils en ligne', { n: data.online })}
								onclick={() => pick('box')}
							></button>

							{#each scene.switches as sw (sw.id)}
								<div
									class="facade"
									style:top="{sw.top}px"
									style:width="{sw.width}px"
									aria-hidden="true"
								></div>
								<button
									type="button"
									class="swname"
									class:sel={sw.picked}
									style:top="{sw.top + 4}px"
									aria-pressed={sw.picked}
									onclick={() => pick(`switch:${sw.id}`)}
									>{sw.name.toUpperCase()}
									<small>SNMP · {t('{n} PORTS', { n: sw.ports.length })}</small></button
								>
								{#each sw.ports as port (port.name)}
									<button
										type="button"
										class="port"
										class:sel={port.picked}
										class:live={port.live}
										style:left="{port.x}px"
										style:top="{sw.top + 24}px"
										style:color={port.color}
										aria-pressed={port.picked}
										aria-label={t('Port {n} : {state}', {
											n: port.name,
											state: port.uplink
												? t('vers la box')
												: port.live
													? speedText(port.speed)
													: t('libre')
										})}
										onclick={() => pick(port.id)}
									>
										<span class="num">{port.uplink ? '↑' : port.name}</span>
										{#if port.sfp}
											<svg viewBox="0 0 38 26" aria-hidden="true"
												><path d="M2 1.5 H33 L36.5 5 V24.5 H5 L1.5 21 V1.5 Z" class="jack"
												></path><rect x="4.5" y="8" width="29" height="13.2" rx="1" class="hole"
												></rect><rect x="7.5" y="10.8" width="9.5" height="7.6" rx="0.8" class="lit"
												></rect><rect x="21" y="10.8" width="9.5" height="7.6" rx="0.8" class="lit"
												></rect></svg
											>
										{:else}
											<svg viewBox="0 0 36 26" aria-hidden="true"
												><rect x="1" y="1" width="34" height="24" rx="1.5" class="jack"></rect><rect
													x="3.2"
													y="3"
													width="4.4"
													height="2.6"
													rx="0.6"
													class="led"
												></rect>{#if port.poe}<rect
														x="28.4"
														y="3"
														width="4.4"
														height="2.6"
														rx="0.6"
														class="poe"
													></rect>{/if}<path
													d="M13.5 3.6 H22.5 V6.2 H25.4 V8.4 H30.5 V22.2 H5.5 V8.4 H10.6 V6.2 H13.5 Z"
													class="hole"
												></path></svg
											>
										{/if}
										<span class="load"><i style:width="{port.load}%"></i></span>
									</button>
								{/each}
							{/each}

							{#each scene.strips as strip (strip.label)}
								<span class="strip" style:left="{strip.x}px" style:top="{strip.y}px">
									{t('PORT INCONNU')}
								</span>
							{/each}

							{#each scene.pads as pad (pad.id)}
								{@const padTitle =
									pad.kind === 'hub'
										? t('Port partagé : {n} appareils', { n: pad.count })
										: nameOf(byId.get(pad.id) ?? pad)}
								<button
									type="button"
									class="pad"
									class:sel={pad.picked}
									class:hub={pad.kind === 'hub'}
									class:off={pad.kind === 'device' && !pad.online}
									style:left="{pad.x - 11}px"
									style:top="{pad.y - 11}px"
									title={padTitle}
									aria-pressed={pad.picked}
									aria-label={pad.kind === 'hub'
										? padTitle
										: `${padTitle}, ${pad.online ? t('en ligne') : t('hors ligne')}`}
									class:open={pad.open}
									class:child={pad.k !== null && pad.k !== undefined}
									style:--k={pad.k}
									aria-expanded={pad.kind === 'hub' ? Boolean(pad.open) : undefined}
									onclick={() => {
										if (pad.kind === 'hub') {
											unfolded = { ...unfolded, [pad.id]: !pad.open };
											helpOpen = false;
											picked = pad.id;
										} else {
											pick(pad.id);
										}
									}}
								>
									<span class="dot">{pad.kind === 'hub' ? pad.count : ''}</span>
									<span class="lbl {pad.side}" style:--wrap="{pad.wrap}px">
										<b
											>{pad.kind === 'hub'
												? t('NON GÉRÉ')
												: nameOf(byId.get(pad.id) ?? pad).toUpperCase()}</b
										>
										{#if pad.rate !== null}<small class:lively={pad.lively}
												>{shortRate(pad.rate)}</small
											>{/if}
									</span>
								</button>
							{/each}

							{#each scene.nodes as node (node.id)}
								<button
									type="button"
									class="node"
									class:group={node.group}
									class:off={!node.online}
									class:sel={node.picked}
									class:loud={node.loud}
									style:left="{node.x - (node.group ? 16 : 11)}px"
									style:top="{node.y - (node.group ? 16 : 11)}px"
									style:--kind={KIND_COLORS[node.kind]}
									aria-pressed={node.picked}
									aria-label={node.group
										? t('{kind} : {n} appareils regroupés', {
												kind: KIND_NAMES[node.kind](),
												n: node.count
											})
										: `${nameOf(byId.get(node.id))}, Wi-Fi, ${node.online ? t('en ligne') : t('hors ligne')}`}
									onclick={() => pick(node.id)}
								>
									<span class="dot">{node.group ? node.count : ''}</span>
									<span class="tag {node.side}">
										{node.group
											? KIND_NAMES[node.kind]().toUpperCase()
											: nameOf(byId.get(node.id)).toUpperCase()}
										{#if node.rate}<small>{shortRate(node.rate)}</small>{/if}
									</span>
								</button>
							{/each}

							{#each scene.stars as star (star.id)}
								<button
									type="button"
									class="star"
									class:sel={picked === `star:${star.id}`}
									style:left="{star.x - 26}px"
									style:top="{star.y - 26}px"
									aria-pressed={picked === `star:${star.id}`}
									aria-label={starName(star)}
									onclick={() => pick(`star:${star.id}`)}
								>
									<span class="pulse"></span>
									<span class="core"
										>{devices.filter(
											(d) =>
												d.star === star.id && (d.online || filters.offline) && !filters.off[d.kind]
										).length}</span
									>
								</button>
							{/each}
						</div>
					</div>

					<div class="legend font-mono" aria-hidden="true">
						<span
							>{t('FIL')}
							{#each [10000, 2500, 1000, 100] as speed (speed)}
								<i style:border-color={speedColor(speed)}></i>{speedText(speed)}
							{/each}</span
						>
						<span>{t('ONDE')} <i class="dashed"></i>{t('Wi-Fi : loin = signal faible (dBm)')}</span>
					</div>
				</div>

				{#if fiche || helpOpen}
					<aside
						class="data font-mono"
						aria-label={t('Fiche')}
						bind:this={ficheEl}
						bind:offsetWidth={ficheW}
					>
						<span class="data-tab">DATA</span>
						<div class="fiche-tools">
							<button
								type="button"
								class="tool"
								title={t('Fermer la fiche')}
								aria-label={t('Fermer la fiche')}
								onclick={() => {
									picked = null;
									helpOpen = false;
								}}
								><svg viewBox="0 0 24 24" aria-hidden="true"
									><path d="M6 6l12 12M18 6L6 18"></path></svg
								></button
							>
						</div>
						{#if fiche?.type === 'device'}
							{@const d = fiche.device}
							<div>
								<small>{t('RÉSULTAT DU SCAN')}</small>
								<div class="who">{nameOf(d).toUpperCase()}</div>
							</div>
							<div>
								<small>{t('ÉTAT')}</small>
								<div class="val" class:ok={d.online} class:bad={!d.online}>
									{d.online ? t('EN LIGNE') : t('HORS LIGNE')}
								</div>
							</div>
							<div>
								<small>{t('CLASSE')}</small>
								<div class="val">{KIND_NAMES[d.kind]()}</div>
							</div>
							<div>
								<small>{t('LIEN')}</small>
								<div class="val">
									{d.link === 'wifi'
										? `Wi-Fi · ${d.star ? starName({ id: d.star, kind: d.star === 'box' ? 'box' : 'repeater' }) : '—'}`
										: d.link === 'wired'
											? `${t('câble')} · ${placeText(d.place)}`
											: placeText(d.place)}
								</div>
							</div>
							{#if adminMode.unlocked}{#key d.id}<WakeButton id={d.id} />{/key}{/if}
							{#if d.online}
								<hr />
								{#if d.signal !== null}
									<div class="meter">
										<span>{t('SIGNAL')}</span>
										<div class="bar">
											<i
												style:width="{Math.max(
													4,
													Math.min(100, Math.round(((d.signal + 90) / 45) * 100))
												)}%"
											></i>
										</div>
										<b>{d.signal} dBm</b>
									</div>
								{/if}
								<div>
									<small>{t('DÉBIT')}</small>
									<div class="val" class:dim={d.down === null}>
										{d.down !== null
											? rateText(d.down, d.up)
											: d.place?.type === 'behind'
												? t('partagé avec les autres appareils du port')
												: t('indisponible')}
									</div>
								</div>
							{/if}
						{:else if fiche?.type === 'group'}
							<div>
								<small>{t('RÉSULTAT DU SCAN')}</small>
								<div class="who" style:color={KIND_COLORS[fiche.kind]}>
									{KIND_NAMES[fiche.kind]().toUpperCase()}
								</div>
							</div>
							<div>
								<small>{t('APPAREILS')}</small>
								<ul class="list val">
									{#each fiche.ids as id (id)}<li>{nameOf(byId.get(id))}</li>{/each}
								</ul>
							</div>
							<button
								type="button"
								class="cw-card-action"
								onclick={() => {
									filters.open = { ...filters.open, [fiche.key]: true };
									picked = null;
								}}>{t('DÉPLIER')}</button
							>
						{:else if fiche?.type === 'hub'}
							<div>
								<small>{t('RÉSULTAT DU SCAN')}</small>
								<div class="who">{t('SWITCH NON GÉRÉ')}</div>
							</div>
							<div>
								<small>{t('ADRESSES VUES')}</small>
								<div class="val">{fiche.pad.count}</div>
							</div>
							{#if fiche.pad.behind.length}
								<div>
									<small>{t('APPAREILS')}</small>
									<ul class="list val">
										{#each fiche.pad.behind as id (id)}<li>{nameOf(byId.get(id))}</li>{/each}
									</ul>
								</div>
							{/if}
							{#if fiche.pad.rate !== null}
								<div>
									<small>{t('DÉBIT DU PORT')}</small>
									<div class="val">{shortRate(fiche.pad.rate)}</div>
								</div>
							{/if}
						{:else if fiche?.type === 'port'}
							<div>
								<small>{t('RÉSULTAT DU SCAN')}</small>
								<div class="who">
									{fiche.sw.name.toUpperCase()} · {t('PORT')}
									{fiche.port.name}
								</div>
							</div>
							<div>
								<small>{t('ÉTAT')}</small>
								<div class="val" class:ok={fiche.port.speed > 0}>
									{fiche.port.uplink
										? t('vers la box')
										: fiche.port.speed > 0
											? speedText(fiche.port.speed)
											: t('libre')}
								</div>
							</div>
							{#if fiche.port.poe}
								<div>
									<small>PoE</small>
									<div class="val ok">{t('Actif')}</div>
								</div>
							{/if}
							{#if fiche.port.down !== null && fiche.port.down !== undefined}
								<div>
									<small>{t('DÉBIT DU PORT')}</small>
									<div class="val">{rateText(fiche.port.down, fiche.port.up)}</div>
								</div>
							{/if}
						{:else if fiche?.type === 'star'}
							{@const openedKeys = Object.keys(filters.open).filter(
								(k) => filters.open[k] && k.startsWith(`${fiche.star.id}:`)
							)}
							<div>
								<small>{t('RÉSULTAT DU SCAN')}</small>
								<div class="who">{starName(fiche.star).toUpperCase()}</div>
							</div>
							<div>
								<small>{t('EN LIGNE, PAR CLASSE')}</small>
								<div class="segs" aria-hidden="true">
									{#each DEVICE_KINDS as kind (kind)}
										{@const n = fiche.list.filter(
											(/** @type {any} */ d) => d.online && d.kind === kind
										).length}
										{#if n}<span style:flex="{n} 1 0" style:background={KIND_COLORS[kind]}
											></span>{/if}
									{/each}
								</div>
							</div>
							<dl class="kv">
								{#each DEVICE_KINDS as kind (kind)}
									{@const n = fiche.list.filter(
										(/** @type {any} */ d) => d.online && d.kind === kind
									).length}
									{#if n}<dt>{KIND_NAMES[kind]().toUpperCase()}</dt>
										<dd>{n}</dd>{/if}
								{/each}
							</dl>
							{#if fiche.star.link}
								<hr />
								<div>
									<small>{t('LIAISON')}</small>
									<div class="val">
										{fiche.star.link.wired
											? t('câble')
											: `Wi-Fi · ${fiche.star.link.signal ?? '—'} dBm`}
									</div>
								</div>
							{/if}
							{#if openedKeys.length}
								<button
									type="button"
									class="cw-card-action"
									onclick={() => {
										const next = { ...filters.open };
										for (const k of openedKeys) delete next[k];
										filters.open = next;
									}}>{t('REPLIER')}</button
								>
							{/if}
						{:else if fiche?.type === 'switch'}
							<div>
								<small>{t('RÉSULTAT DU SCAN')}</small>
								<div class="who">{fiche.sw.name.toUpperCase()}</div>
							</div>
							{#if fiche.sw.model}<div>
									<small>{t('MODÈLE')}</small>
									<div class="val">{fiche.sw.model}</div>
								</div>{/if}
							<div>
								<small>{t('BRANCHÉ SUR')}</small>
								<div class="val">{fiche.sw.boxPort ?? t('port inconnu')}</div>
							</div>
							<div>
								<small>{t('PORTS ACTIFS')}</small>
								<div class="val">
									{fiche.sw.ports.filter((/** @type {any} */ p) => p.speed > 0).length} / {fiche.sw
										.ports.length}
								</div>
							</div>
						{:else if fiche?.type === 'box'}
							<div>
								<small>{t('RÉSULTAT DU SCAN')}</small>
								<div class="who">{(data.source ?? 'box').toUpperCase()}</div>
							</div>
							<dl class="kv">
								{#each data.box?.ports ?? [] as port (port.label)}
									<dt>{port.label}</dt>
									<dd>{port.speed ? speedText(port.speed) : t('libre')}</dd>
								{/each}
							</dl>
							{#if data.internet}
								<div>
									<small>{t('INTERNET')}</small>
									<div class="val">{rateText(data.internet.down, data.internet.up)}</div>
								</div>
							{/if}
						{:else}
							<div>
								<small>{t('RÉSULTAT DU SCAN')}</small>
								<div class="who">{t('RÉSEAU LOCAL')}</div>
							</div>
							<div>
								<small>{t('CÂBLE')}</small>
								<div class="val">
									{t(
										'La box est la puce. Chaque port tire un fil vers l’appareil branché ; sa couleur dit la vitesse.'
									)}
								</div>
							</div>
							<div>
								<small>{t('WI-FI')}</small>
								<div class="val">
									{t(
										'Une étoile par borne. La couleur d’un point dit sa classe ; plus il est loin du centre, plus son signal est faible.'
									)}
								</div>
							</div>
							<div>
								<small>{t('TRAFIC')}</small>
								<div class="val">{t('Les points qui courent sur un fil ou un lien.')}</div>
							</div>
						{/if}
					</aside>
				{/if}
			</div>
		</div>
	{/if}
</Panel>

<style>
	.lan {
		container: lan / inline-size;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		height: 100%;
		min-height: 0;
	}
	.filters {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: 0.4rem 0.6rem;
		min-width: 0;
	}
	.lan-filter {
		display: inline-grid;
		place-items: center;
	}
	.lan-filter > * {
		display: inline-flex;
		grid-area: 1 / 1;
		gap: 0.4rem;
	}
	.lan-room {
		visibility: hidden;
	}
	@container lan (max-width: 420px) {
		.filters {
			gap: 0.25rem;
		}
		.filters .toggle,
		.filters :global(.export-btn) {
			padding-inline: 0.42rem;
			font-size: 0.64rem;
			letter-spacing: 0.03em;
		}
		.filters .toggle,
		.lan-filter > * {
			gap: 0.2rem;
		}
		.lan-export {
			gap: 0.2rem;
		}
	}
	@container lan (max-width: 340px) {
		.filters .toggle {
			padding-inline: 0.3rem;
		}
		.filters .toggle,
		.lan-filter > * {
			gap: 0.1rem;
		}
	}
	/* Téléphone de 360 px : EXPORT garde son icône et son nom accessible, la barre tient sur une ligne. */
	@container lan (max-width: 310px) {
		.filters :global(.export-btn) {
			min-width: var(--hit);
		}
		.filters :global(.export-btn span) {
			display: none;
		}
	}
	/* Filtre à bascules (design-system) : la forme de la chaîne, allumé d'un trait d'accent, sans aplat. */
	.toggle[aria-pressed='true'],
	.toggle.on {
		background: rgb(255 255 255 / 0.1);
		color: #fff;
		box-shadow: inset 0 -2px 0 var(--acc);
	}
	.toggle[aria-pressed='false'] {
		font-weight: 400;
	}
	.toggle b {
		font-weight: inherit;
	}
	.sep {
		margin: 0 0.05rem;
		font-style: normal;
		opacity: 0.6;
	}
	.kdot {
		flex: none;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
	}
	.filter-pop {
		position: fixed;
		inset: auto;
		width: min(26rem, calc(100vw - 1rem));
		margin: 0;
		border: 0;
	}
	.filter-body {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding-top: 0.9rem;
	}
	.lan-show {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
	.lan-show-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.25rem;
	}
	.lan-show-title {
		color: var(--color-bright);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.14em;
	}
	.lan-reset {
		min-height: var(--control);
		padding: 0 0.5rem;
		font-size: 0.68rem;
		letter-spacing: 0.08em;
	}
	@media (pointer: fine) {
		.lan-reset {
			min-height: 1.75rem;
		}
	}
	.lan-reset:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.lan-sub {
		margin-top: 0.35rem;
		color: var(--color-label);
		font-size: 0.68rem;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}
	.lan-opt {
		justify-content: flex-start;
		padding: 0 0.15rem;
	}
	.lan-opt .lan-lbl {
		flex: 1;
		min-width: 0;
	}
	.lan-opt .lan-cnt {
		color: var(--color-label);
		font-size: 0.74rem;
	}
	.lan-opt input:not(:checked) ~ .kdot {
		opacity: 0.35;
	}
	.lan-opt input:not(:checked) ~ .lan-lbl {
		color: var(--color-label);
	}
	.lan-wired {
		background: var(--color-green);
	}
	.lan-wifi {
		background: var(--sec);
	}
	.body {
		position: relative;
		display: flex;
		gap: 0.8rem;
		flex: 1;
		min-height: 0;
	}
	.stage {
		position: relative;
		flex: 1;
		min-height: 12rem;
		overflow: hidden;
		border: 1px solid #1c1c24;
		background-color: #07070b;
		background-image: radial-gradient(circle, #1b1b24 1px, transparent 1.5px);
		background-size: 22px 22px;
	}
	.stage.zoomed {
		cursor: grab;
	}
	.stage.dragging {
		cursor: grabbing;
		user-select: none;
	}
	.stage-tools {
		position: absolute;
		top: 0.45rem;
		right: 0.45rem;
		z-index: 5;
		display: flex;
		gap: 0.2rem;
	}
	.lan-export {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		margin-left: auto;
	}
	/* Dans la barre, la roue reste visible sans survol : cachée, elle y laisserait un trou. */
	.lan-export :global(.gear) {
		visibility: visible;
	}
	.st-btn {
		min-width: 1.55rem;
		height: 1.55rem;
		padding: 0 0.35rem;
		border: 1px solid #2b2b38;
		background: rgb(7 7 11 / 0.86);
		color: var(--color-label);
		font: 700 0.7rem var(--font-mono);
		cursor: pointer;
	}
	.st-btn:hover:not(:disabled),
	.st-btn.active {
		border-color: var(--acc);
		color: var(--acc);
	}
	.st-btn:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.scene {
		position: absolute;
		left: 50%;
		top: 50%;
		transform-origin: center;
		font-family: var(--font-mono);
	}
	.scene > svg {
		position: absolute;
		inset: 0;
		display: block;
	}
	.ring {
		fill: none;
		stroke: #2c2c38;
		stroke-dasharray: 2 5;
	}
	.ring-label {
		fill: var(--color-label);
		font-size: 10px;
		text-anchor: middle;
	}
	.arc {
		fill: none;
		stroke-width: 3;
		stroke-linecap: round;
		stroke-opacity: 0.85;
	}
	.arc-label {
		font-weight: 700;
		letter-spacing: 0.04em;
		stroke: #07070b;
		stroke-width: 3;
		stroke-linejoin: round;
		paint-order: stroke;
		pointer-events: none;
		user-select: none;
	}
	.trace-glow {
		fill: none;
		stroke-opacity: 0.15;
		stroke-width: 7;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.trace {
		fill: none;
		stroke-opacity: 0.9;
		stroke-width: 2;
		stroke-linejoin: round;
	}
	.trace.faint {
		stroke-opacity: 0.35;
	}
	.end {
		fill: #07070b;
		stroke-width: 1.5;
	}
	.link {
		fill: none;
		stroke: color-mix(in srgb, var(--sec) 45%, transparent);
		stroke-dasharray: 3 4;
	}
	.link.picked {
		stroke: #fff;
	}
	.flow {
		fill: none;
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-dasharray: 2 14;
		animation: run 1.6s linear infinite;
		filter: drop-shadow(0 0 2px currentColor);
	}
	.flow.fast {
		animation-duration: 0.6s;
	}
	.flow.wave {
		stroke-dasharray: 4 12;
		animation-duration: 1.1s;
	}
	@keyframes run {
		to {
			stroke-dashoffset: -16;
		}
	}
	.relay {
		fill: var(--color-bright);
		font-size: 10px;
		letter-spacing: 0.06em;
	}
	.relay.wave {
		fill: var(--sec);
	}

	.internet {
		position: absolute;
		height: 30px;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding-right: 0.5rem;
		font-size: 11px;
		color: var(--color-bright);
		background: #0b0b10;
		border: 1px solid color-mix(in srgb, var(--acc) 45%, transparent);
		clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
	}
	.internet b {
		align-self: stretch;
		display: flex;
		align-items: center;
		padding: 0 0.5rem;
		font: 700 13px var(--font-display);
		letter-spacing: 0.12em;
		color: #000;
		background: var(--acc);
	}
	.internet span {
		white-space: nowrap;
	}
	.chip,
	.swname,
	.port,
	.pad,
	.node,
	.star {
		position: absolute;
		padding: 0;
		margin: 0;
		border: 0;
		background: none;
		cursor: pointer;
		font: inherit;
		color: inherit;
	}
	/* La zone cliquable du routeur, dessiné dans le SVG. */
	.chip {
		z-index: 2;
	}
	.router polygon {
		stroke: #3a3a48;
		stroke-width: 1;
		stroke-linejoin: round;
		transition: stroke 0.15s;
	}
	.face-top {
		fill: #20202b;
	}
	.face-front {
		fill: #14141c;
	}
	.face-side {
		fill: #0c0c12;
	}
	.edge {
		fill: none;
		stroke: var(--sec);
		stroke-opacity: 0.55;
		filter: drop-shadow(0 0 3px var(--sec));
	}
	.router.sel polygon {
		stroke: #fff;
	}
	.antenna {
		stroke: #4a4a58;
		stroke-width: 3;
		stroke-linecap: round;
	}
	.tip {
		fill: var(--sec);
		filter: drop-shadow(0 0 4px var(--sec));
		animation: blink 2.4s ease-in-out infinite;
	}
	.tip + .tip {
		animation-delay: 1.2s;
	}
	@keyframes blink {
		50% {
			opacity: 0.35;
		}
	}
	.vent {
		stroke: #262632;
		stroke-width: 2;
	}
	.status {
		fill: var(--color-green);
		filter: drop-shadow(0 0 3px var(--color-green));
	}
	.led {
		stroke-width: 2.5;
		stroke-linecap: round;
		filter: drop-shadow(0 0 2px currentColor);
	}
	.router-name {
		fill: var(--color-bright);
		font: 700 11px var(--font-display);
		letter-spacing: 0.12em;
	}
	.router-sub {
		fill: var(--color-label);
		font-size: 6.5px;
		letter-spacing: 0.08em;
	}
	.globe .sphere {
		fill: #0b0b12;
		stroke: var(--acc);
		stroke-width: 1.5;
		filter: drop-shadow(0 0 6px color-mix(in srgb, var(--acc) 60%, transparent));
	}
	.globe .mesh {
		fill: none;
		stroke: var(--acc);
		stroke-opacity: 0.45;
	}
	.globe.cut .sphere,
	.globe.cut .mesh {
		stroke: var(--color-red);
	}
	.ring-orbit {
		fill: none;
		stroke: var(--sec);
		stroke-opacity: 0.5;
		stroke-dasharray: 2 4;
	}
	.sat {
		fill: var(--sec);
		filter: drop-shadow(0 0 3px var(--sec));
		animation: blink 1.8s ease-in-out infinite;
	}
	.facade {
		position: absolute;
		left: 14px;
		height: 78px;
		border: 1px solid #2a2a36;
		background: linear-gradient(180deg, #121219 0%, #0a0a0f 100%);
	}
	.swname {
		left: 22px;
		height: 18px;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font: 700 13px var(--font-display);
		letter-spacing: 0.14em;
		color: var(--color-bright);
		white-space: nowrap;
	}
	.swname small {
		font: 400 10px var(--font-mono);
		letter-spacing: 0.06em;
		color: var(--color-label);
	}
	.swname:hover {
		color: #fff;
	}
	.swname.sel {
		color: var(--acc);
	}
	.port {
		width: 38px;
		height: 46px;
		padding: 3px 2px 4px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		border: 1px solid #22222c;
	}
	.port.live {
		border-color: color-mix(in srgb, currentColor 60%, transparent);
	}
	.port:hover,
	.port:focus-visible {
		border-color: var(--color-bright);
		z-index: 3;
	}
	.port.sel {
		border-color: var(--acc);
		box-shadow: 0 0 0 1px var(--acc);
		z-index: 3;
	}
	.port .num {
		font-size: 9px;
		font-weight: 700;
		line-height: 1;
		color: var(--color-label);
	}
	.port.live .num {
		color: currentColor;
	}
	.port svg {
		width: 30px;
		height: 22px;
		display: block;
	}
	.port .jack {
		fill: #0d0d14;
		stroke: currentColor;
		stroke-opacity: 0.45;
	}
	.port.live .jack,
	.port.live .hole {
		stroke-opacity: 0.9;
	}
	.port .hole {
		fill: #050508;
		stroke: currentColor;
		stroke-opacity: 0.45;
	}
	.port .led {
		fill: currentColor;
		opacity: 0.3;
	}
	.port.live .led {
		opacity: 1;
	}
	.port .poe {
		fill: var(--acc);
	}
	.port .lit {
		fill: currentColor;
		fill-opacity: 0.05;
	}
	.port.live .lit {
		fill-opacity: 0.22;
	}
	.port .load {
		width: 80%;
		height: 2px;
		background: rgb(255 255 255 / 0.06);
	}
	.port .load i {
		display: block;
		height: 100%;
		background: currentColor;
	}
	.strip {
		position: absolute;
		font-size: 10px;
		letter-spacing: 0.1em;
		color: var(--color-label);
	}
	.pad,
	.node {
		width: 22px;
		height: 22px;
		display: grid;
		place-items: center;
	}
	.pad .dot,
	.node .dot {
		display: grid;
		place-items: center;
		font: 700 13px var(--font-display);
		transition: transform 0.15s ease-out;
	}
	.pad .dot {
		width: 12px;
		height: 12px;
		border-radius: 2px;
		background: var(--color-bright);
		box-shadow: 0 0 8px rgb(226 226 226 / 0.45);
	}
	.pad.off {
		opacity: 0.6;
	}
	.pad.off .dot {
		background: transparent;
		border: 1.5px solid var(--color-label);
		box-shadow: none;
	}
	.pad.hub.open .dot {
		outline: 1px dashed var(--color-bright);
		outline-offset: 3px;
	}
	.pad.hub .dot {
		width: 20px;
		height: 20px;
		color: #000;
		font-size: 12px;
	}
	.pad:hover,
	.pad:focus-visible,
	.pad.sel,
	.node:hover,
	.node:focus-visible,
	.node.sel {
		z-index: 4;
	}
	.pad:hover .dot,
	.pad:focus-visible .dot,
	.node:hover .dot,
	.node:focus-visible .dot {
		transform: scale(1.35);
	}
	.pad.sel .dot,
	.node.sel .dot {
		outline: 2px solid #fff;
		outline-offset: 3px;
	}
	.lbl {
		position: absolute;
		display: flex;
		flex-direction: column;
		gap: 1px;
		white-space: nowrap;
		pointer-events: none;
	}
	.lbl.below {
		top: calc(100% + 2px);
		left: 50%;
		transform: translateX(-50%);
		align-items: center;
	}
	/* Un nom trop long pour la place d'un plot passe sur 2 lignes max plutôt que de déborder. */
	.lbl.below b {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		width: max-content;
		max-width: var(--wrap, 118px);
		white-space: normal;
		overflow-wrap: anywhere;
		text-align: center;
	}
	.lbl.right {
		top: 50%;
		left: calc(100% + 2px);
		flex-direction: row;
		align-items: baseline;
		gap: 0.4rem;
		transform: translateY(-50%);
	}
	/* À droite d'un plot en colonne verticale : une seule ligne avec ellipse pour ne jamais toucher la ligne du dessous. */
	.lbl.right b {
		display: block;
		max-width: calc(var(--wrap, 118px) - 6px);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.lbl b {
		font: 700 12px var(--font-display);
		letter-spacing: 0.08em;
		color: var(--color-bright);
	}
	.lbl small {
		font-size: 10px;
		letter-spacing: 0.04em;
		color: var(--color-label);
	}
	.lbl small.lively {
		color: var(--color-bright);
	}
	.node .dot {
		width: 11px;
		height: 11px;
		border-radius: 50%;
		background: var(--kind);
		box-shadow: 0 0 10px var(--kind);
	}
	.node.off {
		opacity: 0.6;
	}
	.node.off .dot {
		background: transparent;
		border: 1.5px solid var(--kind);
		box-shadow: none;
	}
	.node.group {
		width: 32px;
		height: 32px;
	}
	.node.group .dot {
		width: 28px;
		height: 28px;
		color: var(--kind);
		background: color-mix(in srgb, var(--kind) 18%, transparent);
		border: 1.5px solid var(--kind);
		box-shadow: 0 0 16px color-mix(in srgb, var(--kind) 55%, transparent);
	}
	.tag {
		position: absolute;
		top: calc(100% + 1px);
		left: 50%;
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 1px 6px;
		transform: translateX(-50%);
		white-space: nowrap;
		font: 700 12px var(--font-display);
		letter-spacing: 0.08em;
		color: var(--color-bright);
		background: rgb(5 5 7 / 0.85);
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.15s;
	}
	.tag.left {
		top: 50%;
		left: auto;
		right: calc(100% + 2px);
		transform: translateY(-50%);
		align-items: flex-end;
	}
	.tag.right {
		top: 50%;
		left: calc(100% + 2px);
		transform: translateY(-50%);
		align-items: flex-start;
	}
	.tag small {
		font: 400 10px var(--font-mono);
		letter-spacing: 0.02em;
	}
	.node:hover .tag,
	.node:focus-visible .tag,
	.node.sel .tag,
	.node.loud .tag,
	.node.group .tag {
		opacity: 1;
	}
	.star {
		width: 52px;
		height: 52px;
		border-radius: 50%;
		z-index: 2;
	}
	.star .core {
		width: 52px;
		height: 52px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: #0b0b12;
		border: 2px solid var(--sec);
		box-shadow:
			0 0 24px color-mix(in srgb, var(--sec) 40%, transparent),
			inset 0 0 12px color-mix(in srgb, var(--sec) 20%, transparent);
		font: 700 22px var(--font-display);
		color: #fff;
	}
	.star.sel .core {
		border-color: #fff;
	}
	.star .pulse {
		position: absolute;
		inset: 0;
		border-radius: 50%;
		border: 1px solid var(--sec);
		animation: pulse 3.2s ease-out infinite;
		pointer-events: none;
	}
	@keyframes pulse {
		from {
			transform: scale(1);
			opacity: 0.55;
		}
		to {
			transform: scale(2.3);
			opacity: 0;
		}
	}
	:is(.chip, .swname, .port, .pad, .node, .star):focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: 2px;
	}
	.board {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.9rem;
		font-size: 0.62rem;
		color: var(--color-label);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.legend i {
		width: 0.9rem;
		border-top: 2px solid;
	}
	.legend i.dashed {
		border-top: 2px dashed var(--sec);
	}
	/* Quand la scène change (un plot se déplie, les étoiles se rangent), tout glisse vers sa nouvelle place. */
	.pad,
	.node,
	.star,
	.facade,
	.swname,
	.port,
	.strip {
		transition:
			left 0.45s ease,
			top 0.45s ease;
	}
	.trace,
	.trace-glow,
	.flow,
	.ring,
	.arc {
		transition: d 0.45s ease;
	}
	/* La scène change de taille et d'échelle en douceur après le premier placement, sans saut au chargement. */
	.scene.ready:not(.dragging) {
		transition:
			width 0.5s ease,
			height 0.5s ease,
			transform 0.5s ease;
	}
	.scene > svg {
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.slide {
		transition: transform 0.45s ease;
	}
	.internet,
	.chip {
		transition:
			left 0.45s ease,
			top 0.45s ease;
	}
	.link {
		transition: d 0.45s ease;
	}
	.halo {
		transition:
			cx 0.45s ease,
			cy 0.45s ease,
			r 0.45s ease;
	}
	.end {
		transition: transform 0.45s ease;
	}
	/* Un plot qui se déplie : son fil se trace, puis ses appareils paraissent l'un après l'autre. */
	.grow {
		stroke-dasharray: 1;
		animation: draw 0.35s ease-out backwards;
		animation-delay: calc(var(--k) * 50ms);
	}
	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
		to {
			stroke-dashoffset: 0;
		}
	}
	.pad.child {
		animation: appear 0.25s ease-out backwards;
		animation-delay: calc(var(--k) * 50ms + 0.2s);
	}
	@keyframes appear {
		from {
			opacity: 0;
			translate: -6px 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.flow,
		.star .pulse,
		.grow,
		.pad.child {
			animation: none;
		}
		.lan * {
			transition: none !important;
		}
	}
	/* Le réglage « animations » coupé : la scène se place d'un coup. */
	:global(.still) .lan * {
		transition: none !important;
	}
	/* Les hors ligne, en liste : un nom, sa classe, son lien ; un clic ouvre sa fiche. */
	.offlist {
		width: 13rem;
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		min-height: 0;
		padding: 0.5rem;
		border: 1px solid #1c1c24;
		background: #07070b;
	}
	.offlist .strip {
		position: static;
	}
	.offlist ul {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.offlist button {
		width: 100%;
		min-height: 2rem;
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.2rem 0.35rem;
		border: 0;
		border-left: 2px solid transparent;
		background: none;
		color: var(--color-label);
		font-size: 0.68rem;
		text-align: left;
		cursor: pointer;
	}
	.offlist button:hover,
	.offlist button.sel {
		background: rgb(255 255 255 / 0.06);
		color: var(--color-bright);
	}
	.offlist button.sel {
		border-left-color: var(--acc);
	}
	.offlist b {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.offlist small {
		font-size: 0.58rem;
		opacity: 0.7;
	}

	/* La fiche : superposée à droite au clic pour laisser toute la largeur à la scène au repos. */
	.data {
		position: absolute;
		top: 0.5rem;
		right: 0.5rem;
		bottom: 2rem;
		z-index: 6;
		width: min(16rem, calc(100% - 1rem));
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.5rem 0.7rem;
		border: 1px solid transparent;
		background: linear-gradient(170deg, color-mix(in srgb, var(--acc) 14%, #05050a), #05050a 60%)
			padding-box;
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--acc) 55%, transparent),
			0 10px 28px rgb(0 0 0 / 0.75);
		font-size: 0.7rem;
		overflow: hidden auto;
	}
	.data-tab {
		align-self: flex-start;
		padding: 0.1rem 0.5rem;
		background: var(--acc);
		color: #000;
		font-size: 0.64rem;
		font-weight: 700;
		letter-spacing: 0.14em;
	}
	.data small,
	.data dt {
		display: block;
		color: var(--acc);
		font-size: 0.6rem;
		letter-spacing: 0.14em;
	}
	.who {
		overflow-wrap: anywhere;
		color: #fff;
		font-size: 1.15rem;
		font-weight: 700;
		line-height: 1.15;
	}
	.val {
		color: var(--color-bright);
		line-height: 1.5;
	}
	.val.ok {
		color: var(--color-green);
	}
	.val.bad {
		color: var(--color-red);
	}
	.val.dim {
		color: var(--color-label);
	}
	.data hr {
		width: 100%;
		margin: 0;
		border: 0;
		border-top: 1px solid color-mix(in srgb, var(--acc) 35%, transparent);
	}
	.meter {
		display: grid;
		grid-template-columns: 3rem 1fr auto;
		align-items: center;
		gap: 0.4rem;
		color: var(--color-label);
	}
	.meter b {
		color: var(--color-bright);
		font-weight: 400;
	}
	.bar {
		height: 0.24rem;
		background: rgb(255 255 255 / 0.1);
	}
	.bar i {
		display: block;
		height: 100%;
		background: var(--sec);
	}
	.kv {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: baseline;
		gap: 0.35rem 0.6rem;
		margin: 0;
	}
	.kv dd {
		margin: 0;
		color: var(--color-bright);
		text-align: right;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.segs {
		display: flex;
		gap: 2px;
		height: 0.5rem;
		margin-top: 0.25rem;
	}
	.data .cw-card-action {
		align-self: flex-start;
	}
	.fiche-tools {
		position: absolute;
		top: 0.25rem;
		right: 0.35rem;
		z-index: 1;
	}
	.tool {
		display: grid;
		place-items: center;
		width: max(2.1rem, 24px);
		height: max(2.1rem, 24px);
		color: var(--color-bright);
	}
	.tool:hover,
	.tool:focus-visible {
		color: var(--acc);
	}
	.tool svg {
		width: var(--icon);
		height: var(--icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
	}
	@media (pointer: coarse) {
		.tool {
			width: 44px;
			height: 44px;
		}
	}
	/* Carte moyenne : une fiche plus mince laisse la scène plus lisible. */
	@container lan (max-width: 64rem) {
		.data {
			width: 12.5rem;
		}
	}
	/* Carte étroite : la liste hors ligne et la fiche passent sous/au-dessus de la scène, à plat. */
	@container lan (max-width: 40rem) {
		.body {
			flex-direction: column;
		}
		.offlist {
			width: auto;
			max-height: 11rem;
		}
		.data {
			position: static;
			width: auto;
			box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--acc) 55%, transparent);
		}
	}
</style>
