<script>
	import { flushSync, getContext } from 'svelte';
	import { marquee } from '#lib/fx/marquee.js';
	import { t } from '#lib/i18n/t.js';
	import { mergeGitWidgetData, repoNeedsAction, safeGitHubHref } from '#lib/providers/git.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import { CARD_SOURCE } from '#lib/ui/panel-context.js';
	import { placeMenu } from '#lib/ui/place-menu.js';
	import { hiddenOf } from '../fields.js';
	import ActivityMatrix from './ActivityMatrix.svelte';
	import GitTableView from './GitTableView.svelte';
	import GitTilesView from './GitTilesView.svelte';
	import TrafficView from './TrafficView.svelte';
	import { fieldsForGitView, gitViewOf, resolveGitView } from './views.js';
	import {
		buildSmallOverflow,
		fmtInt,
		formatRunDuration,
		gitCardMode,
		overflowDetail,
		planLargeCounts,
		planMeasuredLarge,
		planSmallRows,
		planSmallRowsMeasured,
		shortAge,
		sortGitRepos
	} from './layout.js';

	/**
	 * Carte Git (GitHub) :
	 * - petite carte (< 560 px ou hauteur < 420 px) : sonde compacte multi-dépôts ;
	 * - grande ou étroite carte avec >= 2 dépôts : vue d'ensemble d'abord (AUTO : tuiles 2–6, tableau >= 7),
	 *   forcée via le compartiment VUE de la roue crantée (`options.view: auto|tiles|table|detail`) ;
	 * - clic / Entrée sur un dépôt -> son détail dans la même carte, avec retour « ← TOUS LES DÉPÔTS »
	 *   ancré à l'endroit du clic, Échap et restitution du focus sur le dépôt quitté.
	 * @type {{
	 *   data: import('#lib/providers/git.js').GitData | null,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { hide?: string[], view?: string },
	 *   onhide?: (hide: string[]) => Promise<string>,
	 *   ongit?: (choice: { view: import('./views.js').GitViewPref }) => Promise<string>
	 * }}
	 */
	let { data, status, options = {}, onhide, ongit } = $props();

	const VIEW_CHOICES = $derived(
		/** @type {{ value: import('./views.js').GitViewPref, label: string }[]} */ ([
			{ value: 'auto', label: t('AUTO') },
			{ value: 'tiles', label: t('TUILES') },
			{ value: 'table', label: t('TABLEAU') },
			{ value: 'detail', label: t('DÉTAIL') }
		])
	);

	const sourcing = /** @type {{ name?: string | null } | undefined} */ (getContext(CARD_SOURCE));
	const uid = $props.id();

	// Détail frais du dépôt actuellement ouvert (`openDetail`, relié à la référence `data` courante),
	// instantané de lot étalé (`staggerSnapshot`, jeté dès le relevé parent suivant),
	// et cache minimal limité à l'activité et au trafic non encore chargés.
	let openDetail = $state(
		/** @type {{ id: string, repo: import('#lib/providers/git.js').GitRepo, dataRef: import('#lib/providers/git.js').GitData } | null} */ (
			null
		)
	);
	let staggerSnapshot = $state(
		/** @type {{ dataRef: import('#lib/providers/git.js').GitData, reposById: Record<string, import('#lib/providers/git.js').GitRepo> } | null} */ (
			null
		)
	);
	let fetchedActivity = $state(
		/** @type {Record<string, import('#lib/providers/git.js').GitActivity>} */ ({})
	);
	let fetchedTraffic = $state(
		/** @type {Record<string, import('#lib/providers/git.js').GitTraffic | null>} */ ({})
	);
	let fetchedSource = $state(/** @type {string | null} */ (null));
	$effect(() => {
		if (!data || (fetchedSource && data.source !== fetchedSource)) {
			openDetail = null;
			staggerSnapshot = null;
			fetchedActivity = {};
			fetchedTraffic = {};
			fetchedSource = data?.source ?? null;
		}
	});
	const activeData = $derived(
		mergeGitWidgetData(data, openDetail, staggerSnapshot, fetchedActivity, fetchedTraffic)
	);

	// Choix de vue (`options.view: auto|tiles|table|detail`) : écrit dans le YAML via `ongit`, sinon local.
	let localView = $state(/** @type {import('./views.js').GitViewPref | null} */ (null));
	let viewPending = 0;
	let viewBusy = $state(false);
	let gearProblem = $state('');
	$effect(() => {
		if (viewPending === 0) localView = null;
		void options.view;
	});
	const viewPref = $derived(localView ?? gitViewOf(options));

	/** @param {import('./views.js').GitViewPref} next */
	async function chooseView(next) {
		if (next === viewPref) return;
		const prev = viewPref;
		localView = next;
		openedRepoId = null;
		returnPos = null;
		gearProblem = '';
		if (!ongit) return;
		viewPending += 1;
		viewBusy = true;
		try {
			const err = await ongit({ view: next });
			if (err && viewPending === 1) {
				localView = prev;
				gearProblem = err;
			}
		} finally {
			viewPending = Math.max(0, viewPending - 1);
			if (viewPending === 0) viewBusy = false;
		}
	}

	// Masquage des blocs : fusionne uniquement les clés de la vue affichée pour ne pas effacer celles des autres vues.
	let localHide = $state(/** @type {string[] | null} */ (null));
	let hidePending = 0;
	$effect(() => {
		if (Array.isArray(options.hide) && hidePending === 0) localHide = null;
	});
	const hidden = $derived(hiddenOf('git', localHide ?? options.hide));

	/** @param {string[]} next */
	async function handleHide(next) {
		const curKeys = new Set(gearFields.map(([k]) => k));
		const preserved = [...hidden].filter((k) => !curKeys.has(k));
		const merged = [...new Set([...preserved, ...next])];
		localHide = merged;
		if (!onhide) return '';
		hidePending += 1;
		try {
			const err = await onhide(merged);
			if (err && hidePending === 1) localHide = null;
			return err;
		} finally {
			hidePending = Math.max(0, hidePending - 1);
		}
	}

	// Taille réelle de la carte (largeur ET hauteur), taille racine `rem`, polices chargées et pointeur tactile
	let hostWidth = $state(0);
	let hostHeight = $state(0);
	let gridHeight = $state(0);
	let gridWidth = $state(0);
	let smallListHeight = $state(0);
	let smallListWidth = $state(0);
	let rootFontPx = $state(16);
	let fontsTick = $state(0);
	let isCoarse = $state(false);
	/** @type {HTMLElement | undefined} */
	let hostEl = $state();
	/** @type {HTMLElement | undefined} */
	let largeGridEl = $state();
	/** @type {HTMLElement | undefined} */
	let smallWrapEl = $state();
	/** @type {HTMLElement | undefined} */
	let smallListEl = $state();

	$effect(() => {
		if (typeof window === 'undefined') return;
		const readRoot = () => {
			const px = parseFloat(getComputedStyle(document.documentElement).fontSize);
			if (Number.isFinite(px) && px > 0) rootFontPx = Math.round(px * 100) / 100;
		};
		readRoot();

		const mq =
			typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
		const updateCoarse = () => {
			if (mq) isCoarse = mq.matches;
		};
		updateCoarse();
		mq?.addEventListener?.('change', updateCoarse);

		const onResize = () => readRoot();
		window.addEventListener('resize', onResize, { passive: true });

		// Détecte un changement de classe sur `<html>`, ou de `--ui-scale` (une règle remplacée dans <head>)
		const mo = new MutationObserver(readRoot);
		mo.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['style', 'class']
		});
		mo.observe(document.head, { childList: true });

		// Recalcule dès que les polices (Rajdhani / JetBrains Mono) finissent de charger
		let alive = true;
		const bumpFonts = () => {
			if (!alive) return;
			readRoot();
			fontsTick += 1;
		};
		document.fonts?.ready?.then(bumpFonts);
		document.fonts?.addEventListener?.('loadingdone', bumpFonts);

		return () => {
			alive = false;
			mq?.removeEventListener?.('change', updateCoarse);
			window.removeEventListener('resize', onResize);
			mo.disconnect();
			document.fonts?.removeEventListener?.('loadingdone', bumpFonts);
		};
	});

	const mode = $derived(gitCardMode(hostWidth, hostHeight));
	const isOutside = $derived(Boolean(activeData?.outside));
	const repos = $derived(sortGitRepos(activeData?.repos ?? []));
	const resolvedView = $derived(resolveGitView(viewPref, repos.length, mode));

	// Navigation vue d'ensemble -> détail (strictement locale au navigateur, jamais côté serveur)
	let openedRepoId = $state(/** @type {string | null} */ (null));
	let returnPos = $state(/** @type {{ x: number, y: number } | null} */ (null));
	let lastOpenedFromId = $state(/** @type {string | null} */ (null));

	$effect(() => {
		if (resolvedView === 'small' || resolvedView === 'detail' || repos.length <= 1) {
			openedRepoId = null;
			returnPos = null;
		} else if (openedRepoId && !repos.some((r) => r.id === openedRepoId)) {
			openedRepoId = null;
			returnPos = null;
		}
	});

	const inOverview = $derived(
		(resolvedView === 'tiles' || resolvedView === 'table') && !openedRepoId
	);
	const gearView = $derived(
		/** @type {'tiles' | 'table' | 'detail'} */ (inOverview ? resolvedView : 'detail')
	);
	const gearFields = $derived(fieldsForGitView(gearView));

	// Dépôt actif dans la vue détaillée (soit ouvert depuis la vue d'ensemble, soit sélectionné par onglet)
	let chosenRepoId = $state(/** @type {string | null} */ (null));
	const activeRepo = $derived.by(() => {
		if (!repos.length) return null;
		if (openedRepoId) {
			const match = repos.find((r) => r.id === openedRepoId);
			if (match) return match;
		}
		if (chosenRepoId) {
			const match = repos.find((r) => r.id === chosenRepoId);
			if (match) return match;
		}
		if (activeData?.selected) {
			const match = repos.find((r) => r.id === activeData.selected);
			if (match) return match;
		}
		return repos[0];
	});

	/**
	 * Ouvre le détail d'un dépôt depuis Tuiles ou Tableau et ancre le bouton de retour à l'endroit du clic.
	 * @param {string} repoId
	 * @param {{ clientX: number, clientY: number, keyboard: boolean }} pos
	 */
	function openRepoDetail(repoId, pos) {
		const hostRect = hostEl?.getBoundingClientRect();
		if (hostRect && hostRect.width > 0 && hostRect.height > 0) {
			const rawX = pos.clientX - hostRect.left;
			const rawY = pos.clientY - hostRect.top;
			const padX = Math.min(115, hostRect.width / 2);
			const padTop = 52;
			const padBottom = 32;
			returnPos = {
				x: Math.round(Math.max(padX, Math.min(hostRect.width - padX, rawX))),
				y: Math.round(Math.max(padTop, Math.min(hostRect.height - padBottom, rawY)))
			};
		} else {
			returnPos = { x: 140, y: 64 };
		}
		lastOpenedFromId = repoId;
		openedRepoId = repoId;
		selectRepo(repoId);
	}

	/** Ferme le détail pour revenir à la vue d'ensemble et rend le focus au dépôt quitté. */
	function closeRepoDetail() {
		const backId = lastOpenedFromId ?? openedRepoId;
		openedRepoId = null;
		returnPos = null;
		if (typeof document === 'undefined' || !backId) return;
		queueMicrotask(() => {
			const escaped =
				typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
					? CSS.escape(backId)
					: backId.replace(/"/g, '\\"');
			const btn = /** @type {HTMLElement | null} */ (
				hostEl?.querySelector(`[data-open-repo="${escaped}"]`) ?? null
			);
			btn?.focus();
		});
	}

	/** Touche Échap : ferme le détail ouvert (sauf si un popover est déjà ouvert au-dessus). @param {KeyboardEvent} ev */
	function onWindowKey(ev) {
		if (ev.key !== 'Escape' || !openedRepoId) return;
		if (typeof document !== 'undefined' && document.querySelector('[popover]:popover-open')) return;
		ev.preventDefault();
		closeRepoDetail();
	}

	// Dépôt ouvert en vue détaillée (lu au rythme de la carte dès que `data` se rafraîchit ou au changement d'onglet).
	const detailTargetId = $derived(
		!inOverview && mode !== 'small' ? (activeRepo?.id ?? null) : null
	);

	// Relecture du dépôt OUVERT au rythme de la carte (le serveur garde ses TTL) :
	// garantit qu'actions, conflits PR et trafic restent à jour sur un écran allumé des jours.
	$effect(() => {
		if (typeof window === 'undefined') return;
		const currentData = data;
		const targetId = detailTargetId;
		if (!currentData || !targetId) {
			openDetail = null;
			return;
		}
		// Pour 1 seul dépôt, le relevé parent `data` charge déjà son détail complet.
		if ((currentData.repos?.length ?? 0) <= 1 && currentData.selected === targetId) {
			openDetail = null;
			return;
		}
		let alive = true;
		const controller = new AbortController();
		(async () => {
			try {
				const widgetKey = sourcing?.name ? `git@${sourcing.name}` : 'git';
				const res = await fetch(
					`/api/widgets/${encodeURIComponent(widgetKey)}?repo=${encodeURIComponent(targetId)}`,
					{ signal: controller.signal }
				);
				if (!alive || !res.ok) return;
				const body = await res.json();
				if (!alive || data !== currentData || detailTargetId !== targetId) return;
				const loaded = body?.data?.repos?.find(
					(/** @type {import('#lib/providers/git.js').GitRepo} */ r) => r.id === targetId
				);
				if (!loaded) return;
				const sanitized = body?.data?.outside ? { ...loaded, traffic: null } : loaded;
				fetchedSource = body.data.source ?? currentData.source ?? null;
				openDetail = { id: targetId, repo: sanitized, dataRef: currentData };
				if (sanitized.activity?.status && sanitized.activity.status !== 'unloaded') {
					fetchedActivity = { ...fetchedActivity, [targetId]: sanitized.activity };
				}
				if (
					!body?.data?.outside &&
					sanitized.traffic?.status &&
					sanitized.traffic.status !== 'unloaded'
				) {
					fetchedTraffic = { ...fetchedTraffic, [targetId]: sanitized.traffic };
				}
			} catch {
				// Annulé par changement d'onglet, retour à l'ensemble ou nouveau relevé parent.
			}
		})();
		return () => {
			alive = false;
			controller.abort();
		};
	});

	// Lecture étalée de l'activité 12 semaines (vue d'ensemble) et des conflits PR (vue d'ensemble + petite carte) :
	// - activité : uniquement si la vue d'ensemble l'affiche et qu'au moins un dépôt reste `unloaded` ;
	// - conflits : uniquement avec jeton s'il reste un dépôt avec PR ouvertes non encore vérifiées.
	$effect(() => {
		if (typeof window === 'undefined') return;
		const currentData = data;
		if (!currentData) return;
		const wantActivity =
			inOverview && !hidden.has('activity') && repos.some((r) => r.activity?.status === 'unloaded');
		const wantConflicts =
			(inOverview || mode === 'small') &&
			Boolean(activeData?.authenticated) &&
			repos.some(
				(r) => r.prCount > 0 && r.conflictsUnchecked > 0 && r.prs.every((p) => !p.conflictChecked)
			);
		if (!wantActivity && !wantConflicts) return;
		const delayMs = activeData?.authenticated ? 4_200 : 21_000;
		let alive = true;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			if (!alive) return;
			try {
				const widgetKey = sourcing?.name ? `git@${sourcing.name}` : 'git';
				const qs = wantActivity ? '?activity=1' : '';
				const res = await fetch(`/api/widgets/${encodeURIComponent(widgetKey)}${qs}`, {
					signal: controller.signal
				});
				if (!alive || !res.ok) return;
				const body = await res.json();
				if (!alive || data !== currentData || !Array.isArray(body?.data?.repos)) return;
				const nextAct = { ...fetchedActivity };
				let actChanged = false;
				/** @type {Record<string, import('#lib/providers/git.js').GitRepo>} */
				const reposById = {};
				for (const item of body.data.repos) {
					const clean = body.data.outside ? { ...item, traffic: null } : item;
					reposById[clean.id] = clean;
					if (clean?.activity?.status && clean.activity.status !== 'unloaded') {
						if (!nextAct[clean.id] || nextAct[clean.id].status === 'unloaded') {
							nextAct[clean.id] = clean.activity;
							actChanged = true;
						}
					}
				}
				fetchedSource = body.data.source ?? currentData.source ?? null;
				if (actChanged) fetchedActivity = nextAct;
				staggerSnapshot = { dataRef: currentData, reposById };
			} catch {
				// Annulé ou erreur passagère : réessaiera au prochain relevé.
			}
		}, delayMs);
		return () => {
			alive = false;
			clearTimeout(timer);
			controller.abort();
		};
	});

	// Onglet de la vue étroite (560–999 px) : 'overview' (Actions + PR + Commits) ou 'details' (Activité + Trafic)
	let narrowTab = $state(/** @type {'overview' | 'details'} */ ('overview'));

	const showActivity = $derived(!hidden.has('activity'));
	const showTrafficPref = $derived(!hidden.has('traffic') && !isOutside);
	const trafficStatus = $derived(activeRepo?.traffic?.status ?? null);
	const trafficVisible = $derived(showTrafficPref && trafficStatus === 'ok');
	const trafficQuietNote = $derived(
		showTrafficPref && (trafficStatus === 'forbidden' || trafficStatus === 'unavailable')
	);
	const bothHidden = $derived(!showActivity && !showTrafficPref);
	// Activité seule (trafic masqué, hors LAN ou sans droit Administration) -> 26 semaines au lieu de 12 !
	const activityWeeks = $derived(/** @type {12 | 26} */ (trafficVisible ? 12 : 26));

	// Tri des actions (échecs de main puis autres échecs d'abord) avant mesure et affichage.
	const orderedRuns = $derived.by(() => {
		const list = activeRepo?.runs ?? [];
		return [...list].sort((a, b) => {
			const score = (/** @type {any} */ x) =>
				x.isMain && x.status === 'fail' ? 0 : x.status === 'fail' ? 1 : 2;
			return score(a) - score(b);
		});
	});

	const effectiveGridHeight = $derived(gridHeight || Math.max(0, hostHeight - 92));

	// Repli SSR (en rem proportionnés à rootFontPx) avant la première mesure DOM synchrone.
	const fallbackSmallPlan = $derived(
		planSmallRows(repos, smallListHeight, smallListWidth || hostWidth, {
			coarse: isCoarse,
			rootPx: rootFontPx
		})
	);
	const fallbackLargeCounts = $derived(
		planLargeCounts(mode === 'narrow' ? 'narrow' : 'wide', effectiveGridHeight, {
			runCount: orderedRuns.length,
			prCount: activeRepo?.prs?.length ?? 0,
			commitCount: activeRepo?.commits?.length ?? 0,
			showActivity,
			trafficVisible,
			trafficQuietNote,
			commitsOnLeft: mode === 'wide' && !trafficVisible,
			bothHidden,
			rootPx: rootFontPx
		})
	);

	// État ajusté sur les VRAIES hauteurs DOM mesurées (aucune constante px fixe dans le navigateur).
	let isMeasuring = $state(false);
	let fittedSmall = $state(
		/** @type {{ rows: import('./layout.js').SmallRowPlan[], overflow: import('./layout.js').SmallOverflow | null } | null} */ (
			null
		)
	);
	let fittedLarge = $state(
		/** @type {{
		 *   maxRuns: number,
		 *   maxPrs: number,
		 *   maxCommits: number,
		 *   maxTrafficItems: number,
		 *   inlineActivity: boolean,
		 *   commitsOnLeft: boolean,
		 *   rowScale: number,
		 *   actScale: number
		 * } | null} */ (null)
	);

	const smallPlan = $derived(fittedSmall ?? fallbackSmallPlan);
	const largeCounts = $derived(fittedLarge ?? fallbackLargeCounts);
	const commitsOnLeft = $derived(mode === 'wide' && largeCounts.commitsOnLeft);

	// Clé déterministe des entrées géométriques et de contenu : évite toute boucle de recalcul.
	const fitKey = $derived.by(() => {
		const repoKey =
			mode === 'small'
				? repos
						.map(
							(r) =>
								`${r.id}:${r.mainCi}:${r.conflictCount}:${r.reviewCount}:${r.commits[0]?.sha ?? ''}`
						)
						.join('|')
				: `${activeRepo?.id ?? ''}:${orderedRuns.length}:${activeRepo?.prs?.length ?? 0}:${activeRepo?.commits?.length ?? 0}:${activeRepo?.runs.map((r) => r.title?.length ?? 0).join(',') ?? ''}:${activeRepo?.prs.map((p) => p.title.length).join(',') ?? ''}:${activeRepo?.commits.map((c) => c.message.length).join(',') ?? ''}:${activeRepo?.traffic?.referrers?.length ?? 0}:${activeRepo?.traffic?.paths?.length ?? 0}`;
		return [
			mode,
			inOverview ? 'ov' : 'det',
			narrowTab,
			Math.round(hostWidth),
			Math.round(hostHeight),
			Math.round(gridWidth),
			Math.round(gridHeight),
			Math.round(smallListWidth),
			Math.round(smallListHeight),
			rootFontPx,
			fontsTick,
			isCoarse ? 1 : 0,
			showActivity ? 1 : 0,
			trafficVisible ? 1 : 0,
			trafficQuietNote ? 1 : 0,
			repoKey
		].join('#');
	});

	let lastFitKey = '';
	let fitQueued = false;
	/** La place des tuiles : pendant un geste du mode édition, elles gardent leur taille et s'y réduisent. */
	let roomW = $state(0);
	let roomH = $state(0);
	let isFitting = false;
	let lastNarrowInlineActivity = false;

	/**
	 * Mesure les hauteurs réelles d'une section (`runs`, `prs`, `commits`) dans le DOM courant.
	 * @param {HTMLElement} root
	 * @param {'runs' | 'prs' | 'commits'} key
	 * @param {number} count
	 * @returns {import('./layout.js').MeasuredSection}
	 */
	function measureSection(root, key, count) {
		const block = /** @type {HTMLElement | null} */ (root.querySelector(`[data-sec="${key}"]`));
		if (!block) return { key, count, headH: 0, emptyH: 0, heights: [], gap: 0 };
		const headH = block.querySelector('.sec-head')?.getBoundingClientRect().height ?? 0;
		const blockGap = parseFloat(getComputedStyle(block).rowGap) || 0;
		const emptyH = block.querySelector('.empty-state')?.getBoundingClientRect().height ?? 0;
		const list = /** @type {HTMLElement | null} */ (block.querySelector('ul'));
		const gap = list ? parseFloat(getComputedStyle(list).rowGap) || 0 : 0;
		const heights = list
			? [...list.querySelectorAll(':scope > li')].map((el) => el.getBoundingClientRect().height)
			: [];
		return {
			key,
			count,
			headH: headH + (count > 0 || emptyH > 0 ? blockGap : 0),
			emptyH,
			heights,
			gap
		};
	}

	/**
	 * Mesure les hauteurs réelles du bloc Trafic dans le DOM courant (base + entête + lignes top).
	 * @param {HTMLElement} root
	 */
	function measureTraffic(root) {
		const socle = /** @type {HTMLElement | null} */ (root.querySelector('.traffic-socle'));
		if (!socle) {
			return {
				trafficBaseH: 0,
				trafficListsOverheadH: 0,
				trafficItemHeights: /** @type {number[]} */ ([]),
				trafficItemGap: 0
			};
		}
		const socleH = socle.getBoundingClientRect().height;
		const box = /** @type {HTMLElement | null} */ (socle.querySelector('.traffic-box'));
		const boxGap = box ? parseFloat(getComputedStyle(box).rowGap) || 0 : 0;
		const lists = /** @type {HTMLElement | null} */ (socle.querySelector('.traffic-lists'));
		if (!lists) {
			return {
				trafficBaseH: socleH,
				trafficListsOverheadH: 0,
				trafficItemHeights: [],
				trafficItemGap: 0
			};
		}
		const listsH = lists.getBoundingClientRect().height;
		const trafficBaseH = Math.max(0, socleH - listsH - boxGap);
		const subCols = [...lists.querySelectorAll(':scope > div')];
		const firstList = subCols[0]?.querySelector('.tr-items');
		const trafficItemGap = firstList ? parseFloat(getComputedStyle(firstList).rowGap) || 0 : 0;
		const maxRows = Math.max(0, ...subCols.map((c) => c.querySelectorAll('.tr-item').length));
		const trafficItemHeights = Array.from({ length: maxRows }, (_, i) =>
			Math.max(
				0,
				...subCols.map(
					(c) => c.querySelectorAll('.tr-item')[i]?.getBoundingClientRect().height ?? 0
				)
			)
		);
		const itemsSum =
			trafficItemHeights.reduce((s, h) => s + h, 0) + Math.max(0, maxRows - 1) * trafficItemGap;
		const trafficListsOverheadH = Math.max(0, listsH - itemsSum) + boxGap;
		return { trafficBaseH, trafficListsOverheadH, trafficItemHeights, trafficItemGap };
	}

	/** Ajuste la petite carte sur les vraies hauteurs DOM (avant peinture : zéro clignotement). */
	function fitSmallDom() {
		if (!smallWrapEl || !smallListEl || !repos.length) return;
		const availH = smallWrapEl.clientHeight;
		if (availH <= 0) return;
		const gap = parseFloat(getComputedStyle(smallListEl).rowGap) || 0;

		// Passe 1 : essai tout en entier (`full`)
		fittedSmall = {
			rows: repos.map((repo) => ({ repo, density: 'full' })),
			overflow: null
		};
		flushSync();
		const fullHeights = [...smallListEl.querySelectorAll(':scope > .small-row')].map(
			(el) => el.getBoundingClientRect().height
		);
		if (smallListEl.scrollHeight <= availH + 1) return;

		// Passe 2 : mesure exacte de chaque ligne compacte et du bouton `+N`
		fittedSmall = {
			rows: repos.map((repo) => ({ repo, density: 'compact' })),
			overflow: buildSmallOverflow([repos[repos.length - 1]])
		};
		flushSync();
		const compactHeights = [...smallListEl.querySelectorAll(':scope > .small-row')].map(
			(el) => el.getBoundingClientRect().height
		);
		const moreH =
			smallListEl.querySelector('.small-more-btn')?.getBoundingClientRect().height ?? 44;

		let plan = planSmallRowsMeasured(repos, availH, {
			fullHeights,
			compactHeights,
			moreH,
			gap,
			safetyPx: 1
		});
		fittedSmall = plan;
		flushSync();

		// Garde-fou final : retire si une ligne dépasse encore de > 2 px
		for (let step = 0; step < repos.length && smallListEl.scrollHeight > availH + 2; step += 1) {
			const fullIdx = plan.rows.findLastIndex((r) => r.density === 'full');
			if (fullIdx >= 0) {
				plan = {
					...plan,
					rows: plan.rows.map((r, i) => (i === fullIdx ? { ...r, density: 'compact' } : r))
				};
			} else if (plan.rows.length > 1) {
				const kept = plan.rows.slice(0, -1);
				const hiddenList = repos.slice(kept.length);
				plan = { rows: kept, overflow: buildSmallOverflow(hiddenList) };
			} else {
				break;
			}
			fittedSmall = plan;
			flushSync();
		}
	}

	/** Ajuste la grande carte (étroite ou large) sur les vraies hauteurs DOM (avant peinture). */
	function fitLargeDom() {
		if (!largeGridEl || !activeRepo) return;
		const availH = largeGridEl.clientHeight;
		if (availH <= 0) return;

		const runTotal = orderedRuns.length;
		const prTotal = activeRepo.prs.length;
		const commitTotal = activeRepo.commits.length;
		const maxTrafficAvail = Math.min(
			4,
			Math.max(activeRepo.traffic?.referrers?.length ?? 0, activeRepo.traffic?.paths?.length ?? 0)
		);

		// En mode étroit sur l'onglet 2 (Trafic / Activité), on conserve `inlineActivity` calculé sur l'APERÇU
		// et on ajuste uniquement `maxTrafficItems` pour que la colonne tienne sans déborder.
		if (mode === 'narrow' && narrowTab === 'details') {
			isMeasuring = true;
			fittedLarge = {
				...(fittedLarge ?? fallbackLargeCounts),
				inlineActivity: lastNarrowInlineActivity,
				maxTrafficItems: maxTrafficAvail,
				rowScale: 1,
				actScale: 1
			};
			flushSync();
			const col = /** @type {HTMLElement | null} */ (largeGridEl.querySelector('.col-narrow'));
			const colGap = col ? parseFloat(getComputedStyle(col).rowGap) || 0 : 0;
			const repoH = largeGridEl.querySelector('.repo-block')?.getBoundingClientRect().height ?? 0;
			const actH =
				largeGridEl.querySelector('.activity-matrix')?.getBoundingClientRect().height ?? 0;
			const tr = measureTraffic(largeGridEl);
			let bestItems = maxTrafficAvail;
			const fixedTop = repoH + (actH > 0 ? colGap + actH : 0) + colGap;
			for (let k = maxTrafficAvail; k >= 0; k -= 1) {
				const itemsH =
					k > 0
						? tr.trafficListsOverheadH +
							tr.trafficItemHeights.slice(0, k).reduce((s, h) => s + h, 0) +
							Math.max(0, k - 1) * tr.trafficItemGap
						: 0;
				if (fixedTop + tr.trafficBaseH + itemsH <= availH - 1) {
					bestItems = k;
					break;
				}
				bestItems = k;
			}
			isMeasuring = false;
			fittedLarge = {
				...(fittedLarge ?? fallbackLargeCounts),
				inlineActivity: lastNarrowInlineActivity,
				maxTrafficItems: bestItems,
				rowScale: 1,
				actScale: 1
			};
			flushSync();
			if (col) {
				while (col.scrollHeight > col.clientHeight + 2 && fittedLarge.maxTrafficItems > 0) {
					fittedLarge = { ...fittedLarge, maxTrafficItems: fittedLarge.maxTrafficItems - 1 };
					flushSync();
				}
			}
			return;
		}

		/** @param {boolean} trialCommitsOnLeft */
		const measureWith = (trialCommitsOnLeft) => {
			isMeasuring = true;
			fittedLarge = {
				maxRuns: runTotal,
				maxPrs: prTotal,
				maxCommits: commitTotal,
				maxTrafficItems: maxTrafficAvail,
				inlineActivity: mode === 'narrow' ? showActivity : false,
				commitsOnLeft: mode === 'wide' ? trialCommitsOnLeft : false,
				rowScale: 1,
				actScale: 1
			};
			flushSync();

			const col = /** @type {HTMLElement | null} */ (
				largeGridEl?.querySelector(mode === 'narrow' ? '.col-narrow' : '.col-right')
			);
			const colGap = col ? parseFloat(getComputedStyle(col).rowGap) || 0 : 0;
			const repoH = largeGridEl?.querySelector('.repo-block')?.getBoundingClientRect().height ?? 0;
			const activityH =
				largeGridEl?.querySelector('.activity-matrix')?.getBoundingClientRect().height ?? 0;
			const trafficQuietNoteH =
				largeGridEl?.querySelector('.traffic-quiet-note')?.getBoundingClientRect().height ?? 0;
			const tr =
				trafficVisible && largeGridEl
					? measureTraffic(largeGridEl)
					: {
							trafficBaseH: 0,
							trafficListsOverheadH: 0,
							trafficItemHeights: /** @type {number[]} */ ([]),
							trafficItemGap: 0
						};

			return {
				colGap,
				repoH,
				activityH,
				...tr,
				trafficQuietNoteH,
				runs: measureSection(/** @type {HTMLElement} */ (largeGridEl), 'runs', runTotal),
				prs: measureSection(/** @type {HTMLElement} */ (largeGridEl), 'prs', prTotal),
				commits: measureSection(/** @type {HTMLElement} */ (largeGridEl), 'commits', commitTotal),
				showActivity,
				trafficVisible,
				trafficQuietNote,
				defaultCommitsOnLeft: mode === 'wide' && !trafficVisible,
				safetyPx: 1
			};
		};

		const defaultOnLeft = mode === 'wide' && !trafficVisible;
		let metrics = measureWith(defaultOnLeft);
		let plan = planMeasuredLarge(mode === 'narrow' ? 'narrow' : 'wide', availH, metrics);

		// Si Derniers commits change de colonne en mode large (largeurs 1fr vs 1.12fr différentes),
		// on remesure une fois dans sa colonne cible pour des hauteurs de lignes exactes au pixel près.
		if (mode === 'wide' && plan.commitsOnLeft !== defaultOnLeft) {
			metrics = measureWith(plan.commitsOnLeft);
			plan = planMeasuredLarge('wide', availH, metrics);
		}

		if (mode === 'narrow') lastNarrowInlineActivity = plan.inlineActivity;

		isMeasuring = false;
		let curPlan = plan;
		fittedLarge = curPlan;
		flushSync();

		const cols = () =>
			/** @type {HTMLElement[]} */ ([
				...(largeGridEl?.querySelectorAll('.col-left, .col-right, .col-narrow') ?? [])
			]);

		// 1. Si l'agrandissement de confort fait déborder une colonne, on revient immédiatement à l'échelle 1.
		if (
			(curPlan.rowScale > 1 || curPlan.actScale > 1) &&
			cols().some((c) => c.scrollHeight > c.clientHeight + 2)
		) {
			curPlan = { ...curPlan, rowScale: 1, actScale: 1 };
			fittedLarge = curPlan;
			flushSync();
		}

		// 2. Garde-fou descendant : retire 1 ligne tant qu'une colonne dépasse de > 2 px.
		for (let step = 0; step < 12; step += 1) {
			const overCol = cols().find((c) => c.scrollHeight > c.clientHeight + 2);
			if (!overCol) break;
			if (overCol.classList.contains('col-left')) {
				if (curPlan.commitsOnLeft && curPlan.maxCommits > 1) {
					curPlan = { ...curPlan, maxCommits: curPlan.maxCommits - 1 };
				} else if (trafficVisible && curPlan.maxTrafficItems > 0) {
					curPlan = { ...curPlan, maxTrafficItems: curPlan.maxTrafficItems - 1 };
				} else if (curPlan.commitsOnLeft && curPlan.maxCommits > 0) {
					curPlan = { ...curPlan, maxCommits: 0 };
				} else {
					break;
				}
			} else {
				/** @type {{ k: 'maxRuns' | 'maxPrs' | 'maxCommits', n: number }[]} */
				const candidates = [
					{ k: 'maxRuns', n: curPlan.maxRuns },
					{ k: 'maxPrs', n: curPlan.maxPrs }
				];
				if (!curPlan.commitsOnLeft) {
					candidates.push({ k: 'maxCommits', n: curPlan.maxCommits });
				}
				candidates.sort((a, b) => b.n - a.n);
				if (candidates[0].n > 1) {
					curPlan = { ...curPlan, [candidates[0].k]: candidates[0].n - 1 };
				} else {
					break;
				}
			}
			fittedLarge = curPlan;
			flushSync();
		}

		// 3. Garde-fou ascendant : si une section affiche encore `+N` et qu'une ligne supplémentaire
		// tient réellement dans la colonne sans dépasser de > 2 px, on l'ajoute.
		/** @type {Set<string>} */
		const exhausted = new Set();
		for (let step = 0; step < 10; step += 1) {
			let added = false;
			for (const col of cols()) {
				const isLeft = col.classList.contains('col-left');
				/** @type {{ key: 'maxRuns' | 'maxPrs' | 'maxCommits', total: number }[]} */
				const secs = [];
				if (isLeft) {
					if (curPlan.commitsOnLeft) secs.push({ key: 'maxCommits', total: commitTotal });
				} else {
					secs.push({ key: 'maxRuns', total: runTotal });
					secs.push({ key: 'maxPrs', total: prTotal });
					if (!curPlan.commitsOnLeft) secs.push({ key: 'maxCommits', total: commitTotal });
				}
				for (const sec of secs) {
					if (exhausted.has(sec.key) || curPlan[sec.key] >= sec.total) continue;
					const prev = curPlan;
					curPlan = { ...curPlan, [sec.key]: curPlan[sec.key] + 1 };
					fittedLarge = curPlan;
					flushSync();
					if (col.scrollHeight <= col.clientHeight + 2) {
						added = true;
					} else {
						curPlan = prev;
						fittedLarge = curPlan;
						flushSync();
						exhausted.add(sec.key);
					}
				}
			}
			if (!added) break;
		}
	}

	function runFit() {
		fitQueued = false;
		if (isFitting || typeof window === 'undefined') return;
		const key = fitKey;
		if (key === lastFitKey) return;
		isFitting = true;
		try {
			if (mode === 'small') {
				fitSmallDom();
			} else if (!inOverview) {
				fitLargeDom();
			}
			lastFitKey = key;
		} finally {
			isMeasuring = false;
			isFitting = false;
		}
	}

	$effect(() => {
		// Lit `fitKey` pour re-planifier dès qu'une taille, la racine `rem`, les polices ou les données changent.
		void fitKey;
		if (typeof window === 'undefined' || isFitting || fitQueued) return;
		fitQueued = true;
		queueMicrotask(runFit);
	});

	// En mode étroit, le 2e onglet ne s'affiche que s'il reste un bloc hors APERÇU (Trafic, note 403 ou Activité si hauteur serrée).
	const hasNarrowDetailsTab = $derived(
		(!largeCounts.inlineActivity && showActivity) || trafficVisible || trafficQuietNote
	);
	$effect(() => {
		if (!hasNarrowDetailsTab && narrowTab === 'details') narrowTab = 'overview';
	});

	const narrowDetailsLabel = $derived(
		!largeCounts.inlineActivity && showActivity && (trafficVisible || trafficQuietNote)
			? t('ACTIVITÉ & TRAFIC')
			: !largeCounts.inlineActivity && showActivity
				? t('ACTIVITÉ')
				: t('TRAFIC · 14 J')
	);

	const sortedRuns = $derived(orderedRuns.slice(0, largeCounts.maxRuns));
	const visiblePrs = $derived((activeRepo?.prs ?? []).slice(0, largeCounts.maxPrs));
	const visibleCommits = $derived((activeRepo?.commits ?? []).slice(0, largeCounts.maxCommits));
	const hiddenRuns = $derived(Math.max(0, orderedRuns.length - sortedRuns.length));
	const hiddenPrs = $derived(Math.max(0, (activeRepo?.prs?.length ?? 0) - visiblePrs.length));
	const hiddenCommits = $derived(
		Math.max(0, (activeRepo?.commits?.length ?? 0) - visibleCommits.length)
	);

	// Sélection d'onglet en vue détaillée : le `$effect` ci-dessus relit aussitôt le dépôt ouvert.
	/** @param {string} repoId */
	function selectRepo(repoId) {
		chosenRepoId = repoId;
		if (openedRepoId) openedRepoId = repoId;
	}

	/** Navigation clavier flèches gauche/droite sur une chaîne d'onglets. @param {KeyboardEvent} ev @param {string[]} ids @param {number} idx @param {(id: string) => void} choose */
	function onTabKey(ev, ids, idx, choose) {
		const delta = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
		if (!delta || !ids.length) return;
		ev.preventDefault();
		const nextIdx = (idx + delta + ids.length) % ids.length;
		const nextId = ids[nextIdx];
		choose(nextId);
		const parent = /** @type {HTMLElement} */ (ev.currentTarget).parentElement;
		const btn = /** @type {HTMLElement | null} */ (
			parent?.querySelectorAll('[role="tab"]')?.[nextIdx] ?? null
		);
		btn?.focus();
	}

	// Popover "+N à voir" / "+N calmes" de la petite carte
	/** @type {HTMLElement | undefined} */
	let moreBtn = $state();
	/** @type {HTMLElement | undefined} */
	let morePop = $state();
	function placeMore() {
		if (moreBtn && morePop) placeMenu(moreBtn, morePop, 6, 'start');
	}
	/** @param {ToggleEvent} ev */
	function onMoreToggle(ev) {
		placeMore();
		if (ev.newState === 'closed') {
			queueMicrotask(() => {
				if (!document.activeElement || document.activeElement === document.body) {
					moreBtn?.focus();
				}
			});
		}
	}

	/** @param {import('#lib/providers/git.js').GitRepo} repo */
	const dotState = (repo) =>
		repo.mainCi === 'fail'
			? 'off'
			: repo.mainCi === 'running'
				? 'running'
				: repo.mainCi === 'none' || repo.quiet
					? 'quiet'
					: 'ok';

	/** @param {import('#lib/providers/git.js').GitRepo} repo */
	const tabMark = (repo) =>
		repo.mainCi === 'fail'
			? { cls: 'fail', ch: '×' }
			: repo.conflictCount > 0
				? { cls: 'warn', ch: '▲' }
				: repo.reviewCount > 0
					? { cls: 'review', ch: '◆' }
					: repo.mainCi === 'running'
						? { cls: 'review', ch: '●' }
						: repo.mainCi === 'none' || repo.quiet
							? { cls: 'quiet', ch: '○' }
							: { cls: 'ok', ch: '●' };

	/** @param {string | null | undefined} href */
	const safeLink = (href) => safeGitHubHref(href ?? '');
