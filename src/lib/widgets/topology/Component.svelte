<script>
	import { hostOfGuest } from '#lib/providers/graph.js';
	import { GLITCH_STEP_MS, glitchCard, glitchSection } from '#lib/fx/glitch.js';
	import { isHidden } from '#lib/fx/hidden.js';
	import { holdNodePick } from '#lib/fx/node-pick.js';
	import { t } from '#lib/i18n/t.js';
	import { getContext, onDestroy, tick } from 'svelte';
	import ExportMenu from '#lib/ui/ExportMenu.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { TOPOLOGY_DETECT } from '#lib/ui/panel-context.js';
	import { maskTopology } from '#lib/export/mask.js';
	import { saveExport, serializeSvgElement } from '#lib/export/svg-export.js';
	import { layoutPlan, planModel } from './blueprint.js';
	import Blueprint2D from './Blueprint2D.svelte';
	import PlanDrawing from './PlanDrawing.svelte';
	import { createScene, isStill } from './scene.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   onmark?: (field: 'unwatched' | 'switchedOff', ids: string[]) => Promise<string | null>,
	 *   picked?: string | null,
	 *   options?: { logos?: boolean },
	 *   nodePick?: ReturnType<typeof import('#lib/fx/node-pick.js').createNodePick>
	 * }}
	 */
	let { data, status, options = {}, onmark, picked = null, nodePick } = $props();

	const CYCLE_MS = 3500;
	const TOUCH_HOLD_MS = 30000;
	/** Le survol attend un peu : aller vers la fiche en traversant la scène ne change pas de cible. */
	const HOVER_MS = 160;
	/** @type {Record<string, { marks: string, label: string }>} */
	const IMPACTS = {
		critical: {
			marks: '▲▲▲',
			get label() {
				return t('CRITIQUE');
			}
		},
		warning: {
			marks: '▲▲△',
			get label() {
				return t('AVERTISSEMENT');
			}
		},
		info: { marks: '▲△△', label: 'INFO' }
	};

	const nodes = $derived(/** @type {any[]} */ (data?.nodes ?? []));
	const links = $derived(/** @type {any[]} */ (data?.links ?? []));
	const anomalies = $derived(nodes.filter((node) => node.state === 'down' && !node.unwatched));
	// La liste suit l'ordre de lecture : la bordure, l'hôte, les invités, le reste.
	const targets = $derived(
		[...nodes].sort((a, b) => Number(Boolean(a.guest)) - Number(Boolean(b.guest)))
	);

	let wanted = $state('');
	let ficheLeft = $state(false);
	/** Cible verrouillée par un clic, ici ou dans Flux : ni le survol ni le scanner n'y touchent. */
	const locked = $derived(picked && nodes.some((node) => node.id === picked) ? picked : null);
	/** Curseur, doigt ou clavier dans la carte : le scanner laisse faire. */
	let inside = $state(false);
	/** @type {HTMLElement | undefined} */
	let view = $state();
	const selected = $derived(
		nodes.find((node) => node.id === (locked ?? wanted)) ?? anomalies[0] ?? nodes[0]
	);

	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let hoverTimer;

	/** Un clic verrouille sa cible ; un clic sur la même, ou à côté, relâche. @param {string | null} id */
	function pick(id) {
		clearTimeout(hoverTimer);
		nodePick?.toggle(id === locked ? null : id);
		if (id) wanted = id;
		// Dans la carte, la fiche se pose sur le plan : du côté où la machine choisie n'est pas.
		const [at, all] = [stageEl?.querySelector(`[data-id="${CSS.escape(id ?? '')}"]`), stageEl].map(
			(el) => el?.getBoundingClientRect()
		);
		if (at && all) ficheLeft = at.x + at.width / 2 > all.x + all.width / 2;
	}
	/** @param {string | null} id */
	function hover(id) {
		clearTimeout(hoverTimer);
		if (locked) return;
		if (!id) {
			wanted = '';
			return;
		}
		hoverTimer = setTimeout(() => (wanted = id), HOVER_MS);
	}
	/** Un clic dans le vide : plus de verrou, ni de module isolé. */
	function release() {
		clearTimeout(hoverTimer);
		nodePick?.clear();
		wanted = '';
	}

	/** @type {SVGSVGElement | undefined} */
	let svg = $state();
	/** @type {ReturnType<typeof createScene> | undefined} */
	let scene;
	let zoom = $state(1);

	const MODE_STORAGE_KEY = 'preemdesk.topology.mode';
	const FS_BOOT_MS = 650;
	const FS_OFF_MS = 600;
	let viewMode = $state(/** @type {'3d' | '2d'} */ ('3d'));
	let showLan2d = $state(true);
	const model = $derived(data ? planModel(data) : null);
	/** Nœuds et conteneurs en panne (sans doublon), identiques en 3D ISO et en Plan 2D. */
	const downList = $derived(model?.stats.down ?? []);
	const downCount = $derived(downList.length);
	const downTitle = $derived(
		downCount
			? t('{n} en panne : {names}', {
					n: downCount,
					names: downList.map((item) => item.name).join(', ')
				})
			: undefined
	);
	/** Sélectionne la première machine en panne, ou l'hôte Docker d'un conteneur tombé. */
	function focusDown() {
		const target = anomalies[0]?.id ?? (model?.dockerHost || null);
		if (target) pick(target);
	}
	/** L'export en cours : ses données, masquées ou non, et le plan qu'il dessine. @type {{ data: any, plan: import('./blueprint.js').Plan | null } | null} */
	let exporting = $state(null);
	/** @type {SVGSVGElement | undefined} */
	let exportSvg = $state();
	let fullscreen = $state(false);
	let fsBooted = $state(false);
	let fsClosing = $state(false);
	let fsPlace = $state({ top: 0, bottom: 0, side: 0 });
	/** @type {HTMLElement | undefined} */
	let fsFrameEl = $state();
	/** @type {HTMLElement | undefined} */
	let stageEl = $state();
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let bootTimer;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let offTimer;
	/** @type {Animation | null} */
	let fsMotion = null;

	const animationsOn = () =>
		!document.querySelector('.desktop.still') &&
		!(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

	onDestroy(() => {
		clearTimeout(bootTimer);
		clearTimeout(offTimer);
		fsMotion?.cancel();
	});

	/** Mesure l'espace libre entre l'en-tête et le bandeau (comme ServiceFrame). */
	function measureFs() {
		const head = document.querySelector('.head')?.getBoundingClientRect();
		const ticker = document.querySelector('.ticker')?.getBoundingClientRect();
		if (!head || innerWidth <= 1180) {
			fsPlace = { top: 0, bottom: 0, side: 0 };
			return;
		}
		const low = head.top > innerHeight / 2;
		fsPlace = {
			top: Math.round((low ? (ticker?.bottom ?? 0) : head.bottom) + 8),
			bottom: Math.round(innerHeight - (low ? head.top : (ticker?.top ?? innerHeight)) + 8),
			side: Math.round(head.left)
		};
	}

	/**
	 * Monte la fenêtre plein écran dans `.desktop` (qui porte les variables du thème `--acc`, `--sec`, `--d3`, `--d4`)
	 * tout en échappant aux `transform` / `overflow` des cartes.
	 * @param {HTMLElement} node
	 */
	function portal(node) {
		const host = document.querySelector('.desktop') ?? document.body;
		host.appendChild(node);
		return {
			destroy() {
				node.remove();
			}
		};
	}

	$effect(() => {
		if (!fullscreen) return;
		measureFs();
		const onResize = () => measureFs();
		addEventListener('resize', onResize);
		return () => removeEventListener('resize', onResize);
	});

	$effect(() => {
		try {
			const saved = localStorage.getItem(MODE_STORAGE_KEY);
			if (saved === '2d' || saved === '3d') viewMode = saved;
		} catch {
			// Stockage indisponible : 3D par défaut.
		}
	});

	/**
	 * Change entre 3D ISO et PLAN 2D avec le glitch rouge/cyan signature de Preemdesk.
	 * @param {'3d' | '2d'} next
	 * @param {Element | null} [triggerEl]
	 */
	async function setViewMode(next, triggerEl = null) {
		if (next === viewMode) return;
		viewMode = next;
		try {
			localStorage.setItem(MODE_STORAGE_KEY, next);
		} catch {
			// Durera le temps de la page.
		}
		await tick();
		if (fullscreen && fsFrameEl) glitchSection(fsFrameEl);
		else glitchCard(triggerEl ?? view ?? null);
		const stage = stageEl;
		if (stage) setTimeout(() => glitchSection(stage), GLITCH_STEP_MS);
	}

	/**
	 * Ouvre le plein écran avec déploiement depuis l'origine + doubles portes blindées (comme ServiceFrame).
	 * @param {Element | null} [triggerEl]
	 */
	async function openFullscreen(triggerEl = null) {
		if (fullscreen && !fsClosing) return;
		clearTimeout(bootTimer);
		clearTimeout(offTimer);
		fsMotion?.cancel();
		fsMotion = null;
		const srcRect = (triggerEl ?? view)?.getBoundingClientRect();
		const animated = animationsOn();
		fsClosing = false;
		fsBooted = !animated;
		measureFs();
		fullscreen = true;
		await tick();
		if (!animated || !fsFrameEl) return;
		const box = fsFrameEl.getBoundingClientRect();
		const dx = srcRect
			? Math.round(srcRect.left + srcRect.width / 2 - (box.left + box.width / 2))
			: 0;
		const dy = srcRect
			? Math.round(srcRect.top + srcRect.height / 2 - (box.top + box.height / 2))
			: 0;
		fsMotion = fsFrameEl.animate(
			[
				{ transform: `translate(${dx}px, ${dy}px) scale(0.08, 0.05)`, opacity: 0.12 },
				{ transform: 'translate(0, 0) scale(1)', opacity: 1 }
			],
			{ duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
		);
		fsMotion.onfinish = () => (fsMotion = null);
		bootTimer = setTimeout(() => (fsBooted = true), FS_BOOT_MS);
	}

	/** Joue l'extinction tube cathodique avant fermeture définitive (comme ServiceFrame). */
	function closeFullscreen() {
		if (!fullscreen || fsClosing) return;
		if (!animationsOn()) {
			completeFsClose();
			return;
		}
		clearTimeout(bootTimer);
		fsMotion?.cancel();
		fsMotion = null;
		fsClosing = true;
		offTimer = setTimeout(completeFsClose, FS_OFF_MS);
	}

	function completeFsClose() {
		clearTimeout(bootTimer);
		clearTimeout(offTimer);
		offTimer = undefined;
		fsClosing = false;
		fsBooted = false;
		fullscreen = false;
	}

	/** @param {Element | null} [triggerEl] */
	function toggleFullscreen(triggerEl = null) {
		if (fullscreen) closeFullscreen();
		else openFullscreen(triggerEl);
	}

	/** La taille d'un export, quelle que soit celle de la carte. */
	const EXPORT_2D = { width: 2400, height: 1350 };
	const EXPORT_3D = { width: 1600, height: 1000 };
	/** @param {any} shown */
	function exportPlan(shown) {
		const at = (k = 1) =>
			layoutPlan(shown, {
				width: EXPORT_2D.width * k,
				height: EXPORT_2D.height * k,
				showLan: showLan2d
			});
		const plan = at();
		// Un très grand homelab élargit sa feuille plutôt que de réduire son texte.
		return plan && plan.namePx < 16 ? at(Math.min(1.7, 16 / plan.namePx)) : plan;
	}
	/**
	 * Exporte la vue choisie en SVG ou en PNG : redessinée à part, entière, sans le zoom ni la sélection de l'écran.
	 * @param {'svg' | 'png'} format
	 * @param {boolean} anonymized
	 */
	async function handleExport(format, anonymized) {
		const flat = viewMode === '2d';
		const shown = anonymized ? maskTopology(data) : data;
		exporting = { data: shown, plan: flat ? exportPlan(shown) : null };
		/** @type {ReturnType<typeof createScene> | undefined} */
		let drawn;
		try {
			await tick();
			if (!exportSvg) throw new Error(t('SVG absent'));
			if (!flat) {
				drawn = createScene(exportSvg, { onhover() {}, onpick() {}, onzoom() {} });
				// Les logos se posent d'après les noms : masqués, ils les trahiraient.
				drawn.update(shown.nodes, shown.links, options.logos && !anonymized);
				await new Promise((resolve) => setTimeout(resolve, 60));
			}
			const plan = exporting.plan;
			const out = serializeSvgElement(exportSvg, {
				title: `PREEMDESK // ${flat ? t('PLAN 2D') : t('TOPOLOGIE 3D')}`,
				anonymized,
				...(plan
					? {
							pad: 0,
							background: '#040508',
							box: { x: 0, y: 0, width: plan.width, height: plan.height },
							width: Math.round(plan.width / plan.f)
						}
					: {})
			});
			await saveExport(`preemdesk-topology-${flat ? '2d' : '3d'}`, format, out);
		} finally {
			drawn?.destroy();
			exporting = null;
		}
	}

	$effect(() => {
		if (viewMode !== '3d' || !svg) return;
		const created = createScene(svg, {
			onhover: hover,
			onpick: pick,
			onzoom: (next) => (zoom = next)
		});
		scene = created;
		return () => {
			created.destroy();
			scene = undefined;
		};
	});
	$effect(() => {
		if (svg) scene?.update(nodes, links, options.logos);
	});
	$effect(() => {
		if (selected) scene?.select(selected.id);
	});
	// Le module qu'on regarde vraiment (survol, doigt, clavier ou clic) : ses pistes seules. Le scanner,
	// qui passe seul de cible en cible, n'éteint rien.
	$effect(() => {
		scene?.isolate((inside && wanted) || locked ? (selected?.id ?? null) : null);
	});

	$effect(() => {
		if (!view) return;
		const element = view;
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let release;
		/** @param {PointerEvent} event */
		const enter = (event) => {
			clearTimeout(release);
			inside = true;
			// Un doigt ne « sort » jamais de la carte : la main revient au scanner après un moment.
			if (event.pointerType !== 'mouse') {
				release = setTimeout(() => (inside = false), TOUCH_HOLD_MS);
			}
		};
		/** @param {PointerEvent} event */
		const leave = (event) => {
			if (event.pointerType !== 'mouse') return;
			inside = false;
			if (!locked) {
				clearTimeout(hoverTimer);
				wanted = '';
			}
		};
		const focus = () => {
			queueMicrotask(() => {
				inside = true;
			});
		};
		const blur = () => {
			// focusout peut se déclencher pendant le démontage synchrone d'un bouton par Svelte 5 :
			// différer évite `state_unsafe_mutation`.
			queueMicrotask(() => {
				if (!element.isConnected || !element.contains(document.activeElement)) {
					inside = false;
				}
			});
		};
		element.addEventListener('pointerenter', enter);
		element.addEventListener('pointerdown', enter);
		element.addEventListener('pointerleave', leave);
		element.addEventListener('focusin', focus);
		element.addEventListener('focusout', blur);
		return () => {
			clearTimeout(release);
			clearTimeout(hoverTimer);
			element.removeEventListener('pointerenter', enter);
			element.removeEventListener('pointerdown', enter);
			element.removeEventListener('pointerleave', leave);
			element.removeEventListener('focusin', focus);
			element.removeEventListener('focusout', blur);
		};
	});

	// Le scanner passe de cible en cible tant que le curseur est ailleurs. Une panne le retient :
	// il ne parcourt plus que ce qui est tombé.
	$effect(() => {
		if (inside || locked || !nodes.length || !svg) return;
		const stage = svg;
		const timer = setInterval(() => {
			// Un desk caché n'a rien à scanner.
			if (isStill(stage) || document.hidden || isHidden(stage)) return;
			const round = anomalies.length ? anomalies : nodes;
			const at = round.findIndex((node) => node.id === selected?.id);
			wanted = round[(at + 1) % round.length].id;
		}, CYCLE_MS);
		return () => clearInterval(timer);
	});

	const down = $derived(selected?.state === 'down');
	/** Rien à mesurer sur une machine à l'arrêt, en panne ou éteinte. */
	const dark = $derived(down || selected?.state === 'off');
	const stateText = $derived(
		selected?.unwatched
			? t('NON SURVEILLÉ')
			: down
				? t('HORS LIGNE')
				: selected?.state === 'off'
					? t('ÉTEINT')
					: selected?.state === 'up'
						? t('EN LIGNE')
						: t('ÉTAT INCONNU')
	);

	/** L'écriture en cours, et ce qui l'a empêchée. */
	let watchBusy = $state(false);
	let watchError = $state('');
	/**
	 * Ajoute ou retire le nœud affiché d'une des deux listes du YAML.
	 * @param {'unwatched' | 'switchedOff'} field
	 */
	async function toggleMark(field) {
		if (!selected || !onmark) return;
		const ids = nodes.filter((node) => node[field]).map((node) => node.id);
		watchBusy = true;
		watchError =
			(await onmark(
				field,
				selected[field] ? ids.filter((id) => id !== selected.id) : [...ids, selected.id]
			)) ?? '';
		watchBusy = false;
	}
	const meters = $derived(
		selected
			? [
					{ label: 'CPU', value: selected.cpu },
					{ label: 'RAM', value: selected.ram },
					{ label: t('PLEIN'), value: selected.full }
				].filter((meter) => meter.value != null)
			: []
	);
	const infos = $derived(
		selected ? [selected.sub, selected.total].filter(Boolean).join(' · ') : ''
	);
	/** Hôte portant la cible si c'est un invité (cliquable dans la fiche DATA). */
	const hostNode = $derived.by(() => {
		if (!selected?.guest) return null;
		const hosts = nodes.filter((node) => node.kind === 'host');
		const own = hostOfGuest(selected);
		return (
			hosts.find((host) => host.id === own) ??
			hosts.find((host) => !host.id.includes('/')) ??
			hosts[0] ??
			null
		);
	});
	/** Invités portés par la cible si c'est un hôte (cliquables dans la fiche DATA). */
	const guestNodes = $derived.by(() => {
		if (selected?.kind !== 'host') return [];
		const hosts = nodes.filter((node) => node.kind === 'host');
		const first = hosts.find((host) => !host.id.includes('/')) ?? hosts[0];
		return nodes.filter((node) => {
			if (!node.guest) return false;
			const own = hostOfGuest(node);
			const plate = hosts.find((host) => host.id === own) ?? first;
			return plate?.id === selected.id;
		});
	});
	/** Pairs directement reliés à la cible (cliquables dans la fiche DATA). */
	const connectedNodes = $derived.by(() => {
		if (!selected) return [];
		const byId = new Map(nodes.map((node) => [node.id, node]));
		/** @type {Set<string>} */
		const ids = new Set();
		for (const link of links) {
			if (link.from === selected.id && link.to !== selected.id) ids.add(link.to);
			else if (link.to === selected.id && link.from !== selected.id) ids.add(link.from);
		}
		return [...ids].map((id) => byId.get(id)).filter((node) => node !== undefined);
	});

	/** Le corps de la fiche, sous ses boutons : trop long, il se condense (`tight`), puis défile. */
	/** @type {HTMLElement | undefined} */
	let ficheBody = $state();
	let ficheScrolls = $state(false);
	$effect(() => {
		if (!ficheBody) return;
		const body = ficheBody;
		// Ce que la fiche écrit : une autre cible, ou de nouvelles mesures.
		void [selected, guestNodes, connectedNodes, stateText, infos, meters, watchError];
		const fit = () => {
			const over = () => body.scrollHeight > body.clientHeight + 1;
			body.classList.remove('tight');
			if (over()) body.classList.add('tight');
			ficheScrolls = over();
		};
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(body);
		return () => observer.disconnect();
	});
	const shownId = $derived(selected?.id);
	$effect(() => {
		void shownId;
		ficheBody?.scrollTo(0, 0);
	});

	/** @type {{ enabled: boolean } | undefined} */
	const detection = getContext(TOPOLOGY_DETECT);
</script>

<!-- La carte bascule entre 3D ISO et Plan 2D ; l'export est à côté, ici comme en plein écran. -->
{#snippet tagAction()}
	<button
		type="button"
		class="cw-card-action"
		data-active={viewMode === '3d' ? '' : undefined}
		aria-pressed={viewMode === '3d'}
		onclick={(e) => setViewMode('3d', e.currentTarget)}>{t('3D ISO')}</button
	>
	<button
		type="button"
		class="cw-card-action"
		data-active={viewMode === '2d' ? '' : undefined}
		aria-pressed={viewMode === '2d'}
		onclick={(e) => setViewMode('2d', e.currentTarget)}>{t('PLAN 2D')}</button
	>
	{#if nodes.length}<ExportMenu onexport={handleExport} />{/if}
	{#if detection?.enabled}
		<button
			type="button"
			class="detect cw-card-action"
			popovertarget="edit-topology"
			title={t('Détecter la topologie')}
			aria-label={t(
				'Détecter la topologie : ce que les sources connaissent et que le YAML ne décrit pas encore'
			)}>{t('DÉTECTER')}</button
		>
	{/if}
{/snippet}

{#snippet sceneBody()}
	<!-- Un clic dans le vide relâche la cible ; au clavier, Échap. Glisser sur la scène la fait tourner. -->
	<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
	<div
		class="view"
		class:flat={viewMode === '2d'}
		class:card={viewMode === '2d' && !fullscreen}
		bind:this={view}
		use:holdNodePick={nodePick}
		onclick={(event) => {
			const target = /** @type {Element} */ (event.target);
			if (!target.closest('button, a, .node, .bp-node, aside')) release();
		}}
	>
		<div class="layout">
			<div class="targets font-mono">
				<h3>{t('CIBLES')}</h3>
				{#each targets as node (node.id)}
					<button
						type="button"
						class="target"
						class:down={node.state === 'down'}
						class:unwatched={node.unwatched}
						class:off={node.state === 'off'}
						class:locked={locked === node.id}
						aria-pressed={selected?.id === node.id}
						onclick={() => pick(node.id)}
					>
						<span class="dot" class:unknown={node.state === 'unknown' || node.state === 'off'}
						></span>
						<span class="min-w-0 [overflow-wrap:anywhere]">{node.name.toLowerCase()}</span>
					</button>
				{/each}
			</div>

			<div class="stage" class:stage-2d={viewMode === '2d'} bind:this={stageEl}>
				{#if viewMode === '2d'}
					<Blueprint2D
						bind:showLan={showLan2d}
						{data}
						isolatedId={wanted || locked ? (selected?.id ?? null) : null}
						lockedId={locked}
						{fullscreen}
						ontogglefullscreen={(e) =>
							toggleFullscreen(/** @type {Element | null} */ (e?.currentTarget ?? null))}
						onhover={hover}
						onpick={pick}
						onrelease={release}
					/>
				{:else}
					<svg bind:this={svg} aria-hidden="true"></svg>
					<div class="stage-controls">
						<span class="orbit-hint font-mono" aria-hidden="true"
							>{t('Clic gauche ou droit glissé : pivoter 3D')}</span
						>
						<div class="zoom-bar font-mono" role="group" aria-label={t('Zoom avant')}>
							<button
								type="button"
								class="zoom-btn"
								disabled={zoom <= 0.72}
								title={t('Zoom arrière')}
								aria-label={t('Zoom arrière')}
								onclick={() => scene?.zoomBy(-1)}
							>
								<svg viewBox="0 0 24 24" aria-hidden="true">
									<circle cx="11" cy="11" r="7" />
									<path d="M20 20l-4.2-4.2M8 11h6" />
								</svg>
							</button>
							{#if Math.abs(zoom - 1) > 0.01}
								<button
									type="button"
									class="zoom-reset"
									title={t('Réinitialiser le zoom')}
									aria-label={t('Réinitialiser le zoom')}
									onclick={() => scene?.resetZoom()}>{Math.round(zoom * 100)}%</button
								>
							{/if}
							<button
								type="button"
								class="zoom-btn"
								disabled={zoom >= 1.65}
								title={t('Zoom avant')}
								aria-label={t('Zoom avant')}
								onclick={() => scene?.zoomBy(1)}
							>
								<svg viewBox="0 0 24 24" aria-hidden="true">
									<circle cx="11" cy="11" r="7" />
									<path d="M20 20l-4.2-4.2M11 8v6M8 11h6" />
								</svg>
							</button>
							<button
								type="button"
								class="zoom-btn"
								aria-pressed={fullscreen}
								title={fullscreen ? t('Fermer (Échap)') : t('Ouvrir en plein écran')}
								aria-label={fullscreen
									? t('Fermer (Échap)')
									: t('Ouvrir la topologie en plein écran')}
								onclick={(e) => toggleFullscreen(e.currentTarget)}
							>
								<svg viewBox="0 0 24 24" aria-hidden="true">
									<path
										d={fullscreen
											? 'M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3'
											: 'M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3'}
									/>
								</svg>
							</button>
						</div>
					</div>
				{/if}
			</div>

			{#if selected}
				<aside
					class="data font-mono"
					class:alert={down}
					class:left={ficheLeft}
					class:away={!locked}
					aria-label={t('Fiche de {name}', { name: selected.name })}
				>
					<span class="data-tab">DATA</span>
					<div class="fiche-tools">
						<button
							type="button"
							class="tool"
							aria-pressed={locked === selected.id}
							title={locked === selected.id ? t('Relâcher la fiche') : t('Verrouiller la fiche')}
							aria-label={locked === selected.id
								? t('Relâcher la fiche de {name}', { name: selected.name })
								: t('Verrouiller la fiche de {name}', { name: selected.name })}
							onclick={() => pick(selected.id)}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true">
								<rect x="5" y="11" width="14" height="10" />
								<path
									d={locked === selected.id ? 'M8 11V7a4 4 0 0 1 8 0v4' : 'M8 11V7a4 4 0 0 1 7.5-2'}
								/>
							</svg>
						</button>
						{#if onmark && (down || selected.switchedOff) && !selected.unwatched}
							<button
								type="button"
								class="tool"
								aria-pressed={selected.switchedOff}
								disabled={watchBusy}
								title={selected.switchedOff ? t('Ne plus déclarer éteint') : t('Déclarer éteint')}
								aria-label={selected.switchedOff
									? t('Ne plus déclarer éteint {name}', { name: selected.name })
									: t('Déclarer éteint {name}', { name: selected.name })}
								onclick={() => toggleMark('switchedOff')}
							>
								<svg viewBox="0 0 24 24" aria-hidden="true">
									<path d="M12 3v9M6.5 7a8 8 0 1 0 11 0" />
								</svg>
							</button>
						{/if}
						{#if onmark}
							<button
								type="button"
								class="tool"
								aria-pressed={selected.unwatched}
								disabled={watchBusy}
								title={selected.unwatched ? t('Surveiller à nouveau') : t('Arrêter de surveiller')}
								aria-label={selected.unwatched
									? t('Surveiller à nouveau {name}', { name: selected.name })
									: t('Arrêter de surveiller {name}', { name: selected.name })}
								onclick={() => toggleMark('unwatched')}
							>
								<svg viewBox="0 0 24 24" aria-hidden="true">
									<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z" />
									<circle cx="12" cy="12" r="3" />
									{#if selected.unwatched}<path d="M4 4l16 16" />{/if}
								</svg>
							</button>
						{/if}
					</div>
					{#if watchError}<p class="watch-error" role="alert">{watchError}</p>{/if}
					<!-- Au clavier, un corps qui défile se parcourt aux flèches. -->
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<div class="data-body" bind:this={ficheBody} tabindex={ficheScrolls ? 0 : undefined}>
						<div>
							<small>{t('RÉSULTAT DU SCAN')}</small>
							<div class="who">{selected.name.toUpperCase()}</div>
						</div>
						<div class="extra">
							<small>{t('RÔLE')}</small>
							<div class="val">{selected.role}</div>
						</div>
						<div>
							<small>{t('ÉTAT')}</small>
							<div class="val" class:ok={selected.state === 'up'} class:bad={down}>
								{stateText}{selected.ip ? ` · ${selected.ip}` : ''}
							</div>
						</div>
						{#if meters.length}
							<hr class="extra" />
							{#each meters as meter (meter.label)}
								<div class="meter extra">
									<span>{meter.label}</span>
									<div class="bar"><i style="width:{dark ? 0 : meter.value}%"></i></div>
									<b>{dark ? '—' : `${meter.value} %`}</b>
								</div>
							{/each}
						{/if}
						{#if infos && !dark}
							<div class="extra">
								<small>{t('INFOS')}</small>
								<div class="val">{infos}</div>
							</div>
						{/if}
						{#if selected.services}
							<div class="extra">
								<small>SERVICES</small>
								<div class="val">{selected.services}</div>
							</div>
						{/if}
						{#if selected.impact && IMPACTS[selected.impact]}
							<div>
								<small>{t('SI ÇA TOMBE')}</small>
								<div class="impact">
									{IMPACTS[selected.impact].marks}
									{IMPACTS[selected.impact].label}
								</div>
							</div>
						{/if}
						{#if hostNode}
							<hr class="extra" />
							<div class="extra">
								<small>{t('HÔTE')}</small>
								<button type="button" class="fiche-link" onclick={() => pick(hostNode.id)}
									>{hostNode.name.toUpperCase()}</button
								>
							</div>
						{/if}
						{#if guestNodes.length}
							<hr class="extra" />
							<div class="extra">
								<small>{t('INVITÉS')} ({guestNodes.length})</small>
								<div class="fiche-chips">
									{#each guestNodes as guest (guest.id)}
										<button type="button" class="fiche-chip" onclick={() => pick(guest.id)}
											>{guest.name.toUpperCase()}</button
										>
									{/each}
								</div>
							</div>
						{/if}
						{#if connectedNodes.length}
							<hr class="extra" />
							<div class="extra">
								<small>{t('CONNEXIONS')} ({connectedNodes.length})</small>
								<div class="fiche-chips">
									{#each connectedNodes as peer (peer.id)}
										<button type="button" class="fiche-chip peer" onclick={() => pick(peer.id)}
											>{peer.name.toUpperCase()}</button
										>
									{/each}
								</div>
							</div>
						{/if}
					</div>
				</aside>
			{/if}
		</div>
	</div>
{/snippet}

<svelte:window
	onkeydown={(e) => {
		if (fullscreen && e.key === 'Escape') {
			e.preventDefault();
			closeFullscreen();
		}
	}}
/>

{#snippet anomalyStatus(/** @type {boolean} */ showDetected)}
	{#if downCount}
		<span class="alarm-wrap">
			<button type="button" class="alarm-btn" aria-label={downTitle} onclick={focusDown}>
				<span class="alarm-text"
					>{t({ one: '{n} ANOMALIE', other: '{n} ANOMALIES' }, { n: downCount })}</span
				>
			</button>
			<span class="alarm-tip" role="tooltip">{downTitle}</span>
		</span>
	{:else}
		{t({ one: '{n} NŒUD · NOMINAL', other: '{n} NŒUDS · NOMINAL' }, { n: nodes.length })}
	{/if}
	{#if showDetected && data.detected}· {t('DÉTECTÉ')}{/if}
{/snippet}

<Panel tag={t('TOPOLOGIE//HOMELAB')} {status} hasData={!!data} {tagAction}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem]" class:alarm={downCount} class:text-label={!downCount}>
			{@render anomalyStatus(true)}
		</span>
	{/snippet}

	{#if !nodes.length}
		<p class="m-0 py-2 font-mono text-data text-label">
			{t(
				'Rien à dessiner : aucune source ne décrit encore ton réseau. Ajoute Proxmox à ta config, ou déclare'
			)}
			<code>topology.nodes</code>.
		</p>
	{:else if !fullscreen}
		{@render sceneBody()}
	{:else}
		<div class="fs-placeholder font-mono">
			<span>{t('Affichée en plein écran')}</span>
			<button type="button" class="cw-card-action" onclick={closeFullscreen}
				>{t('REVENIR ICI')}</button
			>
		</div>
	{/if}
</Panel>

{#if exporting}
	<!-- Hors de l'écran, mais dans `.desktop` : l'export y prend les couleurs du thème. -->
	<div
		use:portal
		class="export-sheet"
		aria-hidden="true"
		inert
		style:width="{EXPORT_3D.width}px"
		style:height="{EXPORT_3D.height}px"
	>
		<div class="stage">
			{#if exporting.plan}
				<PlanDrawing bind:svgEl={exportSvg} plan={exporting.plan} />
			{:else}
				<svg bind:this={exportSvg}></svg>
			{/if}
		</div>
	</div>
{/if}

{#if fullscreen && nodes.length}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<div
		use:portal
		class="fs-backdrop"
		class:closing={fsClosing}
		style:--top="{fsPlace.top}px"
		style:--bottom="{fsPlace.bottom}px"
		style:--side="{fsPlace.side}px"
		role="dialog"
		tabindex="-1"
		aria-modal="true"
		aria-label={t('Topologie en plein écran')}
		onclick={(event) => {
			if (event.target === event.currentTarget && !fsClosing) closeFullscreen();
		}}
	>
		<div
			bind:this={fsFrameEl}
			class="fs-frame"
			class:full={!fsPlace.top && !fsPlace.side}
			class:closing={fsClosing}
			onanimationend={(event) => {
				if (event.target === fsFrameEl && event.animationName.endsWith('fs-off')) completeFsClose();
			}}
		>
			<header class="fs-head">
				<span class="fs-tag">{t('TOPOLOGIE//HOMELAB')}</span>
				<div class="fs-tabs">
					<button
						type="button"
						class="cw-card-action"
						data-active={viewMode === '3d' ? '' : undefined}
						aria-pressed={viewMode === '3d'}
						onclick={(e) => setViewMode('3d', e.currentTarget)}>{t('3D ISO')}</button
					>
					<button
						type="button"
						class="cw-card-action"
						data-active={viewMode === '2d' ? '' : undefined}
						aria-pressed={viewMode === '2d'}
						onclick={(e) => setViewMode('2d', e.currentTarget)}>{t('PLAN 2D')}</button
					>
					<ExportMenu onexport={handleExport} />
				</div>
				<span class="fs-aside font-mono" class:alarm={downCount}>
					{@render anomalyStatus(false)}
				</span>
				<button
					type="button"
					class="fs-close font-mono"
					title={t('Fermer (Échap)')}
					onclick={closeFullscreen}
				>
					{t('FERMER')} <span aria-hidden="true">✕</span>
				</button>
			</header>
			<div class="fs-body">
				{#if !fsBooted && !fsClosing}
					<div class="fs-deploy" aria-hidden="true">
						<span class="fs-door top"></span>
						<span class="fs-door bottom"></span>
						<span class="fs-corner tl"></span>
						<span class="fs-corner tr"></span>
						<span class="fs-corner bl"></span>
						<span class="fs-corner br"></span>
					</div>
				{/if}
				{#if fsClosing}
					<div class="fs-beam" aria-hidden="true"></div>
				{/if}
				{@render sceneBody()}
			</div>
		</div>
	</div>
{/if}

<style>
	/* Comme le triangle du choix de source : visible au survol de la carte, au clavier, ou au doigt. */
	.detect {
		opacity: 0;
		transition: opacity 0.15s;
	}
	:global(.cw-panel:hover) .detect,
	:global(.cw-panel:focus-within) .detect {
		opacity: 1;
	}
	@media (hover: none) {
		.detect {
			opacity: 1;
		}
	}
	.export-sheet {
		position: fixed;
		top: 0;
		left: -20000px;
		display: flex;
	}
	.alarm {
		color: var(--color-red);
	}
	.alarm-wrap {
		position: relative;
		display: inline-flex;
		align-items: center;
	}
	.alarm-btn {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
		min-width: 44px;
		min-height: 44px;
		margin-block: -14px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--color-red);
		font: inherit;
		cursor: pointer;
	}
	.alarm-text {
		text-decoration: underline dotted color-mix(in srgb, var(--color-red) 60%, transparent);
		text-underline-offset: 2px;
	}
	.alarm-btn:focus-visible {
		outline: none;
	}
	.alarm-btn:focus-visible .alarm-text {
		outline: 2px solid var(--color-bright);
		outline-offset: 2px;
	}
	.alarm-tip {
		position: absolute;
		top: calc(100% + 0.35rem);
		right: 0;
		z-index: 15;
		width: max-content;
		max-width: 22rem;
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--color-red);
		background: #05050a;
		color: var(--color-bright);
		font-size: 0.68rem;
		line-height: 1.35;
		white-space: normal;
		text-align: left;
		pointer-events: none;
		opacity: 0;
		visibility: hidden;
		transition: opacity 0.14s ease;
	}
	.alarm-wrap:hover .alarm-tip,
	.alarm-wrap:focus-within .alarm-tip {
		opacity: 1;
		visibility: visible;
	}
	@media (prefers-reduced-motion: reduce) {
		.alarm-tip {
			transition: none;
		}
	}
	:global(.still) .alarm-tip {
		transition: none;
	}
	.view {
		position: relative;
		flex: 1;
		min-height: 18rem;
		display: flex;
		container-type: inline-size;
	}
	/* Le plan se simplifie avec la place : une petite carte n'a pas à déborder. */
	.view.flat {
		min-height: 0;
	}
	.layout {
		flex: 1;
		min-width: 0;
		display: flex;
		gap: 0.8rem;
	}
	.targets {
		flex: none;
		width: 10.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		overflow-y: auto;
		font-size: 0.68rem;
	}
	.targets h3 {
		margin: 0 0 0.25rem;
		color: var(--color-label);
		font-size: 0.62rem;
		font-weight: 400;
		letter-spacing: 0.16em;
	}
	.target {
		flex: none;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-height: max(1.65rem, 24px);
		padding: 0 0.45rem;
		border: 1px solid transparent;
		background: rgb(255 255 255 / 0.03);
		color: var(--color-bright);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	@media (pointer: coarse) {
		.target {
			min-height: 44px;
		}
	}
	.target .dot {
		flex: none;
		width: 0.4rem;
		height: 0.4rem;
		background: var(--color-green);
	}
	.target .dot.unknown {
		background: var(--color-label);
	}
	.target.down {
		color: var(--color-red);
	}
	.target.down .dot {
		background: var(--color-red);
	}
	.target[aria-pressed='true'] {
		border-color: var(--acc);
		background: color-mix(in srgb, var(--acc) 16%, #000);
		color: #fff;
		font-weight: 700;
	}

	.stage {
		position: relative;
		flex: 1;
		min-width: 0;
		overflow: hidden;
		cursor: grab;
		/* Tourner la scène à la souris ne sélectionne pas les noms des blocs. */
		user-select: none;
	}
	.stage.stage-2d {
		display: flex;
		flex-direction: column;
		cursor: default;
	}
	.stage:global(.grabbed) {
		cursor: grabbing;
	}
	.stage-controls {
		position: absolute;
		right: 0.45rem;
		bottom: 0.35rem;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		z-index: 2;
	}
	.orbit-hint {
		padding: 0.16rem 0.42rem;
		background: rgb(5 6 10 / 0.72);
		border: 1px solid var(--color-line-soft);
		color: var(--color-label);
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		pointer-events: none;
	}
	.zoom-bar {
		display: inline-flex;
		align-items: center;
		background: rgb(5 6 10 / 0.82);
		border: 1px solid var(--color-line);
	}
	.zoom-btn,
	.zoom-reset {
		display: grid;
		place-items: center;
		min-width: 1.65rem;
		height: 1.55rem;
		padding: 0 0.25rem;
		border: 0;
		background: transparent;
		color: var(--color-ink);
		font-size: 0.62rem;
		letter-spacing: 0.04em;
		cursor: pointer;
		transition:
			color 0.12s,
			background-color 0.12s;
	}
	.zoom-btn + .zoom-btn,
	.zoom-btn + .zoom-reset,
	.zoom-reset + .zoom-btn {
		border-left: 1px solid var(--color-line-soft);
	}
	.zoom-btn:hover:not(:disabled),
	.zoom-reset:hover {
		background: rgb(255 255 255 / 0.08);
		color: var(--acc);
	}
	.zoom-btn:disabled {
		opacity: 0.32;
		cursor: default;
	}
	.zoom-btn svg {
		width: 0.85rem;
		height: 0.85rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.zoom-reset {
		color: var(--acc);
		padding: 0 0.35rem;
	}
	@media (pointer: coarse) {
		.orbit-hint {
			display: none;
		}
		.zoom-btn,
		.zoom-reset {
			min-width: 44px;
			height: 44px;
		}
	}
	.stage > svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.stage :global(.grid-line) {
		fill: none;
		stroke: rgb(255 255 255 / 0.055);
	}
	.stage :global(.zone-poly) {
		fill: var(--c);
		fill-opacity: 0.024;
		stroke: var(--c);
		stroke-opacity: 0.24;
		stroke-width: 0.9;
		stroke-dasharray: 5 4;
		pointer-events: none;
	}
	.stage :global(.zone-title) {
		font-family: var(--font-mono);
		font-size: 8.5px;
		font-weight: 700;
		letter-spacing: 0.14em;
		fill: var(--c);
		fill-opacity: 0.62;
		pointer-events: none;
	}
	.stage :global(.node polygon) {
		stroke: var(--c);
		stroke-width: 1;
		stroke-linejoin: round;
		transition: fill 0.2s;
	}
	.stage :global(.node.is-plate polygon) {
		stroke-width: 1.15;
	}
	.stage :global(.node polygon.shadow) {
		fill: var(--c);
		fill-opacity: 0.11;
		stroke: none;
		filter: url(#topo-soft-glow);
		pointer-events: none;
	}
	.stage :global(.node.is-plate polygon.shadow) {
		fill-opacity: 0.07;
	}
	.stage :global(.top) {
		fill: color-mix(in srgb, var(--c) 26%, #07080e);
	}
	.stage :global(.node.is-plate .top) {
		fill: color-mix(in srgb, var(--c) 14%, #090a0f);
	}
	.stage :global(.side) {
		fill: color-mix(in srgb, var(--c) 14%, #07080e);
	}
	.stage :global(.side.shade) {
		fill: color-mix(in srgb, var(--c) 7%, #06070c);
	}
	.stage :global(.rim) {
		fill: none;
		stroke: #fff;
		stroke-opacity: 0.22;
		stroke-width: 0.9;
		pointer-events: none;
	}
	.stage :global(.node.selected .rim) {
		stroke-opacity: 0.72;
	}
	.stage :global(.node.selected .top) {
		fill: color-mix(in srgb, var(--c) 46%, #07080e);
	}
	.stage :global(.node.selected .side) {
		fill: color-mix(in srgb, var(--c) 24%, #07080e);
	}
	.stage :global(.node.selected polygon:not(.shadow):not(.level):not(.nas-bay)) {
		stroke: #fff;
		stroke-width: 1.45;
	}
	.stage :global(.node polygon.level) {
		fill: var(--c);
		stroke: none;
		opacity: 0.88;
		pointer-events: none;
	}
	.stage :global(.blade-slot) {
		stroke: var(--c);
		stroke-opacity: 0.36;
		stroke-width: 1.1;
		pointer-events: none;
	}
	.stage :global(.node polygon.nas-bay) {
		fill: var(--c);
		fill-opacity: 0.14;
		stroke: var(--c);
		stroke-opacity: 0.65;
		stroke-width: 0.65;
		pointer-events: none;
	}
	.stage :global(.node polygon.nas-bay.lit) {
		fill-opacity: 0.45;
	}
	.stage :global(.net-ring) {
		fill: none;
		stroke: var(--c);
		stroke-opacity: 0.75;
		stroke-width: 1.1;
		pointer-events: none;
	}
	.stage :global(.net-dot) {
		fill: var(--c);
		pointer-events: none;
	}
	.stage :global(.node.is-down) {
		--c: var(--color-red) !important;
	}
	/* Gris : éteint. Gris et transparent : on ne le surveille plus. */
	.stage :global(.node.is-off),
	.stage :global(.node.is-unwatched) {
		--c: var(--color-label) !important;
	}
	.stage :global(.node.is-unwatched) {
		opacity: 0.45;
	}
	.stage :global(.node.is-down .top),
	.stage :global(.node.is-down .side) {
		animation: alarm 1.2s steps(2) infinite;
	}
	@keyframes alarm {
		50% {
			opacity: 0.45;
		}
	}
	/* Une piste de circuit imprimé : cœur net + impulsion animée subtile. */
	.stage :global(.link) {
		fill: none;
		stroke: var(--c);
		stroke-width: 1.65;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-opacity: 0.72;
	}
	.stage :global(.link-pulse) {
		fill: none;
		stroke: #fff;
		stroke-width: 1.35;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-opacity: 0.55;
		stroke-dasharray: 5 21;
		animation: topo-pulse 2.2s linear infinite;
		pointer-events: none;
	}
	.stage :global(.link-pulse.off) {
		display: none;
	}
	:global(.still) .stage :global(.link-pulse) {
		display: none;
	}
	@keyframes topo-pulse {
		from {
			stroke-dashoffset: 52;
		}
		to {
			stroke-dashoffset: 0;
		}
	}
	/* Une pastille à chaque bout, au pied du bloc. */
	.stage :global(.pad) {
		fill: #05050a;
		stroke: var(--c);
		stroke-width: 1.3;
	}
	.stage :global(.trace),
	.stage :global(.node),
	.stage :global(.label-box) {
		transition: opacity 0.2s;
	}
	.stage :global(.trace.dim),
	.stage :global(.node.dim),
	.stage :global(.label-box.dim) {
		opacity: 0.16;
	}
	@media (prefers-reduced-motion: reduce) {
		.stage :global(.trace),
		.stage :global(.node),
		.stage :global(.label-box) {
			transition: none;
		}
		.stage :global(.link-pulse) {
			display: none;
		}
	}
	.stage :global(.link.off) {
		stroke: var(--color-red);
		stroke-dasharray: 4 6;
		stroke-opacity: 0.9;
	}
	/* Cartouches d'étiquettes sombres + trait de rappel pour une lisibilité chirurgicale. */
	.stage :global(.label-box) {
		pointer-events: none;
	}
	.stage :global(.label-pin) {
		stroke: var(--c);
		stroke-opacity: 0.45;
		stroke-width: 0.85;
	}
	.stage :global(.label-bg) {
		fill: rgb(7 8 13 / 0.9);
		stroke: var(--c);
		stroke-opacity: 0.5;
		stroke-width: 0.8;
	}
	.stage :global(.label-box.is-plate .label-bg) {
		stroke-opacity: 0.78;
	}
	.stage :global(.label-box.sel .label-bg) {
		stroke: #fff;
		stroke-opacity: 0.95;
		stroke-width: 1.1;
	}
	.stage :global(.label) {
		font-family: var(--font-mono);
		font-size: max(9px, 0.5625rem);
		font-weight: 700;
		letter-spacing: 0.05em;
		fill: var(--color-bright);
		text-anchor: middle;
		pointer-events: none;
	}
	.stage :global(.label-box.is-plate .label) {
		fill: var(--c);
	}
	.stage :global(.label.down) {
		fill: var(--color-red);
	}
	.stage :global(.label.sel) {
		fill: #fff;
	}
	/* Le logo du bloc visé, et le faisceau qui le projette. */
	.stage :global(.hologram) {
		pointer-events: none;
	}
	.stage :global(.hologram polygon) {
		fill: var(--c);
		fill-opacity: 0.18;
	}
	.stage :global(.reticle) {
		fill: none;
		stroke: #fff;
		stroke-width: 1.1;
		pointer-events: none;
		filter: var(
			--no-glow,
			drop-shadow(
				0 0 calc(2px * var(--glow))
					color-mix(in srgb, var(--acc) min(100%, 100% * var(--glow)), transparent)
			)
		);
	}
	.stage :global(.reticle.alert) {
		stroke: var(--color-red);
		filter: var(
			--no-glow,
			drop-shadow(
				0 0 calc(3px * var(--glow))
					color-mix(in srgb, var(--color-red) min(100%, 100% * var(--glow)), transparent)
			)
		);
	}
	.stage :global(.reticle .spin) {
		animation: spin 7s linear infinite;
		transform-box: fill-box;
		transform-origin: center;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.stage :global(.leader) {
		fill: none;
		stroke: var(--acc);
		stroke-opacity: 0.7;
		stroke-dasharray: 2 3;
		pointer-events: none;
	}
	.stage :global(.leader.alert) {
		stroke: var(--color-red);
	}

	.fiche-tools {
		position: absolute;
		top: 0.25rem;
		right: 0.35rem;
		z-index: 1;
		display: flex;
		gap: 0.1rem;
	}
	/* Pas de cadre : l'icône est le bouton. Sur une fiche en alerte, elle reste bien lisible. */
	.tool {
		display: grid;
		place-items: center;
		width: max(2.1rem, 24px);
		height: max(2.1rem, 24px);
		color: var(--color-bright);
		transition: color 0.12s;
	}
	.tool:hover:not(:disabled),
	.tool:focus-visible {
		color: var(--acc);
	}
	.tool:focus-visible {
		outline: 1px solid var(--color-bright);
	}
	.tool[aria-pressed='true'] {
		color: var(--acc);
	}
	.tool:disabled {
		opacity: 0.5;
	}
	.tool svg {
		width: var(--icon);
		height: var(--icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	@media (pointer: coarse) {
		.tool {
			width: 44px;
			height: 44px;
		}
	}
	.watch-error {
		margin: 0;
		color: var(--color-bright);
		font-size: 0.68rem;
	}
	.target.off {
		color: var(--color-label);
	}
	.target.unwatched {
		color: var(--color-label);
		opacity: 0.5;
	}
	.target.locked {
		box-shadow: inset 2px 0 0 var(--acc);
	}
	.data {
		position: relative;
		flex: none;
		width: 15.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.5rem 0.7rem;
		/* Le liseré est dessiné à l'intérieur, derrière un bord transparent : penchée en 3D, la fiche
		   peut perdre sa dernière colonne de pixels, et avec elle son bord droit. */
		border: 1px solid transparent;
		background: linear-gradient(170deg, color-mix(in srgb, var(--acc) 14%, #05050a), #05050a 60%)
			padding-box;
		box-shadow: inset 0 0 0 1px var(--line);
		--line: color-mix(in srgb, var(--acc) 55%, transparent);
		font-size: 0.7rem;
		overflow: hidden;
		transform: perspective(70rem) rotateY(-7deg);
		transform-origin: right center;
	}
	.data-body {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		/* La barre de défilement se loge dans la marge de la fiche. */
		margin-right: -0.7rem;
		padding-right: 0.7rem;
		overflow: hidden auto;
		overflow-wrap: anywhere;
	}
	.data-body > :global(*) {
		flex: none;
	}
	.data-body:focus-visible {
		outline: 1px solid var(--color-bright);
		outline-offset: -1px;
	}
	/* Trop de contenu : chaque libellé court passe devant sa valeur, les pastilles se serrent. */
	.data-body:global(.tight) {
		gap: 0.2rem;
	}
	.data-body:global(.tight) > div:has(> small + .val, > small + .impact, > small + .fiche-link) {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
	}
	.data-body:global(.tight) small {
		flex: none;
	}
	.data-body:global(.tight) .fiche-chips {
		gap: 0.15rem;
		margin-top: 0.1rem;
	}
	.data-body:global(.tight) .fiche-chip {
		padding-inline: 0.2rem;
		letter-spacing: 0;
	}
	.data.alert {
		--line: var(--color-red);
		background: linear-gradient(170deg, rgb(255 26 26 / 0.22), #05050a 60%) padding-box;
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
	.alert .data-tab {
		background: var(--color-red);
	}
	.data small {
		display: block;
		color: var(--acc);
		font-size: 0.6rem;
		letter-spacing: 0.14em;
	}
	.alert small {
		color: #ff7a7a;
	}
	.who {
		color: #fff;
		font-size: 1.15rem;
		font-weight: 700;
		line-height: 1.15;
	}
	.val {
		color: var(--color-bright);
	}
	.val.ok {
		color: var(--color-green);
	}
	.val.bad,
	.alert .impact {
		color: var(--color-red);
	}
	.data hr {
		width: 100%;
		margin: 0;
		border: 0;
		border-top: 1px solid color-mix(in srgb, var(--acc) 35%, transparent);
	}
	.meter {
		display: grid;
		grid-template-columns: 2.6rem 1fr 2.6rem;
		align-items: center;
		gap: 0.4rem;
		color: var(--color-label);
	}
	.meter b {
		color: var(--color-bright);
		font-weight: 400;
		text-align: right;
	}
	.bar {
		height: 0.24rem;
		background: rgb(255 255 255 / 0.1);
	}
	.bar i {
		display: block;
		height: 100%;
		background: var(--sec);
		box-shadow: var(
			--no-glow,
			0 0 calc(0.4rem * var(--glow))
				color-mix(in srgb, var(--sec) min(100%, 100% * var(--glow)), transparent)
		);
	}
	.impact {
		color: var(--acc);
		letter-spacing: 0.06em;
	}
	.fiche-link {
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--acc);
		font: inherit;
		font-weight: 700;
		text-align: left;
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
	}
	.fiche-link:hover {
		color: #fff;
	}
	.fiche-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin-top: 0.2rem;
	}
	.fiche-chip {
		padding: 0.14rem 0.35rem;
		border: 1px solid rgb(255 255 255 / 0.14);
		background: rgb(255 255 255 / 0.04);
		color: var(--color-bright);
		font: inherit;
		font-size: 0.62rem;
		letter-spacing: 0.05em;
		text-align: left;
		cursor: pointer;
		transition:
			border-color 0.12s,
			color 0.12s;
	}
	.fiche-chip:hover {
		border-color: var(--acc);
		color: #fff;
	}
	.fiche-chip.peer:hover {
		border-color: var(--sec);
	}

	/* Carte moyenne : la liste part, la scène et la fiche se partagent la largeur. */
	@container (max-width: 56rem) {
		.targets {
			display: none;
		}
	}
	/* Téléphone : tout s'empile. La scène d'abord, plus haute ; la liste revient en bande de cibles à
	   faire défiler du doigt, plus sûre que viser un petit bloc ; puis la fiche entière, à plat. */
	@container (max-width: 34rem) {
		.layout {
			flex-direction: column;
			gap: 0.6rem;
		}
		.stage {
			flex: 1 0 auto;
			min-height: 15rem;
		}
		.stage.stage-2d {
			min-height: 100%;
		}
		/* Elle barrerait tout le bas d'une scène étroite, sur le titre de sa zone. */
		.orbit-hint {
			display: none;
		}
		.targets {
			order: 1;
			display: flex;
			width: auto;
			flex-direction: row;
			gap: 0.3rem;
			overflow-x: auto;
			overflow-y: hidden;
			padding-bottom: 0.2rem;
		}
		.targets h3 {
			display: none;
		}
		.data {
			order: 2;
			width: 100%;
			transform: none;
		}
	}

	/* Le plan prend toute la carte. La fiche s'y pose au clic sur une machine, et repart avec le choix. */
	.view.card .targets,
	.view.card .data.away {
		display: none;
	}
	.view.card .data {
		position: absolute;
		inset: 0 0 0 auto;
		z-index: 4;
		width: min(15.5rem, 100%);
		transform: none;
	}
	.view.card .data.left {
		inset: 0 auto 0 0;
	}

	/* La page défile là où les cartes s'empilent : le plan y prend la hauteur que son texte demande. */
	@media (max-width: 1180px) {
		.stage.stage-2d {
			min-height: 32rem;
		}
		/* Une disposition à la taille de l'écran garde ses cases : la carte ne grandit pas. */
		:global(.plateau-cell) .stage.stage-2d {
			min-height: 100%;
		}
	}

	.fs-placeholder {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		color: var(--color-label);
		font-size: 0.75rem;
	}
	.fs-backdrop {
		position: fixed;
		inset: 0;
		z-index: 36;
		background: linear-gradient(
			to bottom,
			transparent var(--top, 0),
			rgb(0 0 0 / 0.72) var(--top, 0),
			rgb(0 0 0 / 0.72) calc(100% - var(--bottom, 0px)),
			transparent calc(100% - var(--bottom, 0px))
		);
		transition: opacity 0.18s ease-out;
	}
	.fs-backdrop.closing {
		pointer-events: none;
		animation: fs-veil 0.46s ease-in both;
	}
	.fs-frame {
		position: fixed;
		inset: var(--top) var(--side) var(--bottom);
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border: 1px solid var(--acc);
		background: #040508;
		box-shadow: 0 0 28px rgb(0 0 0 / 0.9);
		will-change: transform, opacity;
		clip-path: polygon(
			0 0,
			calc(100% - 14px) 0,
			100% 14px,
			100% 100%,
			14px 100%,
			0 calc(100% - 14px)
		);
	}
	.fs-frame.closing {
		pointer-events: none;
		animation: fs-off 0.46s both;
	}
	@keyframes fs-off {
		0% {
			transform: none;
			animation-timing-function: cubic-bezier(0.7, 0, 0.84, 0);
		}
		45% {
			transform: scale(1, 0.004);
			animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
		}
		80% {
			transform: scale(0.004, 0.004);
			opacity: 1;
		}
		100% {
			transform: scale(0.004, 0.004);
			opacity: 0;
		}
	}
	@keyframes fs-veil {
		to {
			background: transparent;
		}
	}
	.fs-beam {
		position: absolute;
		inset: 0;
		z-index: 6;
		background: color-mix(in srgb, var(--acc) 35%, #fff);
		pointer-events: none;
		animation: fs-beam 0.46s both;
	}
	@keyframes fs-beam {
		0% {
			opacity: 0;
		}
		40% {
			opacity: 1;
		}
		100% {
			opacity: 1;
		}
	}
	.fs-deploy {
		position: absolute;
		inset: 0;
		z-index: 5;
		pointer-events: none;
		overflow: hidden;
	}
	.fs-door {
		position: absolute;
		left: 0;
		right: 0;
		height: 50%;
		background: #050508;
		animation: fs-door 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.14s forwards;
	}
	.fs-door.top {
		top: 0;
		border-bottom: 1px solid var(--acc);
	}
	.fs-door.bottom {
		bottom: 0;
		border-top: 1px solid var(--acc);
		--dir: 1;
	}
	@keyframes fs-door {
		to {
			transform: translateY(calc(var(--dir, -1) * 100%));
		}
	}
	.fs-corner {
		position: absolute;
		width: 1.2rem;
		height: 1.2rem;
		border-color: var(--sec);
		border-style: solid;
		border-width: 0;
	}
	.fs-corner.tl {
		top: 0.6rem;
		left: 0.6rem;
		border-top-width: 2px;
		border-left-width: 2px;
	}
	.fs-corner.tr {
		top: 0.6rem;
		right: 0.6rem;
		border-top-width: 2px;
		border-right-width: 2px;
	}
	.fs-corner.bl {
		bottom: 0.6rem;
		left: 0.6rem;
		border-bottom-width: 2px;
		border-left-width: 2px;
	}
	.fs-corner.br {
		bottom: 0.6rem;
		right: 0.6rem;
		border-bottom-width: 2px;
		border-right-width: 2px;
	}
	.fs-frame.full {
		border: 0;
		clip-path: none;
	}
	.fs-head {
		display: flex;
		flex-wrap: wrap;
		align-items: stretch;
		gap: 0.45rem;
		padding: 0 0.55rem 0 0;
		border-bottom: 1px solid var(--color-line);
		background: #000;
		min-height: 2.2rem;
	}
	.fs-tag {
		display: inline-flex;
		align-items: center;
		padding: 0 1.25rem 0 0.8rem;
		background: var(--acc-fill, var(--acc));
		color: #000;
		font-family: var(--font-display);
		font-size: 0.92rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 100%, 0 100%);
	}
	.fs-tabs {
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
	}
	.fs-aside {
		margin-left: auto;
		align-self: center;
		font-size: 0.7rem;
		color: var(--color-ink);
	}
	.fs-aside.alarm {
		color: var(--color-red);
	}
	.fs-close {
		align-self: center;
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.3rem 0.8rem;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.04);
		color: var(--color-bright);
		font-size: 0.7rem;
		letter-spacing: 0.1em;
		cursor: pointer;
		clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 8px 100%, 0 calc(100% - 8px));
	}
	.fs-close:hover {
		border-color: var(--acc);
		color: var(--acc);
	}
	.fs-body {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
		padding: 0.75rem;
	}
</style>
