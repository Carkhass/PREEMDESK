<script>
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page as pageStore } from '$app/state';
	import { t } from '#lib/i18n/t.js';
	import {
		PANEL_BAR_TYPES,
		PANEL_ID,
		PANEL_PRESETS,
		PANEL_RING_TYPES,
		PANEL_TILE_TYPES,
		createStarterPanel,
		instrumentLabel,
		tileDataKey
	} from '#lib/panels.js';
	import { themeVars, THEMES } from '#lib/theme/themes.js';
	import { dashboardReturnHref } from '#lib/ui/last-desk.js';
	import LcdPanel from '#lib/ui/LcdPanel.svelte';
	import { parseDataKey } from '#lib/config/instances.js';

	let { data } = $props();
	let backHref = $state('/');
	onMount(() => {
		backHref = dashboardReturnHref();
	});

	/** @param {any} value */
	const clone = (value) => JSON.parse(JSON.stringify(value));

	// svelte-ignore state_referenced_locally
	let panels = $state(
		/** @type {any[]} */ (
			data.panels.length ? clone(data.panels) : [createStarterPanel('rack-2u', data.providers)]
		)
	);
	// svelte-ignore state_referenced_locally
	let hasSavedPanels = $state(data.panels.length > 0);
	let activeIdx = $state(0);
	let activePage = $state(0);
	let selectedTile = $state(0);
	let useDemo = $state(false);
	let simulateAlarm = $state(false);
	let dirty = $state(false);
	let saving = $state(false);
	let feedback = $state('');
	let copied = $state(false);
	// svelte-ignore state_referenced_locally
	let revision = $state(data.revision);
	// svelte-ignore state_referenced_locally
	let liveWidgets = $state(
		/** @type {Record<string, { data: any, status: string }>} */ ({ ...data.liveWidgets })
	);
	let stageEl = $state(/** @type {HTMLElement | undefined} */ (undefined));
	let stageW = $state(900);
	let stageH = $state(420);

	$effect(() => {
		revision = data.revision;
		liveWidgets = { ...data.liveWidgets };
		hasSavedPanels = data.panels.length > 0;
	});

	// Mesure dynamique du conteneur d'aperçu pour mettre le cadre LCD à l'échelle exacte sans défilement.
	$effect(() => {
		if (!stageEl) return;
		const measure = () => {
			if (!stageEl) return;
			stageW = Math.max(260, stageEl.clientWidth - 72);
			stageH = Math.max(160, stageEl.clientHeight - 88);
		};
		measure();
		const obs = new ResizeObserver(measure);
		obs.observe(stageEl);
		return () => obs.disconnect();
	});

	const panel = $derived(panels[activeIdx] ?? panels[0]);
	const currentPage = $derived(panel?.pages?.[activePage] ?? panel?.pages?.[0]);
	const currentTile = $derived(currentPage?.tiles?.[selectedTile] ?? null);
	const activePresetId = $derived(
		PANEL_PRESETS.find((p) => p.width === panel?.width && p.height === panel?.height)?.id ?? ''
	);

	// Applique les variables CSS du thème (propre au panel ou global).
	$effect(() => {
		const root = document.documentElement;
		const app = { ...data.appearance, ...(panel?.theme ? { theme: panel.theme } : {}) };
		const vars = themeVars(app);
		for (const pair of vars.split(';')) {
			const [k, v] = pair.split(':');
			if (k && v) root.style.setProperty(k, v);
		}
		root.style.setProperty('--edge-w', `${app.cardEdge ?? 1}px`);
		root.style.setProperty(
			'--edge-c',
			app.cardEdgeColor === 'accent'
				? 'var(--acc)'
				: app.cardEdgeColor === 'second'
					? 'var(--sec)'
					: 'var(--color-line)'
		);
		root.style.setProperty('--glow', String((app.glowLevel ?? 100) / 100));
		if (app.glow === false) root.style.setProperty('--no-glow', 'none');
		else root.style.removeProperty('--no-glow');
	});

	// Charge à la volée les données live si l'utilisateur sélectionne une source/instrument pas encore chargé.
	$effect(() => {
		if (useDemo || !panel) return;
		for (const pg of panel.pages ?? []) {
			for (const tile of pg.tiles ?? []) {
				const key = tileDataKey(tile);
				if (key && !(key in liveWidgets)) {
					liveWidgets = { ...liveWidgets, [key]: { data: null, status: 'loading' } };
					fetch(`/api/widgets/${encodeURIComponent(key)}`)
						.then((r) => (r.ok ? r.json() : null))
						.then((payload) => {
							if (payload) {
								liveWidgets = {
									...liveWidgets,
									[key]: { data: payload.data, status: payload.status }
								};
							}
						})
						.catch(() => {});
				}
			}
		}
	});

	const previewWidgets = $derived.by(() => {
		if (!useDemo) return liveWidgets;
		/** @type {Record<string, { data: any, status: string }>} */
		const out = { ...data.mockWidgets };
		for (const pg of panel?.pages ?? []) {
			for (const tile of pg.tiles ?? []) {
				const key = tileDataKey(tile);
				if (key && !(key in out)) {
					const { type } = parseDataKey(key);
					out[key] = data.mockWidgets[type] ?? { data: null, status: 'down' };
				}
			}
		}
		return out;
	});

	const previewScale = $derived.by(() => {
		const w = Math.max(240, Number(panel?.width ?? 1280));
		const h = Math.max(180, Number(panel?.height ?? 400));
		return Math.min(1, stageW / w, stageH / h);
	});

	const panelHref = $derived(
		panel ? `/panel/${encodeURIComponent(panel.id)}${useDemo ? '?demo=1' : ''}` : '/panel/rack-2u'
	);

	function touch() {
		dirty = true;
		feedback = '';
	}

	/** @param {string} presetId */
	function applyPreset(presetId) {
		const preset = PANEL_PRESETS.find((p) => p.id === presetId);
		if (!preset || !panel) return;
		panel.width = preset.width;
		panel.height = preset.height;
		panel.cols = preset.cols;
		panel.rows = preset.rows;
		panel.header = preset.header;
		touch();
	}

	function addPanel() {
		const created = createStarterPanel(
			'rack-2u',
			data.providers,
			panels.map((p) => p.id)
		);
		panels = [...panels, created];
		activeIdx = panels.length - 1;
		activePage = 0;
		selectedTile = 0;
		touch();
	}

	function removePanel() {
		if (panels.length <= 1) {
			panels = [];
			activeIdx = 0;
			touch();
			return;
		}
		panels = panels.filter((_, i) => i !== activeIdx);
		activeIdx = Math.max(0, activeIdx - 1);
		activePage = 0;
		selectedTile = 0;
		touch();
	}

	function addPage() {
		if (!panel || panel.pages.length >= 12) return;
		panel.pages = [
			...panel.pages,
			{
				name: t('Page {n}', { n: panel.pages.length + 1 }),
				tiles: [
					{ type: 'clock', colSpan: 1, rowSpan: 1 },
					{ type: 'alerts', colSpan: 1, rowSpan: 1 }
				]
			}
		];
		activePage = panel.pages.length - 1;
		selectedTile = 0;
		touch();
	}

	function removePage() {
		if (!panel || panel.pages.length <= 1) return;
		panel.pages = panel.pages.filter(
			(/** @type {any} */ _, /** @type {number} */ i) => i !== activePage
		);
		activePage = Math.max(0, activePage - 1);
		selectedTile = 0;
		touch();
	}

	function addTile() {
		if (!currentPage || currentPage.tiles.length >= 24) return;
		currentPage.tiles = [...currentPage.tiles, { type: 'alerts', colSpan: 1, rowSpan: 1 }];
		selectedTile = currentPage.tiles.length - 1;
		touch();
	}

	function removeTile() {
		if (!currentPage || currentPage.tiles.length <= 1) return;
		currentPage.tiles = currentPage.tiles.filter(
			(/** @type {any} */ _, /** @type {number} */ i) => i !== selectedTile
		);
		selectedTile = Math.max(0, selectedTile - 1);
		touch();
	}

	/** @param {number} dir */
	function moveTile(dir) {
		if (!currentPage) return;
		const next = selectedTile + dir;
		if (next < 0 || next >= currentPage.tiles.length) return;
		const copy = [...currentPage.tiles];
		[copy[selectedTile], copy[next]] = [copy[next], copy[selectedTile]];
		currentPage.tiles = copy;
		selectedTile = next;
		touch();
	}

	async function copyUrl() {
		const full = `${pageStore.url.origin}${panelHref}`;
		try {
			await navigator.clipboard.writeText(full);
			copied = true;
			setTimeout(() => (copied = false), 1800);
		} catch {
			feedback = full;
		}
	}

	async function save() {
		if (!data.canEdit || saving) return;
		// Valide les identifiants avant envoi.
		for (const item of panels) {
			if (!PANEL_ID.test(String(item.id ?? ''))) {
				feedback = t('Identifiant invalide ({id}) : minuscules, chiffres et tirets uniquement.', {
					id: item.id || 'vide'
				});
				return;
			}
		}
		saving = true;
		feedback = '';
		try {
			const res = await fetch('/api/config', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ revision, panels })
			});
			const body = await res.json().catch(() => ({}));
			if (!res.ok || body.ok === false) {
				feedback = body.message ?? body.errors?.[0] ?? t('Impossible d’enregistrer.');
			} else {
				revision = body.revision ?? revision;
				dirty = false;
				hasSavedPanels = panels.length > 0;
				feedback = t('Enregistré dans preemdesk.yaml.');
				await invalidateAll();
			}
		} catch {
			feedback = t('Serveur injoignable.');
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head>
	<title>{t('Panels LCD')} · {data.title}</title>
</svelte:head>

<div class="studio">
	<header class="studio-head">
		<div class="head-left">
			<h1 class="cw-tag">PANELS//LCD</h1>
			<div class="cw-chain" role="tablist" aria-label={t('Panels configurés')}>
				{#each panels as item, i (item.id + '-' + i)}
					<button
						type="button"
						class="cw-chain-item font-mono"
						class:active={i === activeIdx}
						onclick={() => {
							activeIdx = i;
							activePage = 0;
							selectedTile = 0;
						}}>{item.name || item.id}</button
					>
				{/each}
				{#if data.canEdit && panels.length < 16}
					<button type="button" class="cw-chain-item font-mono" onclick={addPanel}
						>+ {t('PANEL')}</button
					>
				{/if}
			</div>
		</div>

		<div class="head-right">
			<button
				type="button"
				class="cw-card-action font-mono"
				class:on={useDemo}
				onclick={() => (useDemo = !useDemo)}
			>
				{useDemo ? t('DONNÉES DÉMO') : t('DONNÉES RÉELLES')}
			</button>
			<button
				type="button"
				class="cw-card-action alarm-btn font-mono"
				class:on={simulateAlarm}
				onclick={() => (simulateAlarm = !simulateAlarm)}
			>
				⚠ {t('TESTER ALERTE')}
			</button>
			{#if panel}
				<button type="button" class="cw-card-action font-mono" onclick={copyUrl}>
					{copied ? t('COPIÉ ✓') : t('COPIER L’URL')}
				</button>
				{#if hasSavedPanels && !dirty}
					<a class="cw-card-action font-mono" href={panelHref} target="_blank" rel="noreferrer">
						{t('OUVRIR')} ↗
					</a>
				{/if}
			{/if}
			{#if data.canEdit}
				<button
					type="button"
					class="cw-card-action save-btn font-mono"
					disabled={saving || (!dirty && hasSavedPanels)}
					onclick={save}
				>
					{saving ? '…' : t('ENREGISTRER')}
				</button>
			{/if}
			<a class="cw-card-action font-mono" href={backHref} data-sveltekit-reload>← {t('TABLEAU')}</a>
		</div>
	</header>

	{#if feedback}
		<p class="banner font-mono" role="status">{feedback}</p>
	{/if}
	{#if !data.canEdit}
		<p class="banner font-mono">
			{t(
				'Mode lecture seule : l’enregistrement des panels demande le réseau local et un YAML modifiable.'
			)}
		</p>
	{/if}

	{#if !panel}
		<section class="cw-panel empty">
			<p class="m-0 font-mono">{t('Aucun panel LCD configuré.')}</p>
			{#if data.canEdit}
				<button type="button" class="cw-card-action font-mono" onclick={addPanel}>
					+ {t('CRÉER UN PANEL LCD')}
				</button>
			{/if}
		</section>
	{:else}
		<div class="studio-grid">
			<!-- Rail gauche : paramètres du panel uniquement (tient sans scroll) -->
			<aside class="cw-panel cw-settings rail font-mono">
				<div class="rail-sec">
					<h2 class="sec-h">{t('IDENTITÉ & FORMAT')}</h2>
					<div class="row2">
						<label class="fld">
							<span>{t('Nom')}</span>
							<input
								type="text"
								maxlength="32"
								bind:value={panel.name}
								oninput={touch}
								disabled={!data.canEdit}
							/>
						</label>
						<label class="fld">
							<span>{t('URL (/panel/…)')}</span>
							<input
								type="text"
								maxlength="32"
								bind:value={panel.id}
								oninput={touch}
								disabled={!data.canEdit}
							/>
						</label>
					</div>

					<label class="fld">
						<span>{t('Format d’écran')}</span>
						<select
							value={activePresetId}
							disabled={!data.canEdit}
							onchange={(e) => {
								if (e.currentTarget.value) applyPreset(e.currentTarget.value);
							}}
						>
							{#if !activePresetId}
								<option value="">{t('Personnalisé')} ({panel.width}×{panel.height})</option>
							{/if}
							{#each PANEL_PRESETS as preset (preset.id)}
								<option value={preset.id}>{t(preset.label)} · {preset.width}×{preset.height}</option
								>
							{/each}
						</select>
					</label>

					<div class="row2">
						<label class="fld">
							<span>{t('Largeur (px)')}</span>
							<input
								type="number"
								min="240"
								max="3840"
								step="10"
								bind:value={panel.width}
								oninput={touch}
								disabled={!data.canEdit}
							/>
						</label>
						<label class="fld">
							<span>{t('Hauteur (px)')}</span>
							<input
								type="number"
								min="180"
								max="3840"
								step="10"
								bind:value={panel.height}
								oninput={touch}
								disabled={!data.canEdit}
							/>
						</label>
					</div>

					<div class="row2">
						<label class="fld">
							<span>{t('Colonnes')}</span>
							<input
								type="number"
								min="1"
								max="8"
								bind:value={panel.cols}
								oninput={touch}
								disabled={!data.canEdit}
							/>
						</label>
						<label class="fld">
							<span>{t('Rangées')}</span>
							<input
								type="number"
								min="1"
								max="6"
								bind:value={panel.rows}
								oninput={touch}
								disabled={!data.canEdit}
							/>
						</label>
					</div>
				</div>

				<div class="rail-sec">
					<h2 class="sec-h">{t('COMPORTEMENT')}</h2>
					<label class="chk">
						<input
							type="checkbox"
							bind:checked={panel.header}
							onchange={touch}
							disabled={!data.canEdit}
						/>
						<span>{t('Micro-en-tête (32 px)')}</span>
					</label>
					<label class="chk">
						<input
							type="checkbox"
							bind:checked={panel.arrows}
							onchange={touch}
							disabled={!data.canEdit}
						/>
						<span>{t('Flèches ‹ › sur les bords')}</span>
					</label>
					<label class="chk">
						<input
							type="checkbox"
							bind:checked={panel.alertFullscreen}
							onchange={touch}
							disabled={!data.canEdit}
						/>
						<span>{t('Alerte critique plein écran')}</span>
					</label>
					<label class="chk">
						<input
							type="checkbox"
							bind:checked={panel.shift}
							onchange={touch}
							disabled={!data.canEdit}
						/>
						<span>{t('Anti-marquage (pixel shift)')}</span>
					</label>
					<div class="row2">
						<label class="fld">
							<span>{t('Rotation (s)')}</span>
							<select bind:value={panel.rotate} onchange={touch} disabled={!data.canEdit}>
								<option value={0}>{t('Page fixe')}</option>
								<option value={10}>10 s</option>
								<option value={15}>15 s</option>
								<option value={20}>20 s</option>
								<option value={30}>30 s</option>
								<option value={60}>60 s</option>
							</select>
						</label>
						<label class="fld">
							<span>{t('Thème')}</span>
							<select
								value={panel.theme ?? ''}
								onchange={(e) => {
									panel.theme = e.currentTarget.value || undefined;
									touch();
								}}
								disabled={!data.canEdit}
							>
								<option value="">{t('Global')}</option>
								{#each Object.keys(THEMES) as name (name)}
									<option value={name}>{name}</option>
								{/each}
							</select>
						</label>
					</div>
					<label class="fld">
						<span>{t('Jauges')}</span>
						<select
							value={panel.gaugeStyle ?? ''}
							onchange={(e) => {
								panel.gaugeStyle = e.currentTarget.value || undefined;
								touch();
							}}
							disabled={!data.canEdit}
						>
							<option value="">{t('Global')}</option>
							<option value="segments">{t('Crantées')}</option>
							<option value="neon">{t('Néon')}</option>
						</select>
					</label>
				</div>

				{#if data.canEdit}
					<button type="button" class="mini-btn danger rail-del" onclick={removePanel}>
						{t('Supprimer ce panel')}
					</button>
				{/if}
			</aside>

			<!-- Scène droite : prévisualisation live + dock horizontal de la tuile sélectionnée -->
			<section class="stage-wrap">
				<div class="stage-bar font-mono">
					<div class="page-controls">
						<div class="cw-chain">
							{#each panel.pages as pg, pi (pi)}
								<button
									type="button"
									class="cw-chain-item font-mono"
									class:active={pi === activePage}
									onclick={() => {
										activePage = pi;
										selectedTile = 0;
									}}>{pg.name || t('Page {n}', { n: pi + 1 })}</button
								>
							{/each}
							{#if data.canEdit && panel.pages.length < 12}
								<button type="button" class="cw-chain-item font-mono" onclick={addPage}
									>+ {t('PAGE')}</button
								>
							{/if}
						</div>
						{#if data.canEdit && currentPage}
							<input
								type="text"
								class="page-name-in font-mono"
								maxlength="32"
								aria-label={t('Nom de la page')}
								bind:value={currentPage.name}
								oninput={touch}
							/>
							{#if panel.pages.length > 1}
								<button type="button" class="mini-btn danger" onclick={removePage}>✕</button>
							{/if}
						{/if}
					</div>
					<span class="stage-meta text-label">
						{panel.width}×{panel.height} · {(panel.width / panel.height).toFixed(2)}:1 · {panel.cols}×{panel.rows}
						·
						{Math.round(previewScale * 100)}%
					</span>
				</div>

				<div class="cw-panel stage-canvas" bind:this={stageEl}>
					<div class="hw-bezel" data-hw="{panel.width}×{panel.height} · /panel/{panel.id}">
						<div
							class="hw-box"
							style:width="{Math.round(panel.width * previewScale)}px"
							style:height="{Math.round(panel.height * previewScale)}px"
						>
							<div
								class="hw-inner"
								style:width="{panel.width}px"
								style:height="{panel.height}px"
								style:transform="scale({previewScale})"
							>
								<LcdPanel
									{panel}
									widgets={previewWidgets}
									title={data.title}
									gaugeStyle={data.appearance.gaugeStyle}
									page={activePage}
									onpage={(next) => {
										activePage = next;
										selectedTile = 0;
									}}
									editable={true}
									{selectedTile}
									onselect={(idx) => (selectedTile = idx)}
									{simulateAlarm}
									ondismissalarm={() => (simulateAlarm = false)}
								/>
							</div>
						</div>
					</div>
					<p class="stage-hint font-mono text-label">
						{t('Clique une tuile dans l’aperçu pour la modifier. Adresse dédiée :')}
						<code>{panelHref}</code>
					</p>
				</div>

				{#if currentTile}
					<div class="cw-panel cw-settings tile-dock font-mono">
						<div class="dock-head">
							<h2 class="sec-h">
								{t('TUILE #{n}', { n: selectedTile + 1 })} · {currentTile.label ||
									instrumentLabel(currentTile.type)}
							</h2>
							{#if data.canEdit}
								<div class="mini-acts">
									<button
										type="button"
										class="mini-btn"
										onclick={() => moveTile(-1)}
										title={t('Déplacer à gauche')}>←</button
									>
									<button
										type="button"
										class="mini-btn"
										onclick={() => moveTile(1)}
										title={t('Déplacer à droite')}>→</button
									>
									<button type="button" class="mini-btn" onclick={addTile}>+ {t('TUILE')}</button>
									{#if currentPage.tiles.length > 1}
										<button type="button" class="mini-btn danger" onclick={removeTile}>
											{t('Retirer cette tuile')}
										</button>
									{/if}
								</div>
							{/if}
						</div>

						<div class="dock-grid">
							<label class="fld">
								<span>{t('Instrument')}</span>
								<select
									value={currentTile.type}
									disabled={!data.canEdit}
									onchange={(e) => {
										currentTile.type = e.currentTarget.value;
										delete currentTile.sources;
										delete currentTile.cpu;
										delete currentTile.ram;
										delete currentTile.stacked;
										delete currentTile.view;
										touch();
									}}
								>
									{#each PANEL_TILE_TYPES as type (type)}
										<option value={type}>{instrumentLabel(type)}</option>
									{/each}
								</select>
							</label>

							{#if (data.choices[currentTile.type]?.length ?? 0) > 1}
								<label class="fld">
									<span>{t('Source')}</span>
									<select
										value={currentTile.sources?.[0] ?? ''}
										disabled={!data.canEdit}
										onchange={(e) => {
											const val = e.currentTarget.value;
											currentTile.sources = val ? [val] : undefined;
											touch();
										}}
									>
										<option value="">{t('Par défaut')}</option>
										{#each data.choices[currentTile.type] as src (src)}
											<option value={src}>{src}</option>
										{/each}
									</select>
								</label>
							{/if}

							<label class="fld">
								<span>{t('Étiquette (optionnel)')}</span>
								<input
									type="text"
									maxlength="24"
									placeholder={instrumentLabel(currentTile.type)}
									value={currentTile.label ?? ''}
									disabled={!data.canEdit}
									oninput={(e) => {
										currentTile.label = e.currentTarget.value || undefined;
										touch();
									}}
								/>
							</label>

							<div class="row2">
								<label class="fld">
									<span>{t('Largeur (col)')}</span>
									<select
										value={currentTile.colSpan ?? 1}
										disabled={!data.canEdit}
										onchange={(e) => {
											currentTile.colSpan = Number(e.currentTarget.value);
											touch();
										}}
									>
										{#each [1, 2, 3, 4] as n (n)}
											<option value={n}>{n}</option>
										{/each}
									</select>
								</label>
								<label class="fld">
									<span>{t('Hauteur (rang)')}</span>
									<select
										value={currentTile.rowSpan ?? 1}
										disabled={!data.canEdit}
										onchange={(e) => {
											currentTile.rowSpan = Number(e.currentTarget.value);
											touch();
										}}
									>
										{#each [1, 2, 3] as n (n)}
											<option value={n}>{n}</option>
										{/each}
									</select>
								</label>
							</div>

							{#if currentTile.type === 'node'}
								<div class="row2">
									<label class="fld">
										<span>CPU</span>
										<select
											value={currentTile.cpu ?? 'bars'}
											disabled={!data.canEdit}
											onchange={(e) => {
												const val = e.currentTarget.value;
												currentTile.cpu = val === 'bars' ? undefined : val;
												touch();
											}}
										>
											<option value="bars">{t('Barres')}</option>
											<option value="ring">{t('Anneau')}</option>
											<option value="beat">{t('Battement')}</option>
											<option value="scope">{t('Oscilloscope')}</option>
											<option value="ridges">{t('Crêtes')}</option>
										</select>
									</label>
									<label class="fld">
										<span>RAM</span>
										<select
											value={currentTile.ram ?? 'bars'}
											disabled={!data.canEdit}
											onchange={(e) => {
												const val = e.currentTarget.value;
												currentTile.ram = val === 'bars' ? undefined : val;
												touch();
											}}
										>
											<option value="bars">{t('Barres')}</option>
											<option value="ring">{t('Anneau')}</option>
											<option value="level">{t('Niveau')}</option>
											<option value="matrix">{t('Matrice')}</option>
										</select>
									</label>
								</div>
							{:else if PANEL_RING_TYPES.has(currentTile.type)}
								<label class="fld">
									<span>{t('Affichage')}</span>
									<select
										value={currentTile.view ?? 'default'}
										disabled={!data.canEdit}
										onchange={(e) => {
											const val = e.currentTarget.value;
											currentTile.view = val === 'default' ? undefined : val;
											touch();
										}}
									>
										<option value="default"
											>{currentTile.type === 'services' ? t('Matrice') : t('Barres')}</option
										>
										<option value="ring">{t('Anneau')}</option>
									</select>
								</label>
							{:else if currentTile.type === 'switch'}
								<label class="fld">
									<span>{t('Affichage')}</span>
									<select
										value={currentTile.view ?? 'default'}
										disabled={!data.canEdit}
										onchange={(e) => {
											const val = e.currentTarget.value;
											currentTile.view = val === 'default' ? undefined : val;
											touch();
										}}
									>
										<option value="default">{t('Matrice LEDs')}</option>
										<option value="compact">{t('Condensé')}</option>
									</select>
								</label>
							{/if}

							{#if PANEL_BAR_TYPES.has(currentTile.type) && currentTile.view !== 'ring' && !(currentTile.type === 'node' && currentTile.cpu && currentTile.cpu !== 'bars' && currentTile.ram && currentTile.ram !== 'bars')}
								<label class="fld">
									<span>{t('Style des barres')}</span>
									<select
										value={currentTile.gaugeStyle ?? ''}
										disabled={!data.canEdit}
										onchange={(e) => {
											currentTile.gaugeStyle = e.currentTarget.value || undefined;
											touch();
										}}
									>
										<option value="">{t('Du panel')}</option>
										<option value="segments">{t('Crantées')}</option>
										<option value="neon">{t('Néon')}</option>
									</select>
								</label>
							{/if}

							{#if currentTile.type === 'node' && ((currentTile.cpu && currentTile.cpu !== 'bars') || (currentTile.ram && currentTile.ram !== 'bars'))}
								<label class="chk dock-chk">
									<input
										type="checkbox"
										checked={!!currentTile.stacked}
										disabled={!data.canEdit}
										onchange={(e) => {
											currentTile.stacked = e.currentTarget.checked || undefined;
											touch();
										}}
									/>
									<span>{t('CPU et RAM l’un sous l’autre')}</span>
								</label>
							{/if}
						</div>
					</div>
				{/if}
			</section>
		</div>
	{/if}
</div>

<style>
	.studio {
		height: 100dvh;
		overflow: hidden;
		padding: 0.75rem 1.25rem 0.9rem;
		background: #000;
		color: var(--color-text);
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		box-sizing: border-box;
	}
	.studio-head {
		flex: 0 0 auto;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.65rem 1rem;
		padding-bottom: 0.6rem;
		border-bottom: 1px solid color-mix(in srgb, var(--acc) 50%, var(--color-line));
	}
	.head-left,
	.head-right {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}
	.studio-head a {
		text-decoration: none;
	}
	.save-btn {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	.save-btn:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.alarm-btn {
		color: var(--color-red);
	}
	.alarm-btn.on {
		background: var(--color-red);
		color: #000;
	}
	.banner {
		margin: 0;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--acc);
		background: color-mix(in srgb, var(--acc) 10%, #000);
		color: var(--color-bright);
		font-size: 0.75rem;
	}
	.empty {
		align-items: center;
		justify-content: center;
		min-height: 14rem;
		gap: 1rem;
	}
	.studio-grid {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: 19rem minmax(0, 1fr);
		gap: 0.85rem;
		align-items: stretch;
	}
	@media (max-width: 1020px) {
		.studio {
			height: auto;
			min-height: 100vh;
			overflow: visible;
		}
		.studio-grid {
			grid-template-columns: 1fr;
			align-items: start;
		}
	}
	.rail {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		font-size: 0.72rem;
		min-height: 0;
		overflow-y: auto;
	}
	.rail-sec {
		display: flex;
		flex-direction: column;
		gap: 0.42rem;
		padding-bottom: 0.6rem;
		border-bottom: 1px solid var(--color-line-soft);
	}
	.rail-sec:last-of-type {
		border-bottom: 0;
		padding-bottom: 0;
	}
	.rail-del {
		margin-top: auto;
	}
	.sec-h {
		margin: 0;
		font-size: 0.64rem;
		letter-spacing: 0.14em;
		color: var(--acc);
		font-weight: 700;
	}
	.mini-acts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
	}
	.row2 {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.45rem;
	}
	.fld {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.fld span {
		font-size: 0.62rem;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-label);
	}
	.fld input,
	.fld select,
	.page-name-in {
		width: 100%;
		min-height: 2rem;
		padding: 0 0.45rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 0.74rem;
	}
	.page-name-in {
		width: 10rem;
	}
	.chk {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		color: var(--color-text);
		cursor: pointer;
	}
	.chk input {
		accent-color: var(--acc);
	}
	.mini-btn {
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-text);
		font-family: var(--font-mono);
		font-size: 0.64rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		padding: 0.25rem 0.5rem;
		cursor: pointer;
	}
	.mini-btn:hover {
		border-color: var(--acc);
		color: var(--color-bright);
	}
	.mini-btn.danger {
		color: var(--color-red);
		border-color: color-mix(in srgb, var(--color-red) 55%, var(--color-line));
	}
	.mini-btn.danger:hover {
		background: color-mix(in srgb, var(--color-red) 14%, #000);
	}

	/* Scène aperçu + dock tuile en bas */
	.stage-wrap {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		min-width: 0;
		min-height: 0;
	}
	.stage-bar {
		flex: 0 0 auto;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.7rem;
	}
	.page-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}
	.stage-canvas {
		flex: 1;
		min-height: 15rem;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		gap: 0.75rem;
		overflow: hidden;
	}
	.tile-dock {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding: 0.7rem 0.9rem;
		font-size: 0.72rem;
	}
	.dock-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 0.75rem;
		padding-bottom: 0.45rem;
		border-bottom: 1px solid var(--color-line-soft);
	}
	.dock-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
		gap: 0.5rem 0.75rem;
		align-items: end;
	}
	.dock-chk {
		min-height: 2rem;
	}
	.hw-bezel {
		position: relative;
		padding: 0.85rem 1.05rem 1.15rem;
		background: linear-gradient(180deg, #1b1b22 0%, #0f0f15 60%, #17171f 100%);
		border: 2px solid #30303e;
		box-shadow: 0 18px 48px rgb(0 0 0 / 0.85);
	}
	.hw-bezel::after {
		content: attr(data-hw);
		position: absolute;
		bottom: 0.2rem;
		right: 1rem;
		font-family: var(--font-mono);
		font-size: 0.58rem;
		letter-spacing: 0.14em;
		color: var(--color-label);
	}
	.hw-box {
		overflow: hidden;
		background: #000;
		border: 1px solid #000;
	}
	.hw-inner {
		transform-origin: top left;
	}
	.stage-hint {
		margin: 0;
		font-size: 0.7rem;
	}
	.stage-hint code {
		color: var(--sec);
	}
</style>