</script>

<svelte:window onkeydown={onWindowKey} />

<div
	class="git-host"
	bind:this={hostEl}
	bind:clientWidth={hostWidth}
	bind:clientHeight={hostHeight}
>
	<Panel
		tag={t('GIT')}
		source={activeData?.source}
		{status}
		hasData={!!activeData}
		class="git-panel"
	>
		{#snippet tagAction()}
			{#if mode !== 'small' && !isOutside}
				<CardGear
					title={t('Carte Git')}
					fields={gearFields}
					{hidden}
					onhide={handleHide}
					problem={gearProblem}
				>
					{#if repos.length > 1}
						<fieldset class="field row wide" disabled={viewBusy}>
							<legend>{t('Vue')}</legend>
							<div class="segments">
								{#each VIEW_CHOICES as choice (choice.value)}
									<label class="segment">
										<input
											class="sr-only"
											type="radio"
											name="{uid}-view"
											value={choice.value}
											checked={viewPref === choice.value}
											onchange={() => chooseView(choice.value)}
										/>
										<span>{choice.label}</span>
									</label>
								{/each}
							</div>
						</fieldset>
					{/if}
				</CardGear>
			{/if}
		{/snippet}

		{#snippet tabs()}
			{#if mode !== 'small' && !inOverview && repos.length > 1}
				<div class="cw-chain repo-tabs" role="tablist" aria-label={t('Dépôts suivis')}>
					{#each repos as r, i (r.id)}
						{@const sel = activeRepo?.id === r.id}
						{@const mark = tabMark(r)}
						<button
							type="button"
							role="tab"
							class="cw-chain-item"
							aria-selected={sel}
							tabindex={sel ? 0 : -1}
							onclick={() => selectRepo(r.id)}
							onkeydown={(ev) =>
								onTabKey(
									ev,
									repos.map((item) => item.id),
									i,
									selectRepo
								)}
						>
							<span class="tab-mark {mark.cls}" aria-hidden="true">{mark.ch}</span>
							<span>{r.name}</span>
						</button>
					{/each}
				</div>
			{/if}
		{/snippet}

		{#snippet aside()}
			{#if mode === 'small' || inOverview}
				<span class="git-aside font-mono">
					{#if activeData?.summary?.failCount}
						<span class="bad"
							>× {t(
								{ one: '{n} ÉCHEC', other: '{n} ÉCHECS' },
								{ n: activeData.summary.failCount }
							)}</span
						><span aria-hidden="true">·</span>
					{/if}
					{#if activeData?.summary?.conflictCount}
						<span class="warn"
							>▲ {t(
								{ one: '{n} CONFLIT', other: '{n} CONFLITS' },
								{ n: activeData.summary.conflictCount }
							)}</span
						><span aria-hidden="true">·</span>
					{/if}
					{#if activeData?.summary?.reviewCount}
						<span class="act">◆ {t('{n} À RELIRE', { n: activeData.summary.reviewCount })}</span
						><span aria-hidden="true">·</span>
					{/if}
					<span
						>{t(
							{ one: '{n} dépôt', other: '{n} dépôts' },
							{ n: activeData?.summary?.total ?? repos.length }
						)}</span
					>
				</span>
			{:else if activeRepo}
				<span class="git-aside font-mono">
					{#if activeRepo.mainCi === 'fail'}
						<span class="bad">× {t('MAIN EN ÉCHEC')}</span>
					{:else if activeRepo.mainCi === 'running'}
						<span class="act aside-running">
							<span class="cw-dot" data-state="running" style="--dot-size:8px" aria-hidden="true"
							></span>
							{t('MAIN EN COURS')}
						</span>
					{:else if activeRepo.mainCi === 'none'}
						<span class="muted">○ {t('SANS ACTIONS')}</span>
					{:else if activeRepo.quiet}
						<span class="muted">● {t('CALME')}</span>
					{:else}
						<span class="good">● {t('MAIN SAIN')}</span>
					{/if}
					<span aria-hidden="true">·</span>
					<span class="branch-pill">{activeRepo.branch}</span>
				</span>
			{/if}
		{/snippet}

		{#if !repos.length}
			<div class="empty-card font-mono">
				<span class="cw-dot" data-state="quiet" aria-hidden="true"></span>
				<span>
					{isOutside ? t('Aucun dépôt public configuré.') : t('Aucun dépôt configuré.')}
				</span>
			</div>
		{:else if mode === 'small'}
			<!-- ==================== PETITE CARTE (largeur < 560 px ou hauteur < 420 px) ==================== -->
			<div
				class="small-wrap"
				bind:this={smallWrapEl}
				bind:clientHeight={smallListHeight}
				bind:clientWidth={smallListWidth}
			>
				<ul class="small-list" bind:this={smallListEl}>
					{#each smallPlan.rows as item (item.repo.id)}
						{@const r = item.repo}
						{@const latest = r.commits[0]}
						{@const rowCls =
							r.mainCi === 'fail'
								? 'is-fail'
								: r.conflictCount > 0
									? 'is-conflict'
									: r.reviewCount > 0
										? 'is-review'
										: r.quiet
											? 'is-quiet'
											: ''}
						{@const link = safeLink(r.href)}
						{#if item.density === 'compact'}
							{@const extraBadges =
								(r.mainCi === 'fail' && r.conflictCount > 0 ? 1 : 0) +
								((r.mainCi === 'fail' || r.conflictCount > 0) && r.reviewCount > 0 ? 1 : 0)}
							<li
								class="small-row is-condensed {rowCls}"
								class:has-multi-badges={extraBadges > 0}
								data-search
								use:marquee={`${r.owner}/${r.name}${latest ? ` : ${latest.message}` : ''}`}
							>
								<span class="cw-dot" data-state={dotState(r)} aria-hidden="true"></span>
								{#if link}
									<a class="small-repo" href={link} target="_blank" rel="noopener noreferrer"
										><span class="owner">{r.owner}/</span>{r.name}</a
									>
								{:else}
									<span class="small-repo"><span class="owner">{r.owner}/</span>{r.name}</span>
								{/if}
								<span
									class="small-pills"
									title={r.prCount > 0 && r.conflictsUnchecked > 0
										? t('conflits non vérifiés')
										: undefined}
								>
									{#if r.mainCi === 'fail'}
										<span class="st-badge fail">× {t('ÉCHEC')}</span>
									{:else if r.mainCi === 'running'}
										<span class="st-badge review"
											><span
												class="cw-dot"
												data-state="running"
												style="--dot-size:7px"
												aria-hidden="true"
											></span>
											{t('EN COURS')}</span
										>
									{:else if r.conflictCount > 0}
										<span class="st-badge warn">▲ {r.conflictCount}</span>
									{:else if r.reviewCount > 0}
										<span class="st-badge review">◆ {r.reviewCount}</span>
									{:else if r.mainCi === 'none'}
										<span class="st-badge muted">○ {t('SANS CI')}</span>
									{:else if r.quiet}
										<span class="st-badge muted">● {t('CALME')}</span>
									{:else}
										<span class="st-badge ok">● {t('CI OK')}</span>
									{/if}
									{#if r.mainCi === 'fail' && r.conflictCount > 0}
										<span class="st-badge warn">▲ {r.conflictCount}</span>
									{/if}
									{#if (r.mainCi === 'fail' || r.conflictCount > 0) && r.reviewCount > 0}
										<span class="st-badge review">◆ {r.reviewCount}</span>
									{/if}
									<span class="small-age">{shortAge(latest?.at)}</span>
								</span>
							</li>
						{:else}
							<li
								class="small-row {rowCls}"
								data-search
								use:marquee={latest ? latest.message : `${r.owner}/${r.name}`}
							>
								<div class="small-top">
									<span class="cw-dot" data-state={dotState(r)} aria-hidden="true"></span>
									{#if link}
										<a class="small-repo" href={link} target="_blank" rel="noopener noreferrer"
											><span class="owner">{r.owner}/</span>{r.name}</a
										>
									{:else}
										<span class="small-repo"><span class="owner">{r.owner}/</span>{r.name}</span>
									{/if}
									<span
										class="small-pills"
										title={r.prCount > 0 && r.conflictsUnchecked > 0
											? t('conflits non vérifiés')
											: undefined}
									>
										{#if r.error}
											<span class="st-badge muted">○ {t('INDISPO')}</span>
										{:else if r.mainCi === 'fail'}
											<span class="st-badge fail">× {t('MAIN ÉCHEC')}</span>
										{:else if r.mainCi === 'running'}
											<span class="st-badge review"
												><span
													class="cw-dot"
													data-state="running"
													style="--dot-size:7px"
													aria-hidden="true"
												></span>
												{t('EN COURS')}</span
											>
										{:else if r.mainCi === 'none'}
											<span class="st-badge muted">○ {t('SANS CI')}</span>
										{:else if r.quiet}
											<span class="st-badge muted">● {t('CALME')}</span>
										{:else}
											<span class="st-badge ok">● {t('CI OK')}</span>
										{/if}
										<span class="small-age">{shortAge(latest?.at)}</span>
									</span>
								</div>
								{#if r.conflictCount > 0 || r.reviewCount > 0}
									<div class="small-commit-meta">
										{#if r.conflictCount > 0}
											<span class="st-badge warn"
												>▲ {t(
													{ one: '{n} CONFLIT', other: '{n} CONFLITS' },
													{ n: r.conflictCount }
												)}</span
											>
										{/if}
										{#if r.reviewCount > 0}
											<span class="st-badge review"
												>◆ {t('{n} À RELIRE', { n: r.reviewCount })}</span
											>
										{/if}
									</div>
								{/if}
								{#if latest}
									<div class="small-commit">
										<span class="small-sha">{latest.sha}</span>
										<span class="small-msg cw-clip"><span>{latest.message}</span></span>
									</div>
								{/if}
							</li>
						{/if}
					{/each}

					{#if smallPlan.overflow}
						{@const ov = smallPlan.overflow}
						{@const ovNames = ov.repos.map((r) => r.id).join(', ')}
						<li use:marquee={ov.hasAction ? overflowDetail(ov) : ovNames}>
							<button
								bind:this={moreBtn}
								type="button"
								class="small-more-btn"
								class:has-action={ov.hasAction}
								popovertarget="{uid}-more"
							>
								<strong>
									{#if ov.hasAction}
										{t('+{n} à voir', { n: ov.count })}
									{:else}
										{t({ one: '+{n} calme', other: '+{n} calmes' }, { n: ov.count })}
									{/if}
								</strong>
								<span class="small-more-names cw-clip">
									<span>{ov.hasAction ? overflowDetail(ov) : ovNames}</span>
								</span>
							</button>
							<div
								bind:this={morePop}
								id="{uid}-more"
								popover
								role="dialog"
								class="cw-panel cw-menu more-popover"
								aria-label={ov.hasAction ? t('Autres dépôts à voir') : t('Autres dépôts calmes')}
								onbeforetoggle={placeMore}
								ontoggle={onMoreToggle}
							>
								<div class="more-pop-head">
									<h3 class="cw-tag">
										{ov.hasAction
											? t('+{n} À VOIR', { n: ov.count })
											: t({ one: '+{n} CALME', other: '+{n} CALMES' }, { n: ov.count })}
									</h3>
									<button
										type="button"
										class="cw-card-action"
										popovertarget="{uid}-more"
										popovertargetaction="hide"
										>{t('FERMER')} <span aria-hidden="true">✕</span></button
									>
								</div>
								<ul class="more-pop-list">
									{#each ov.repos as hr (hr.id)}
										{@const hlink = safeLink(hr.href)}
										<li class="more-pop-item" class:is-action={repoNeedsAction(hr)}>
											<span class="cw-dot" data-state={dotState(hr)} aria-hidden="true"></span>
											{#if hlink}
												<a href={hlink} target="_blank" rel="noopener noreferrer" class="repo"
													>{hr.id}</a
												>
											{:else}
												<span class="repo">{hr.id}</span>
											{/if}
											{#if hr.mainCi === 'fail'}
												<span class="st-badge fail">× {t('ÉCHEC')}</span>
											{:else if hr.mainCi === 'running'}
												<span class="st-badge review"
													><span
														class="cw-dot"
														data-state="running"
														style="--dot-size:7px"
														aria-hidden="true"
													></span>
													{t('EN COURS')}</span
												>
											{/if}
											{#if hr.conflictCount > 0}
												<span class="st-badge warn">▲ {hr.conflictCount}</span>
											{/if}
											{#if hr.reviewCount > 0}
												<span class="st-badge review">◆ {hr.reviewCount}</span>
											{/if}
											<span class="small-age">{shortAge(hr.commits[0]?.at)}</span>
										</li>
									{/each}
								</ul>
							</div>
						</li>
					{/if}
				</ul>
			</div>
		{:else if inOverview && resolvedView === 'tiles'}
			<!-- ==================== VUE D'ENSEMBLE M1 : TUILES ==================== -->
			<div class="tiles-room" bind:clientWidth={roomW} bind:clientHeight={roomH}>
				<GitTilesView
					{repos}
					{hidden}
					{uid}
					{rootFontPx}
					{fontsTick}
					{isCoarse}
					outside={isOutside}
					{roomW}
					{roomH}
					onopen={openRepoDetail}
				/>
			</div>
			{#if activeData?.note}
				<p class="card-note m-0 font-mono" role="status">{activeData.note}</p>
			{/if}
		{:else if inOverview && resolvedView === 'table'}
			<!-- ==================== VUE D'ENSEMBLE M2 : TABLEAU ==================== -->
			<GitTableView
				{repos}
				{hidden}
				{uid}
				{rootFontPx}
				{fontsTick}
				{isCoarse}
				onopen={openRepoDetail}
			/>
			{#if activeData?.note}
				<p class="card-note m-0 font-mono" role="status">{activeData.note}</p>
			{/if}
		{:else if activeRepo}
			<!-- ==================== GRANDE CARTE (étroite 560–999 px ou large >= 1000 px) ==================== -->
			{#if mode === 'narrow' && hasNarrowDetailsTab}
				<div class="narrow-bar">
					<div class="cw-chain" role="tablist" aria-label={t('Vues de la carte')}>
						<button
							type="button"
							role="tab"
							class="cw-chain-item"
							aria-selected={narrowTab === 'overview'}
							tabindex={narrowTab === 'overview' ? 0 : -1}
							onclick={() => (narrowTab = 'overview')}
							onkeydown={(ev) =>
								onTabKey(ev, ['overview', 'details'], 0, (id) => {
									narrowTab = /** @type {'overview' | 'details'} */ (id);
								})}>{t('APERÇU')}</button
						>
						<button
							type="button"
							role="tab"
							class="cw-chain-item"
							aria-selected={narrowTab === 'details'}
							tabindex={narrowTab === 'details' ? 0 : -1}
							onclick={() => (narrowTab = 'details')}
							onkeydown={(ev) =>
								onTabKey(ev, ['overview', 'details'], 1, (id) => {
									narrowTab = /** @type {'overview' | 'details'} */ (id);
								})}>{narrowDetailsLabel}</button
						>
					</div>
				</div>
			{/if}

			{#snippet repoIdentityBlock(/** @type {boolean} */ compactHead)}
				<div class="repo-block" class:is-narrow-head={compactHead}>
					{#if !compactHead}
						<div class="sec-head">
							<b>{t('Dépôt')}</b>
							<span class="rule"></span>
							<span class="meta">{t('branche {branch}', { branch: activeRepo.branch })}</span>
						</div>
					{/if}
					<div class="cw-socle repo-strip" class:is-compact-head={compactHead}>
						<div class="repo-id">
							<ServiceLogo id="github" />
							{#if safeLink(activeRepo.href)}
								<a
									class="repo-full"
									href={safeLink(activeRepo.href)}
									target="_blank"
									rel="noopener noreferrer"
								>
									<span class="owner">{activeRepo.owner}/</span>{activeRepo.name}
								</a>
							{:else}
								<span class="repo-full">
									<span class="owner">{activeRepo.owner}/</span>{activeRepo.name}
								</span>
							{/if}
						</div>
						<div class="repo-facts">
							{#if activeRepo.release}
								<span class="repo-fact">
									{#if !compactHead}<span>{t('VERSION')}</span>{/if}
									{#if safeLink(activeRepo.release.href)}
										<a
											class="rel-val"
											href={safeLink(activeRepo.release.href)}
											target="_blank"
											rel="noopener noreferrer">{activeRepo.release.tag}</a
										>
									{:else}
										<strong class="rel-val">{activeRepo.release.tag}</strong>
									{/if}
									{#if activeRepo.release.prerelease}
										<span class="pre-badge">{t('pré-version')}</span>
									{/if}
									{#if !compactHead && activeRepo.release.publishedAt}
										<span
											>({t('il y a {age}', {
												age: shortAge(activeRepo.release.publishedAt)
											})})</span
										>
									{/if}
								</span>
							{/if}
							{#if activeRepo.openIssues !== null}
								<span class="repo-fact">
									{#if compactHead}
										<span
											>{t(
												{ one: '{n} issue', other: '{n} issues' },
												{ n: fmtInt(activeRepo.openIssues) }
											)}</span
										>
									{:else}
										<span>{t('ISSUES')}</span>
										<strong>{fmtInt(activeRepo.openIssues)}</strong>
									{/if}
								</span>
							{/if}
							{#if activeRepo.stars !== null}
								<span class="repo-fact">
									{#if !compactHead}<span>{t('ÉTOILES')}</span>{/if}
									<strong>★ {fmtInt(activeRepo.stars)}</strong>
								</span>
							{/if}
						</div>
					</div>
				</div>
			{/snippet}

			{#snippet trafficQuietBlock()}
				<p class="traffic-quiet-note m-0 font-mono">
					{#if activeRepo.traffic?.noToken}
						{t(
							'Trafic 14 j masqué · exige un jeton avec le droit facultatif « Administration : read ».'
						)}
					{:else}
						{t(
							'Trafic 14 j masqué · droit facultatif « Administration : read » absent sur ce dépôt.'
						)}
					{/if}
				</p>
			{/snippet}

			{#snippet commitsBlock()}
				<div class="block" data-sec="commits">
					<div class="sec-head">
						<b>{t('Derniers commits')}</b>
						<span class="rule"></span>
						<span class="meta">
							{t('branche {branch}', { branch: activeRepo.branch })}
							{#if hiddenCommits > 0}
								· {t({ one: '+{n} commit', other: '+{n} commits' }, { n: hiddenCommits })}
							{/if}
						</span>
					</div>
					{#if visibleCommits.length}
						<ul class="commit-list">
							{#each visibleCommits as c (c.sha + (c.at ?? ''))}
								{@const cLink = safeLink(c.href)}
								<li class="commit-row" class:commit-fail={c.ci === 'fail'} data-search>
									<span
										class="commit-status"
										class:st-fail={c.ci === 'fail'}
										class:st-running={c.ci === 'running'}
										class:st-ok={c.ci === 'ok'}
										class:st-muted={c.ci !== 'fail' && c.ci !== 'running' && c.ci !== 'ok'}
									>
										<span
											class="cw-dot"
											data-state={c.ci === 'fail'
												? 'off'
												: c.ci === 'running'
													? 'running'
													: c.ci === 'ok'
														? 'ok'
														: 'quiet'}
											style="--dot-size:8px"
											aria-hidden="true"
										></span>
										<span
											>{c.ci === 'fail'
												? t('ÉCHEC')
												: c.ci === 'running'
													? t('EN COURS')
													: c.ci === 'ok'
														? t('OK')
														: t('SANS CI')}</span
										>
									</span>
									{#if cLink}
										<a class="commit-sha" href={cLink} target="_blank" rel="noopener noreferrer"
											>{c.sha}</a
										>
									{:else}
										<span class="commit-sha">{c.sha}</span>
									{/if}
									<div class="commit-main">
										<span class="commit-msg">{c.message}</span>
										<span class="commit-meta">
											{#if c.author}<span>@{c.author}</span><span aria-hidden="true">·</span>{/if}
											<span>{t('il y a {age}', { age: shortAge(c.at) })}</span>
										</span>
									</div>
								</li>
							{/each}
						</ul>
					{:else}
						<div class="empty-state">
							<span class="cw-dot" data-state="quiet" aria-hidden="true"></span>
							<span>{t('Aucun commit récent.')}</span>
						</div>
					{/if}
				</div>
			{/snippet}

			<div
				class="large-grid"
				class:is-narrow={mode === 'narrow'}
				data-narrow-tab={mode === 'narrow' ? narrowTab : 'all'}
				style:--git-scale={largeCounts.rowScale}
				bind:this={largeGridEl}
				bind:clientHeight={gridHeight}
				bind:clientWidth={gridWidth}
			>
				{#if mode === 'wide'}
					<!-- COLONNE GAUCHE (ordre DOM = ordre visible et de tabulation) : Dépôt -> Activité -> Trafic ou Derniers commits -->
					<div class="col-left">
						{@render repoIdentityBlock(false)}

						{#if showActivity}
							<ActivityMatrix
								activity={activeRepo.activity}
								weeks={activityWeeks}
								compact={trafficVisible && effectiveGridHeight > 0 && effectiveGridHeight < 480}
								scale={largeCounts.actScale}
							/>
						{/if}

						{#if trafficVisible && activeRepo.traffic}
							<TrafficView
								traffic={activeRepo.traffic}
								maxItems={largeCounts.maxTrafficItems}
								allowGrow={!isMeasuring && !commitsOnLeft}
							/>
						{:else if trafficQuietNote}
							{@render trafficQuietBlock()}
						{/if}

						{#if commitsOnLeft}
							{@render commitsBlock()}
						{/if}
					</div>

					<!-- COLONNE DROITE : Actions récentes -> Pull Requests ouvertes -> (Derniers commits si Trafic à gauche) -->
					<div class="col-right">
						<!-- 1. ACTIONS RÉCENTES -->
						<div class="block" data-sec="runs">
							<div class="sec-head">
								<b>{t('Actions récentes')}</b>
								<span class="rule"></span>
								<span class="meta">
									{#if activeRepo.mainCi === 'fail'}
										<span class="bad">{t('1 échec main')}</span> ·
									{/if}
									{t('{n} exéc.', { n: activeRepo.runs.length })}
									{#if hiddenRuns > 0}
										· {t({ one: '+{n} action', other: '+{n} actions' }, { n: hiddenRuns })}
									{/if}
								</span>
							</div>
							{#if sortedRuns.length}
								<ul class="runs-list">
									{#each sortedRuns as run (run.id)}
										{@const isMainFail = run.isMain && run.status === 'fail'}
										{@const isBranchFail = !run.isMain && run.status === 'fail'}
										{@const isRunning = run.status === 'running'}
										{@const rLink = safeLink(run.href)}
										{@const runDot = isMainFail
											? 'off'
											: isBranchFail
												? 'warn'
												: isRunning
													? 'running'
													: run.status === 'ok'
														? 'ok'
														: 'quiet'}
										{@const showTitle = Boolean(run.title && run.title !== run.name)}
										<li
											class="run-row"
											class:main-fail={isMainFail}
											class:branch-fail={isBranchFail}
											class:is-running={isRunning}
											data-search
										>
											<span class="cw-dot" data-state={runDot} aria-hidden="true"></span>
											<div class="run-info">
												<div class="run-top">
													{#if rLink}
														<a
															class="run-name"
															href={rLink}
															target="_blank"
															rel="noopener noreferrer">{run.name}</a
														>
													{:else}
														<span class="run-name">{run.name}</span>
													{/if}
													<span class="run-branch">{run.branch}</span>
													{#if isMainFail}
														<span class="st-badge fail">× {t('ÉCHEC')}</span>
													{:else if isBranchFail}
														<span class="st-badge warn">▲ {t('ÉCHEC')}</span>
													{:else if isRunning}
														<span class="st-badge review"
															><span
																class="cw-dot"
																data-state="running"
																style="--dot-size:7px"
																aria-hidden="true"
															></span>
															{t('EN COURS')}</span
														>
													{:else if run.status === 'ok'}
														<span class="st-badge ok">● {t('OK')}</span>
													{:else if run.status === 'cancelled'}
														<span class="st-badge muted">○ {t('ANNULÉ')}</span>
													{:else}
														<span class="st-badge muted">○ —</span>
													{/if}
													{#if showTitle && run.sha}
														<span class="run-sub">{run.sha}</span>
													{/if}
												</div>
												{#if showTitle}
													<span class="run-title">{run.title}</span>
												{:else if run.sha}
													<span class="run-sub">{t('commit {sha}', { sha: run.sha })}</span>
												{/if}
											</div>
											<div class="run-right">
												{#if run.durationSec}
													<span class="run-dur">{formatRunDuration(run.durationSec)}</span>
												{/if}
												<span class="run-age">{t('il y a {age}', { age: shortAge(run.at) })}</span>
											</div>
										</li>
									{/each}
								</ul>
							{:else}
								<div class="empty-state">
									<span class="cw-dot" data-state="quiet" aria-hidden="true"></span>
									<span>{t('Aucune GitHub Action détectée sur ce dépôt.')}</span>
								</div>
							{/if}
						</div>

						<!-- 2. PULL REQUESTS OUVERTES -->
						<div class="block" data-sec="prs">
							<div class="sec-head">
								<b>{t('Pull Requests ouvertes')}</b>
								<span class="rule"></span>
								<span
									class="meta"
									title={activeRepo.prCount > 0 && activeRepo.conflictsUnchecked > 0
										? t('conflits non vérifiés')
										: undefined}
								>
									{t({ one: '{n} ouverte', other: '{n} ouvertes' }, { n: activeRepo.prs.length })}
									{#if activeRepo.conflictCount}
										· <span class="warn"
											>{t(
												{ one: '{n} conflit', other: '{n} conflits' },
												{ n: activeRepo.conflictCount }
											)}</span
										>
									{/if}
									{#if activeRepo.reviewCount}
										· {t('{n} à relire', { n: activeRepo.reviewCount })}
									{/if}
									{#if hiddenPrs > 0}
										· {t('+{n} PR', { n: hiddenPrs })}
									{/if}
								</span>
							</div>
							{#if visiblePrs.length}
								<ul class="pr-list">
									{#each visiblePrs as pr (pr.number)}
										{@const pLink = safeLink(pr.href)}
										<li
											class="pr-row"
											class:pr-conflict={pr.conflict}
											class:pr-review={!pr.conflict && pr.reviewRequested}
											class:pr-draft={pr.draft}
											title={pr.conflictChecked === false ? t('conflits non vérifiés') : undefined}
											data-search
										>
											<div class="pr-top">
												<span class="pr-num">#{pr.number}</span>
												{#if pLink}
													<a class="pr-title" href={pLink} target="_blank" rel="noopener noreferrer"
														>{pr.title}</a
													>
												{:else}
													<span class="pr-title">{pr.title}</span>
												{/if}
											</div>
											<div class="pr-bottom">
												<div class="pr-badges">
													{#if pr.conflict}
														<span class="st-badge warn">▲ {t('CONFLIT')}</span>
													{/if}
													{#if pr.checks === 'fail'}
														<span class="st-badge fail">× {t('ACTIONS ÉCHOUÉES')}</span>
													{/if}
													{#if pr.checks === 'pending' && !pr.draft}
														<span class="st-badge review"
															><span
																class="cw-dot"
																data-state="running"
																style="--dot-size:7px"
																aria-hidden="true"
															></span>
															{t('ACTIONS EN COURS')}</span
														>
													{/if}
													{#if pr.reviewRequested}
														<span class="st-badge review">◆ {t('À RELIRE')}</span>
													{/if}
													{#if pr.checks === 'ok' && !pr.draft}
														<span class="st-badge ok">● {t('ACTIONS OK')}</span>
													{/if}
													{#if pr.draft}
														<span class="st-badge muted">○ {t('BROUILLON')}</span>
													{/if}
												</div>
												<span class="pr-meta">
													{#if pr.author}<span>@{pr.author}</span><span aria-hidden="true"
															>{' · '}</span
														>{/if}<span>{t('il y a {age}', { age: shortAge(pr.at) })}</span>
												</span>
											</div>
										</li>
									{/each}
								</ul>
							{:else}
								<div class="empty-state">
									<span class="cw-dot" data-state="quiet" aria-hidden="true"></span>
									<span>{t('Aucune Pull Request ouverte.')}</span>
								</div>
							{/if}
						</div>

						<!-- 3. DERNIERS COMMITS (en colonne droite quand le Trafic occupe la colonne gauche) -->
						{#if !commitsOnLeft}
							{@render commitsBlock()}
						{/if}
					</div>
				{:else if narrowTab === 'overview'}
					<!-- MODE ÉTROIT (560–999 px) · APERÇU : Dépôt en haut -> Activité si la hauteur le permet -> Actions -> PR -> Commits -->
					<div class="col-narrow">
						{@render repoIdentityBlock(true)}

						{#if largeCounts.inlineActivity}
							<ActivityMatrix
								activity={activeRepo.activity}
								weeks={activityWeeks}
								compact={true}
								scale={largeCounts.actScale}
							/>
						{/if}

						<div class="block" data-sec="runs">
							<div class="sec-head">
								<b>{t('Actions récentes')}</b>
								<span class="rule"></span>
								<span class="meta">
									{#if activeRepo.mainCi === 'fail'}
										<span class="bad">{t('1 échec main')}</span> ·
									{/if}
									{t('{n} exéc.', { n: activeRepo.runs.length })}
									{#if hiddenRuns > 0}
										· {t({ one: '+{n} action', other: '+{n} actions' }, { n: hiddenRuns })}
									{/if}
								</span>
							</div>
							{#if sortedRuns.length}
								<ul class="runs-list">
									{#each sortedRuns as run (run.id)}
										{@const isMainFail = run.isMain && run.status === 'fail'}
										{@const isBranchFail = !run.isMain && run.status === 'fail'}
										{@const isRunning = run.status === 'running'}
										{@const rLink = safeLink(run.href)}
										{@const runDot = isMainFail
											? 'off'
											: isBranchFail
												? 'warn'
												: isRunning
													? 'running'
													: run.status === 'ok'
														? 'ok'
														: 'quiet'}
										{@const showTitle = Boolean(run.title && run.title !== run.name)}
										<li
											class="run-row"
											class:main-fail={isMainFail}
											class:branch-fail={isBranchFail}
											class:is-running={isRunning}
											data-search
										>
											<span class="cw-dot" data-state={runDot} aria-hidden="true"></span>
											<div class="run-info">
												<div class="run-top">
													{#if rLink}
														<a
															class="run-name"
															href={rLink}
															target="_blank"
															rel="noopener noreferrer">{run.name}</a
														>
													{:else}
														<span class="run-name">{run.name}</span>
													{/if}
													<span class="run-branch">{run.branch}</span>
													{#if isMainFail}
														<span class="st-badge fail">× {t('ÉCHEC')}</span>
													{:else if isBranchFail}
														<span class="st-badge warn">▲ {t('ÉCHEC')}</span>
													{:else if isRunning}
														<span class="st-badge review"
															><span
																class="cw-dot"
																data-state="running"
																style="--dot-size:7px"
																aria-hidden="true"
															></span>
															{t('EN COURS')}</span
														>
													{:else if run.status === 'ok'}
														<span class="st-badge ok">● {t('OK')}</span>
													{:else if run.status === 'cancelled'}
														<span class="st-badge muted">○ {t('ANNULÉ')}</span>
													{:else}
														<span class="st-badge muted">○ —</span>
													{/if}
													{#if showTitle && run.sha}
														<span class="run-sub">{run.sha}</span>
													{/if}
												</div>
												{#if showTitle}
													<span class="run-title">{run.title}</span>
												{:else if run.sha}
													<span class="run-sub">{t('commit {sha}', { sha: run.sha })}</span>
												{/if}
											</div>
											<div class="run-right">
												{#if run.durationSec}
													<span class="run-dur">{formatRunDuration(run.durationSec)}</span>
												{/if}
												<span class="run-age">{t('il y a {age}', { age: shortAge(run.at) })}</span>
											</div>
										</li>
									{/each}
								</ul>
							{:else}
								<div class="empty-state">
									<span class="cw-dot" data-state="quiet" aria-hidden="true"></span>
									<span>{t('Aucune GitHub Action détectée sur ce dépôt.')}</span>
								</div>
							{/if}
						</div>

						<div class="block" data-sec="prs">
							<div class="sec-head">
								<b>{t('Pull Requests ouvertes')}</b>
								<span class="rule"></span>
								<span
									class="meta"
									title={activeRepo.prCount > 0 && activeRepo.conflictsUnchecked > 0
										? t('conflits non vérifiés')
										: undefined}
								>
									{t({ one: '{n} ouverte', other: '{n} ouvertes' }, { n: activeRepo.prs.length })}
									{#if activeRepo.conflictCount}
										· <span class="warn"
											>{t(
												{ one: '{n} conflit', other: '{n} conflits' },
												{ n: activeRepo.conflictCount }
											)}</span
										>
									{/if}
									{#if activeRepo.reviewCount}
										· {t('{n} à relire', { n: activeRepo.reviewCount })}
									{/if}
									{#if hiddenPrs > 0}
										· {t('+{n} PR', { n: hiddenPrs })}
									{/if}
								</span>
							</div>
							{#if visiblePrs.length}
								<ul class="pr-list">
									{#each visiblePrs as pr (pr.number)}
										{@const pLink = safeLink(pr.href)}
										<li
											class="pr-row"
											class:pr-conflict={pr.conflict}
											class:pr-review={!pr.conflict && pr.reviewRequested}
											class:pr-draft={pr.draft}
											title={pr.conflictChecked === false ? t('conflits non vérifiés') : undefined}
											data-search
										>
											<div class="pr-top">
												<span class="pr-num">#{pr.number}</span>
												{#if pLink}
													<a class="pr-title" href={pLink} target="_blank" rel="noopener noreferrer"
														>{pr.title}</a
													>
												{:else}
													<span class="pr-title">{pr.title}</span>
												{/if}
											</div>
											<div class="pr-bottom">
												<div class="pr-badges">
													{#if pr.conflict}
														<span class="st-badge warn">▲ {t('CONFLIT')}</span>
													{/if}
													{#if pr.checks === 'fail'}
														<span class="st-badge fail">× {t('ACTIONS ÉCHOUÉES')}</span>
													{/if}
													{#if pr.checks === 'pending' && !pr.draft}
														<span class="st-badge review"
															><span
																class="cw-dot"
																data-state="running"
																style="--dot-size:7px"
																aria-hidden="true"
															></span>
															{t('ACTIONS EN COURS')}</span
														>
													{/if}
													{#if pr.reviewRequested}
														<span class="st-badge review">◆ {t('À RELIRE')}</span>
													{/if}
													{#if pr.checks === 'ok' && !pr.draft}
														<span class="st-badge ok">● {t('ACTIONS OK')}</span>
													{/if}
													{#if pr.draft}
														<span class="st-badge muted">○ {t('BROUILLON')}</span>
													{/if}
												</div>
												<span class="pr-meta">
													{#if pr.author}<span>@{pr.author}</span><span aria-hidden="true"
															>{' · '}</span
														>{/if}<span>{t('il y a {age}', { age: shortAge(pr.at) })}</span>
												</span>
											</div>
										</li>
									{/each}
								</ul>
							{:else}
								<div class="empty-state">
									<span class="cw-dot" data-state="quiet" aria-hidden="true"></span>
									<span>{t('Aucune Pull Request ouverte.')}</span>
								</div>
							{/if}
						</div>

						{@render commitsBlock()}
					</div>
				{:else}
					<!-- MODE ÉTROIT · 2e ONGLET (Activité si pas inline + Trafic / note 403) -->
					<div class="col-narrow">
						{@render repoIdentityBlock(true)}

						{#if showActivity && !largeCounts.inlineActivity}
							<ActivityMatrix
								activity={activeRepo.activity}
								weeks={activityWeeks}
								scale={largeCounts.actScale}
							/>
						{/if}

						{#if trafficVisible && activeRepo.traffic}
							<TrafficView
								traffic={activeRepo.traffic}
								maxItems={largeCounts.maxTrafficItems}
								allowGrow={!isMeasuring}
							/>
						{:else if trafficQuietNote}
							{@render trafficQuietBlock()}
						{/if}
					</div>
				{/if}
			</div>

			{#if activeData?.note}
				<p class="card-note m-0 font-mono" role="status">{activeData.note}</p>
			{/if}
		{/if}
	</Panel>

	{#if openedRepoId && returnPos}
		<button
			type="button"
			class="click-return-btn font-mono"
			style:left="{returnPos.x}px"
			style:top="{returnPos.y}px"
			onclick={closeRepoDetail}
		>
			<span aria-hidden="true">←</span>
			<span>{t('TOUS LES DÉPÔTS')}</span>
		</button>
	{/if}
</div>

<style>
	.git-host {
		--git-red-text: #ff6b6b;
		position: relative;
		display: flex;
		flex-direction: column;
		flex: 1 1 0;
		min-width: 0;
		min-height: 0;
		height: 100%;
	}
	.click-return-btn {
		position: absolute;
		z-index: 12;
		transform: translate(-50%, -50%);
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		min-height: 2.2rem;
		padding: 0.32rem 0.78rem;
		border: 1px solid var(--acc);
		background: color-mix(in srgb, #000 88%, var(--acc));
		color: var(--acc);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		white-space: nowrap;
		cursor: pointer;
		box-shadow: 0 10px 28px rgb(0 0 0 / 0.85);
	}
	.click-return-btn:hover,
	.click-return-btn:focus-visible {
		background: var(--acc);
		color: #000;
	}
	@media (pointer: coarse) {
		.click-return-btn {
			min-height: max(2.75rem, 44px);
		}
	}
	.git-host :global(.cw-dot[data-state='off']) {
		--dot: var(--color-red);
	}
	.git-host :global(.cw-dot[data-state='warn']) {
		--dot: var(--color-warn);
	}
	.git-host :global(.cw-dot[data-state='ok']) {
		--dot: var(--color-green);
	}
	.git-host :global(.cw-dot[data-state='running']) {
		--dot: var(--sec);
	}
	@media (prefers-reduced-motion: no-preference) {
		.git-host :global(.cw-dot[data-state='running']) {
			animation: cw-pulse 1.8s ease-in-out infinite;
		}
	}
	.git-host :global(.cw-dot[data-state='quiet']) {
		--dot: var(--color-label);
		background: transparent;
		box-shadow: inset 0 0 0 1.5px var(--color-label);
	}
	:global(.git-panel) {
		gap: 0.65rem;
		overflow: hidden;
	}
	:global(.git-panel .panel-body) {
		display: flex;
		flex-direction: column;
		flex: 1 1 0;
		min-width: 0;
		min-height: 0;
		gap: 0.55rem;
		overflow: hidden;
	}
	.git-aside {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.45rem;
		font-size: 0.72rem;
		color: var(--color-label);
		white-space: nowrap;
	}
	.git-aside .bad {
		color: var(--git-red-text);
		font-weight: 700;
	}
	.git-aside .warn {
		color: var(--color-warn);
		font-weight: 700;
	}
	.git-aside .act {
		color: var(--sec);
		font-weight: 700;
	}
	.aside-running {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.pre-badge {
		display: inline-flex;
		align-items: center;
		padding: 0.04rem 0.32rem;
		border: 1px solid color-mix(in srgb, var(--acc) 55%, transparent);
		background: color-mix(in srgb, var(--acc) 10%, #000);
		color: var(--acc);
		font-family: var(--font-mono);
		font-size: 0.64rem;
		font-weight: 600;
		letter-spacing: 0.03em;
		white-space: nowrap;
	}
	.git-aside .good {
		color: var(--color-green);
		font-weight: 700;
	}
	.branch-pill {
		padding: 0.08rem 0.4rem;
		border: 1px solid var(--color-line);
		color: var(--color-bright);
		background: rgb(255 255 255 / 0.04);
	}
	.repo-tabs {
		max-width: 100%;
	}
	.tab-mark {
		font-weight: 700;
		font-size: 0.72rem;
		line-height: 1;
	}
	.cw-chain-item:not([aria-selected='true']) .tab-mark.fail {
		color: var(--git-red-text);
	}
	.cw-chain-item:not([aria-selected='true']) .tab-mark.warn {
		color: var(--color-warn);
	}
	.cw-chain-item:not([aria-selected='true']) .tab-mark.review {
		color: var(--sec);
	}
	.cw-chain-item:not([aria-selected='true']) .tab-mark.ok {
		color: var(--color-green);
	}
	.cw-chain-item:not([aria-selected='true']) .tab-mark.quiet {
		color: var(--color-label);
	}

	/* Badges d'état (forme + texte, contraste >= 4.5:1) */
	.st-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.08rem 0.4rem;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		font-weight: 700;
		line-height: 1.25;
		letter-spacing: 0.04em;
		white-space: nowrap;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.04);
		color: var(--color-ink);
	}
	.st-badge.fail {
		border-color: color-mix(in srgb, var(--color-red) 75%, transparent);
		background: color-mix(in srgb, var(--color-red) 16%, #000);
		color: var(--git-red-text);
	}
	.st-badge.warn {
		border-color: color-mix(in srgb, var(--color-warn) 75%, transparent);
		background: color-mix(in srgb, var(--color-warn) 14%, #000);
		color: var(--color-warn);
	}
	.st-badge.ok {
		border-color: color-mix(in srgb, var(--color-green) 55%, transparent);
		background: color-mix(in srgb, var(--color-green) 11%, #000);
		color: var(--color-green);
	}
	.st-badge.review {
		border-color: color-mix(in srgb, var(--sec) 70%, transparent);
		background: color-mix(in srgb, var(--sec) 13%, #000);
		color: var(--sec);
	}
	.st-badge.muted {
		border-color: var(--color-line);
		background: transparent;
		color: var(--color-label);
		font-weight: 500;
	}

	/* ==================== PETITE CARTE ==================== */
	.small-wrap {
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		container-type: inline-size;
		container-name: git-small;
	}
	.small-list {
		list-style: none;
		margin: 0;
		padding: 0;
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		min-width: 0;
		overflow: hidden;
	}
	.small-row {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0.38rem 0.56rem 0.44rem 0.62rem;
		min-height: 2.75rem;
		min-width: 0;
		border-left: 2px solid var(--color-line);
		border-bottom: 1px solid var(--color-line-soft);
		background: rgb(255 255 255 / 0.02);
		transition: background-color 0.12s;
	}
	.small-row:hover,
	.small-row:focus-within {
		background: rgb(255 255 255 / 0.055);
	}
	.small-row.is-fail {
		border-left: 3px solid var(--color-red);
		background: color-mix(in srgb, var(--color-red) 9%, #000);
		box-shadow: var(
			--no-glow,
			inset 3px 0 12px -4px color-mix(in srgb, var(--color-red) 55%, transparent)
		);
	}
	.small-row.is-review {
		border-left: 3px solid var(--sec);
		background: color-mix(in srgb, var(--sec) 5%, #000);
	}
	.small-row.is-conflict {
		border-left: 3px solid var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 6%, #000);
	}
	.small-row.is-quiet {
		border-left-color: var(--color-line-soft);
		background: transparent;
	}
	.small-top {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: nowrap;
		min-width: 0;
	}
	.small-repo {
		flex: 1 1 0;
		font-family: var(--font-display);
		font-size: 0.94rem;
		font-weight: 700;
		letter-spacing: 0.02em;
		color: var(--color-bright);
		line-height: 1.2;
		text-decoration: none;
		white-space: nowrap;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	a.small-repo:hover,
	a.small-repo:focus-visible {
		color: var(--acc);
		text-decoration: underline;
	}
	.small-row.is-quiet .small-repo {
		color: var(--color-ink);
	}
	.small-repo .owner {
		color: var(--color-label);
		font-weight: 500;
	}
	.small-pills {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		flex-wrap: nowrap;
		flex-shrink: 0;
	}
	.small-commit-meta {
		display: flex;
		align-items: center;
		gap: 5px;
		flex-wrap: wrap;
		padding-left: 16px;
	}
	.small-commit {
		display: flex;
		align-items: baseline;
		gap: 6px;
		font-family: var(--font-mono);
		font-size: 0.72rem;
		line-height: 1.42;
		padding-left: 16px;
		padding-bottom: 1px;
		min-width: 0;
	}
	.small-sha {
		color: var(--sec);
		flex: none;
		font-weight: 500;
	}
	.small-row.is-quiet .small-sha {
		color: var(--color-label);
	}
	.small-msg {
		color: var(--color-ink);
		flex: 1 1 0;
		min-width: 0;
		padding-bottom: 1px;
	}
	.small-row.is-fail .small-msg {
		color: var(--color-bright);
	}
	.small-age {
		color: var(--color-label);
		flex: none;
		white-space: nowrap;
		font-family: var(--font-mono);
		font-size: 0.7rem;
	}
	.small-row.is-fail .small-age {
		color: var(--git-red-text);
		font-weight: 700;
	}
	/* Ligne condensée sur 1 rangée (calmes ou actions quand la hauteur manque) */
	.small-row.is-condensed {
		flex-direction: row;
		align-items: center;
		gap: 0.38rem;
		padding: 0.18rem 0.56rem 0.18rem 0.62rem;
		min-height: 2.15rem;
	}
	.small-row.is-condensed .small-repo {
		flex: 1 1 0;
	}
	@container git-small (max-width: 360px) {
		.small-repo .owner {
			display: none;
		}
		.small-row .st-badge {
			padding: 0.05rem 0.28rem;
			font-size: 0.64rem;
		}
		.small-row.is-condensed.has-multi-badges .small-age {
			display: none;
		}
	}
	.small-more-btn {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		width: 100%;
		min-height: 2.25rem;
		padding: 0 0.62rem;
		border: 1px dashed var(--color-line);
		background: rgb(255 255 255 / 0.02);
		font-family: var(--font-mono);
		font-size: 0.72rem;
		color: var(--color-label);
		text-align: left;
		cursor: pointer;
		min-width: 0;
	}
	@media (pointer: coarse) {
		.small-row,
		.small-row.is-condensed,
		.small-more-btn {
			min-height: max(2.75rem, 44px);
		}
	}
	.small-more-btn.has-action {
		border-color: color-mix(in srgb, var(--color-warn) 70%, transparent);
		background: color-mix(in srgb, var(--color-warn) 7%, #000);
	}
	.small-more-btn:hover,
	.small-more-btn:focus-visible {
		border-color: var(--sec);
		color: var(--color-bright);
		background: rgb(255 255 255 / 0.06);
	}
	.small-more-btn strong {
		color: var(--color-bright);
		white-space: nowrap;
		flex: none;
	}
	.small-more-names {
		flex: 1 1 0;
		min-width: 0;
		text-align: right;
		color: var(--color-label);
	}
	.more-popover {
		position: fixed;
		inset: auto;
		width: min(24rem, calc(100vw - 1.5rem));
		margin: 0;
		border: 0;
		--edge-c: var(--sec);
		--card-bg: #08080c;
		color: var(--color-ink);
		box-shadow: 0 14px 36px rgb(0 0 0 / 0.9);
	}
	.more-popover:not(:popover-open) {
		display: none;
	}
	.more-popover:popover-open {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}
	.more-pop-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding-bottom: 0.5rem;
		border-bottom: 1px solid var(--color-line);
	}
	.more-pop-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		max-height: 60vh;
		overflow-y: auto;
	}
	.more-pop-item {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.35rem 0.5rem;
		border-left: 2px solid var(--color-line);
		font-family: var(--font-mono);
		font-size: 0.72rem;
	}
	.more-pop-item.is-action {
		border-left-color: var(--color-warn);
	}
	.more-pop-item .repo {
		color: var(--color-bright);
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-decoration: none;
	}
	.more-pop-item a.repo:hover {
		color: var(--acc);
		text-decoration: underline;
	}

	/* ==================== GRANDE CARTE ==================== */
	.narrow-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 0.75rem;
		padding-top: 0.15rem;
		border-top: 1px solid var(--color-line-soft);
	}

	.large-grid {
		--gs: var(--git-scale, 1);
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.12fr);
		gap: 0.9rem;
		align-items: stretch;
		overflow: hidden;
	}
	.large-grid.is-narrow {
		grid-template-columns: minmax(0, 1fr);
		align-items: stretch;
	}
	.col-left,
	.col-right,
	.col-narrow {
		display: flex;
		flex-direction: column;
		gap: calc(0.75rem * var(--gs));
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}
	.block {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		min-width: 0;
	}
	.sec-head {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--color-label);
	}
	.sec-head b {
		color: var(--color-ink);
		font-weight: 700;
		white-space: nowrap;
	}
	.sec-head .rule {
		flex: 1;
		height: 1px;
		background: var(--color-line-soft);
	}
	.sec-head .meta {
		color: var(--color-label);
		text-transform: none;
		letter-spacing: 0.04em;
		white-space: nowrap;
	}
	.sec-head .bad {
		color: var(--git-red-text);
		font-weight: 700;
	}
	.sec-head .warn {
		color: var(--color-warn);
		font-weight: 700;
	}

	/* Actions récentes */
	.runs-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: calc(0.25rem * var(--gs));
	}
	.run-row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.55rem;
		padding: calc(0.32rem * var(--gs)) 0.55rem;
		min-height: calc(2.35rem * var(--gs));
		border-left: 2px solid var(--color-line);
		background: rgb(255 255 255 / 0.02);
		font-family: var(--font-mono);
		font-size: calc(0.72rem * var(--gs));
	}
	.run-row.main-fail {
		border-left: 3px solid var(--color-red);
		background: color-mix(in srgb, var(--color-red) 11%, #000);
		box-shadow: var(
			--no-glow,
			inset 3px 0 14px -4px color-mix(in srgb, var(--color-red) 60%, transparent)
		);
	}
	.run-row.branch-fail {
		border-left: 2px solid var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 5%, #000);
	}
	.run-row.is-running {
		border-left: 2px solid var(--sec);
		background: color-mix(in srgb, var(--sec) 5%, #000);
	}
	.run-info {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}
	.run-top {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-wrap: wrap;
	}
	.run-name {
		font-family: var(--font-display);
		font-size: calc(0.92rem * var(--gs));
		font-weight: 700;
		color: var(--color-bright);
		line-height: 1.2;
		text-decoration: none;
	}
	a.run-name:hover,
	a.run-name:focus-visible {
		color: var(--acc);
		text-decoration: underline;
	}
	.run-branch {
		padding: 0.05rem 0.35rem;
		border: 1px solid var(--color-line);
		color: var(--sec);
		font-size: 0.68rem;
		line-height: 1.3;
	}
	.run-row.main-fail .run-branch {
		border-color: color-mix(in srgb, var(--color-red) 70%, transparent);
		color: var(--color-bright);
		background: color-mix(in srgb, var(--color-red) 25%, #000);
		font-weight: 700;
	}
	.run-title {
		color: var(--color-ink);
		font-family: var(--font-display);
		font-size: calc(0.84rem * var(--gs));
		font-weight: 500;
		line-height: 1.24;
		white-space: normal;
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.run-sub {
		color: var(--color-label);
		font-size: 0.68rem;
		white-space: nowrap;
		flex: none;
	}
	.run-right {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		white-space: nowrap;
	}
	.run-dur {
		color: var(--color-bright);
		font-weight: 500;
	}
	.run-age {
		color: var(--color-label);
	}
	.run-row.main-fail .run-age {
		color: var(--git-red-text);
		font-weight: 700;
	}

	/* Pull Requests */
	.pr-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: calc(0.3rem * var(--gs));
	}
	.pr-row {
		display: flex;
		flex-direction: column;
		gap: calc(0.25rem * var(--gs));
		padding: calc(0.42rem * var(--gs)) 0.6rem;
		min-height: calc(2.5rem * var(--gs));
		border-left: 2px solid var(--color-line);
		background: rgb(255 255 255 / 0.02);
	}
	.pr-row.pr-conflict {
		border-left: 3px solid var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 7%, #000);
	}
	.pr-row.pr-review {
		border-left: 3px solid var(--sec);
		background: color-mix(in srgb, var(--sec) 6%, #000);
	}
	.pr-row.pr-draft {
		border-left-style: dashed;
		border-left-color: var(--color-label);
		background: transparent;
	}
	.pr-top {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		flex-wrap: wrap;
	}
	.pr-num {
		font-family: var(--font-mono);
		font-size: 0.72rem;
		font-weight: 700;
		color: var(--acc);
		flex: none;
	}
	.pr-row.pr-draft .pr-num {
		color: var(--color-label);
	}
	.pr-title {
		font-family: var(--font-display);
		font-size: calc(0.92rem * var(--gs));
		font-weight: 600;
		color: var(--color-bright);
		line-height: 1.25;
		flex: 1;
		min-width: 10rem;
		text-decoration: none;
	}
	a.pr-title:hover,
	a.pr-title:focus-visible {
		color: var(--acc);
		text-decoration: underline;
	}
	.pr-row.pr-draft .pr-title {
		color: var(--color-ink);
	}
	.pr-bottom {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.45rem;
		flex-wrap: wrap;
	}
	.pr-badges {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		flex-wrap: wrap;
	}
	.pr-meta {
		font-family: var(--font-mono);
		font-size: 0.68rem;
		color: var(--color-label);
		white-space: nowrap;
	}

	/* Derniers commits */
	.commit-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: calc(0.2rem * var(--gs));
	}
	.commit-row {
		display: grid;
		grid-template-columns: auto 3.8rem minmax(0, 1fr);
		align-items: start;
		gap: 0.35rem 0.55rem;
		padding: calc(0.35rem * var(--gs)) 0.5rem;
		min-height: calc(2.25rem * var(--gs));
		border-bottom: 1px solid var(--color-line-soft);
	}
	.commit-row:last-child {
		border-bottom: 0;
	}
	.commit-row.commit-fail {
		background: color-mix(in srgb, var(--color-red) 6%, #000);
	}
	.commit-status {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding-top: 2px;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		min-width: 3.9rem;
	}
	.commit-status.st-fail {
		color: var(--git-red-text);
		font-weight: 700;
	}
	.commit-status.st-running {
		color: var(--sec);
		font-weight: 700;
	}
	.commit-status.st-ok {
		color: var(--color-green);
	}
	.commit-status.st-muted {
		color: var(--color-label);
	}
	.commit-sha {
		font-family: var(--font-mono);
		font-size: 0.7rem;
		color: var(--sec);
		padding-top: 2px;
		font-weight: 500;
		text-decoration: none;
	}
	a.commit-sha:hover {
		text-decoration: underline;
	}
	.commit-main {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.commit-msg {
		font-family: var(--font-display);
		font-size: calc(0.88rem * var(--gs));
		font-weight: 600;
		color: var(--color-bright);
		line-height: 1.28;
		overflow-wrap: break-word;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.commit-meta {
		font-family: var(--font-mono);
		font-size: 0.68rem;
		color: var(--color-label);
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.5rem;
	}

	/* Identité du dépôt (en haut à gauche en grande carte, en tête de l'APERÇU en mode étroit) */
	.repo-block {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.repo-strip {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: 0.55rem 0.7rem;
	}
	.repo-strip.is-compact-head {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.35rem 0.8rem;
		padding: 0.45rem 0.7rem;
	}
	.repo-strip.is-compact-head .repo-full {
		font-size: 1rem;
	}
	.repo-id {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}
	.repo-full {
		font-family: var(--font-display);
		font-size: 1.12rem;
		font-weight: 700;
		letter-spacing: 0.03em;
		color: var(--color-bright);
		line-height: 1.15;
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	a.repo-full:hover,
	a.repo-full:focus-visible {
		color: var(--acc);
		text-decoration: underline;
	}
	.repo-full .owner {
		color: var(--color-label);
		font-weight: 500;
	}
	.repo-facts {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.3rem 0.9rem;
		font-family: var(--font-mono);
		font-size: 0.7rem;
		color: var(--color-label);
	}
	.repo-fact {
		display: inline-flex;
		align-items: baseline;
		gap: 0.35rem;
	}
	.repo-fact strong,
	.repo-fact a.rel-val {
		font-family: var(--font-mono);
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--color-bright);
		text-decoration: none;
	}
	.repo-fact .rel-val {
		color: var(--acc);
	}
	.repo-fact a.rel-val:hover {
		text-decoration: underline;
	}

	/* Phrase discrète quand le droit facultatif Administration : read est absent (pas une grande alerte orange) */
	.traffic-quiet-note {
		font-size: 0.68rem;
		color: var(--color-label);
		padding: 0.35rem 0.55rem;
		border-left: 2px solid var(--color-line);
	}
	.card-note {
		flex: 0 0 auto;
		font-size: 0.68rem;
		color: var(--color-label);
		padding-top: 0.25rem;
		border-top: 1px solid var(--color-line-soft);
	}
	.empty-state,
	.empty-card {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.55rem 0.7rem;
		border-left: 2px solid var(--color-line);
		font-family: var(--font-mono);
		font-size: 0.72rem;
		color: var(--color-label);
	}
	.tiles-room {
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
</style>
