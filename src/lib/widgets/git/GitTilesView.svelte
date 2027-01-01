<script>
	import { flushSync, getContext } from 'svelte';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import { repoNeedsAction } from '#lib/providers/git.js';
	import { PLATEAU_GESTURE } from '#lib/ui/panel-context.js';
	import { placeMenu } from '#lib/ui/place-menu.js';
	import {
		activityCells,
		buildSmallOverflow,
		fmtInt,
		formatRunDuration,
		overflowDetail,
		planTileBody,
		planTileGrid,
		shortAge,
		sortGitRepos,
		weeklyTotals12
	} from './layout.js';

	/**
	 * Vue d'ensemble M1 — Tuiles multi-dépôts (2 à 6 dépôts en AUTO, ou forcée via la roue crantée) :
	 * - dépôts illisibles regroupés dans une bande fine pleine largeur en bas ;
	 * - dépôts lisibles se partageant toute la largeur (si 1 seul lisible : 2 colonnes matrice+actions / PR+commits) ;
	 * - matrice 12×7 bornée à cases quasi carrées (<= 25 % de la tuile et <= 7,5 rem), stats à côté ;
	 * - contenu riche (PR → actions → commits) mesuré sur le DOM réel (passes ascendante, descendante et aération) ;
	 * - titres sur 2 lignes si la place existe, sinon défilement doux `cw-clip`/`autoScroll` (jamais de coupe franche).
	 * @type {{
	 *   repos: import('#lib/providers/git.js').GitRepo[],
	 *   hidden: Set<string>,
	 *   uid: string,
	 *   rootFontPx: number,
	 *   fontsTick: number,
	 *   isCoarse: boolean,
	 *   outside?: boolean,
	 *   roomW: number,
	 *   roomH: number,
	 *   onopen: (repoId: string, pos: { clientX: number, clientY: number, keyboard: boolean }) => void
	 * }}
	 */
	let {
		repos,
		hidden,
		uid,
		rootFontPx,
		fontsTick,
		isCoarse,
		outside = false,
		roomW,
		roomH,
		onopen
	} = $props();

	/** @type {import('#lib/ui/panel-context.js').PlateauGesture | undefined} */
	const gesture = getContext(PLATEAU_GESTURE);
	/** La boîte du dernier calibrage. */
	let fitBox = $state.raw(/** @type {{ w: number, h: number } | null} */ (null));
	// Une carte en main sur le plateau : les tuiles gardent leur mise en page et leurs données, réduites d'un bloc si la
	// place manque (rien n'est coupé), et se recalibrent au lâcher.
	const still = $derived(gesture?.held ? fitBox : null);
	/** @type {import('#lib/providers/git.js').GitRepo[]} */
	let heldRepos = [];
	const shownRepos = $derived(still ? heldRepos : (heldRepos = repos));

	const showVersion = $derived(!hidden.has('version'));
	const showActivity = $derived(!hidden.has('activity'));
	const showCommit = $derived(!hidden.has('commit'));
	const showPrs = $derived(!hidden.has('prs'));

	let wrapW = $state(0);
	let wrapH = $state(0);
	/** @type {HTMLElement | undefined} */
	let wrapEl = $state();
	/** @type {HTMLElement | undefined} */
	let gridEl = $state();
	/** @type {HTMLElement | undefined} */
	let unreadableEl = $state();

	const sortedRepos = $derived(sortGitRepos(shownRepos));
	const readableRepos = $derived(sortedRepos.filter((r) => !r.error));
	const unreadableRepos = $derived(sortedRepos.filter((r) => Boolean(r.error)));
	const isSoloReadable = $derived(readableRepos.length === 1);

	const fallbackPlan = $derived(
		planTileGrid(readableRepos, wrapW, wrapH, {
			minTileW: 16.5 * rootFontPx,
			minTileH:
				(showActivity ? 10.2 : 6.8) * rootFontPx +
				(showVersion ? 1.4 * rootFontPx : 0) +
				(showCommit ? 2.2 * rootFontPx : 0) +
				(showPrs ? 1.6 * rootFontPx : 0),
			moreH: isCoarse ? Math.max(44, 2.75 * rootFontPx) : 2.35 * rootFontPx,
			gap: 0.55 * rootFontPx
		})
	);

	let fitted = $state(/** @type {ReturnType<typeof planTileGrid> | null} */ (null));
	/** Dimensions mesurées d'une tuile pour borner la matrice et doser PR / actions / commits. */
	let tileBox = $state({ w: 320, h: 240 });
	/**
	 * Plans ajustés sur le DOM réel par dépôt :
	 * nombre de lignes PR/actions/commits, passage des titres sur 2 lignes, et échelle d'aération si tout est déjà affiché.
	 * Dépôt seul : `left` est l'aération de la colonne gauche, `stack` l'empile sur une colonne.
	 * @type {Record<string, { rich: boolean, matH: number, matW: number, maxPrs: number, maxRuns: number, maxCommits: number, wrap2: boolean, breathe: number, left?: { wrap2: boolean, breathe: number }, stack?: boolean }>}
	 */
	let domBodyPlans = $state({});

	const plan = $derived.by(() => {
		const base = fitted ?? fallbackPlan;
		const count = Math.min(readableRepos.length, base.visible.length);
		const visible = readableRepos.slice(0, count);
		const hiddenRepos = readableRepos.slice(count);
		return {
			...base,
			visible,
			overflow: hiddenRepos.length ? buildSmallOverflow(hiddenRepos) : null
		};
	});

	/** Calcule le plan de contenu d'une tuile (surcharge mesurée DOM si disponible). @param {import('#lib/providers/git.js').GitRepo} repo */
	function bodyPlanFor(repo) {
		const exact = domBodyPlans[repo.id];
		if (exact) return exact;
		const fixedH = (1.6 + (showVersion ? 1.5 : 0) + (showPrs ? 1.9 : 0) + 1.5) * rootFontPx;
		const base = planTileBody(tileBox.h, Math.max(160, tileBox.w - 1.4 * rootFontPx), {
			rootPx: rootFontPx,
			showActivity,
			prCount: repo.prs.length,
			runCount: repo.runs.length,
			commitCount: repo.commits.length,
			fixedH,
			rowH: 1.55 * rootFontPx,
			secHeadH: 1.1 * rootFontPx,
			emptyLineH: 1.3 * rootFontPx,
			gap: 0.35 * rootFontPx
		});
		return { ...base, wrap2: false, breathe: 1, left: undefined, stack: false };
	}

	const fitKey = $derived(
		[
			Math.round(wrapW),
			Math.round(wrapH),
			rootFontPx,
			fontsTick,
			isCoarse ? 1 : 0,
			showVersion ? 1 : 0,
			showActivity ? 1 : 0,
			showCommit ? 1 : 0,
			showPrs ? 1 : 0,
			unreadableRepos.length,
			readableRepos
				.map(
					(r) =>
						`${r.id}:${r.mainCi}:${r.activity?.status ?? ''}:${r.prs.length}:${r.runs.length}:${r.commits.length}`
				)
				.join('|')
		].join('#')
	);

	let lastFitKey = '';
	let fitQueued = false;
	let isFitting = false;

	/** Deux colonnes seulement si chacune a sa liste ; sinon une seule, qui remplit la tuile. @param {import('#lib/providers/git.js').GitRepo} repo */
	const canSplit = (repo) => showCommit && repo.commits.length > 0 && repo.runs.length > 0;

	/** Hauteur libre sous le dernier bloc d'une boîte, jusqu'à `limit`. @param {Element} box @param {number} limit */
	const freeBelow = (box, limit) =>
		limit - (box.lastElementChild ?? box).getBoundingClientRect().bottom;

	/** Aérations d'un dépôt seul, de la plus ample à aucune : la première qui tient remplit sa colonne. */
	const AIRS = [true, false].flatMap((wrap2) =>
		[2, 1.8, 1.6, 1.4, 1.2, 1].map((breathe) => ({ wrap2, breathe }))
	);

	/** La liste du dépôt que borne chaque limite du plan. */
	const LISTS = /** @type {const} */ ({ maxCommits: 'commits', maxRuns: 'runs', maxPrs: 'prs' });

	/**
	 * Les colonnes de listes d'une tuile : hauteur libre, débordement, et limites à bouger, la première d'abord.
	 * @param {Element} tile
	 * @returns {{ free: number, over: number, height: number, left: boolean, keys: (keyof typeof LISTS)[] }[]}
	 */
	function columnsOf(tile) {
		const rect = tile.getBoundingClientRect();
		const padB = parseFloat(getComputedStyle(tile).paddingBottom) || 0;
		const foot = tile.querySelector(':scope > .tile-prs');
		const limit = foot ? foot.getBoundingClientRect().top : rect.bottom - padB;
		const sides = [...tile.querySelectorAll(':scope > .tile-solo-cols > *')];
		if (sides.length) {
			return sides.map((side, i) => ({
				free: freeBelow(side, limit),
				over: side.scrollHeight - side.clientHeight,
				height: side.clientHeight,
				left: i === 0,
				keys: i === 0 ? ['maxRuns'] : ['maxCommits', 'maxPrs']
			}));
		}
		const rich = tile.querySelector(':scope > .tile-rich');
		return [
			{
				free: rich?.lastElementChild ? freeBelow(rich, limit) : 0,
				over: Math.max(
					tile.scrollHeight - tile.clientHeight,
					isSoloReadable && rich ? rich.scrollHeight - rich.clientHeight : 0
				),
				height: rect.height,
				left: false,
				keys: ['maxCommits', 'maxRuns', 'maxPrs']
			}
		];
	}

	/** Mesure la hauteur réelle minimale d'une tuile compacte puis calibre chaque tuile sur le DOM réel. */
	function fitTilesDom() {
		if (!wrapEl || !gridEl) return;
		const availW = wrapEl.clientWidth;
		const totalAvailH = wrapEl.clientHeight;
		if (availW <= 0 || totalAvailH <= 0) return;
		if (!readableRepos.length) {
			fitted = { cols: 1, rowsCount: 0, visible: [], overflow: null };
			domBodyPlans = {};
			return;
		}

		const wrapGap = parseFloat(getComputedStyle(wrapEl).rowGap) || 0;
		const unreadableH =
			unreadableRepos.length && unreadableEl
				? unreadableEl.getBoundingClientRect().height + wrapGap
				: 0;
		const availH = Math.max(120, totalAvailH - unreadableH);
		const gap = parseFloat(getComputedStyle(gridEl).rowGap) || 0;
		const minTileW = Math.max(15.5 * rootFontPx, 220);

		// Passe 1 : mesure une tuile naturelle COMPACTE (jamais le mode riche) pour déterminer combien de rangées tiennent.
		tileBox = { w: 260, h: 165 };
		domBodyPlans = {};
		fitted = {
			cols: isSoloReadable
				? 1
				: Math.max(1, Math.min(3, Math.floor((availW + gap) / (minTileW + gap)))),
			rowsCount: 1,
			visible: readableRepos.slice(0, Math.min(readableRepos.length, 3)),
			overflow: buildSmallOverflow([readableRepos[readableRepos.length - 1]])
		};
		flushSync();

		const sampleTiles = [...gridEl.querySelectorAll(':scope > .git-tile')];
		const measuredMinH = sampleTiles.length
			? Math.max(
					...sampleTiles.map((el) => {
						const cs = getComputedStyle(el);
						const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
						const innerGap = parseFloat(cs.rowGap) || 0;
						const kids = [...el.children];
						const kidsH = kids.reduce((s, k) => {
							if (k.classList.contains('tile-activity')) return s + 2.8 * rootFontPx;
							return s + k.getBoundingClientRect().height;
						}, 0);
						return Math.ceil(pad + kidsH + Math.max(0, kids.length - 1) * innerGap + 4);
					})
				)
			: 10 * rootFontPx;

		const moreH =
			wrapEl.querySelector('.ov-more-btn')?.getBoundingClientRect().height ??
			(isCoarse ? Math.max(44, 2.75 * rootFontPx) : 2.35 * rootFontPx);

		let nextPlan = isSoloReadable
			? { cols: 1, rowsCount: 1, visible: readableRepos, overflow: null }
			: planTileGrid(readableRepos, availW, availH, {
					minTileW,
					minTileH: measuredMinH,
					moreH,
					gap,
					safetyPx: 2
				});
		fitted = nextPlan;
		flushSync();

		// Garde-fou descendant sur la grille : ne replie une rangée que si même la forme compacte déborde.
		for (let step = 0; step < 6 && wrapEl.scrollHeight > totalAvailH + 2; step += 1) {
			if (nextPlan.rowsCount <= 1) break;
			const newRows = nextPlan.rowsCount - 1;
			const cap = Math.max(1, nextPlan.cols * newRows);
			const vis = readableRepos.slice(0, cap);
			const hid = readableRepos.slice(cap);
			nextPlan = {
				cols: nextPlan.cols,
				rowsCount: newRows,
				visible: vis,
				overflow: buildSmallOverflow(hid)
			};
			fitted = nextPlan;
			flushSync();
		}

		// Passe 2 : mesure réelle des hauteurs de chaque tuile affichée et plan initial basé sur le DOM réel.
		const rowsH = nextPlan.overflow ? Math.max(120, availH - moreH - wrapGap) : availH;
		const effTileH = Math.floor(
			(rowsH - Math.max(0, nextPlan.rowsCount - 1) * gap) / Math.max(1, nextPlan.rowsCount)
		);
		const effTileW = Math.floor(
			(availW - Math.max(0, nextPlan.cols - 1) * gap) / Math.max(1, nextPlan.cols)
		);
		tileBox = { w: Math.max(180, effTileW), h: Math.max(120, effTileH) };

		/** @type {typeof domBodyPlans} */
		const plans = {};
		const tileEls = [...gridEl.querySelectorAll(':scope > .git-tile')];
		for (const el of tileEls) {
			const id = el.getAttribute('data-open-repo');
			const repo = id ? readableRepos.find((r) => r.id === id) : null;
			if (!repo) continue;
			const cs = getComputedStyle(el);
			const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
			const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
			const headH = el.querySelector(':scope > .tile-head')?.getBoundingClientRect().height ?? 0;
			const metaH = el.querySelector(':scope > .tile-meta')?.getBoundingClientRect().height ?? 0;
			const footH = el.querySelector(':scope > .tile-prs')?.getBoundingClientRect().height ?? 0;
			const fixedH = padY + headH + metaH + footH + 1.2 * rootFontPx;
			const innerW = Math.max(160, effTileW - padX);
			// En solo 2 colonnes, la matrice est dans la colonne gauche (~46 % de la largeur), au-dessus des actions.
			const matColW = isSoloReadable ? innerW * 0.46 : innerW;
			const base = planTileBody(effTileH, matColW, {
				rootPx: rootFontPx,
				showActivity,
				prCount: repo.prs.length,
				runCount: repo.runs.length,
				commitCount: repo.commits.length,
				fixedH: isSoloReadable ? padY + headH + metaH + footH + 0.8 * rootFontPx : fixedH,
				rowH: 1.45 * rootFontPx,
				secHeadH: 1.05 * rootFontPx,
				emptyLineH: 1.25 * rootFontPx,
				gap: 0.3 * rootFontPx
			});
			if (isSoloReadable) {
				// Dépôt seul, toujours mode riche : actions sous la matrice, PR puis commits à droite.
				const estRow = 1.45 * rootFontPx;
				const colH = Math.max(80, effTileH - (padY + headH + metaH + footH + 1.2 * rootFontPx));
				const maxPrs = Math.min(
					repo.prs.length,
					Math.max(1, Math.min(5, Math.floor((colH * 0.38) / estRow)))
				);
				plans[repo.id] = {
					...base,
					rich: true,
					maxPrs,
					maxRuns: Math.min(
						repo.runs.length,
						Math.max(1, Math.floor((colH - base.matH - 2 * rootFontPx) / estRow))
					),
					maxCommits: Math.min(
						repo.commits.length,
						Math.max(1, Math.floor((colH - maxPrs * estRow - 3 * rootFontPx) / estRow))
					),
					wrap2: false,
					breathe: 1,
					stack: !canSplit(repo)
				};
			} else {
				plans[repo.id] = { ...base, wrap2: false, breathe: 1 };
			}
		}
		domBodyPlans = plans;
		flushSync();

		fitLists();

		// Dépôt seul : une colonne encore creuse (peu d'actions, peu de commits) ; une seule colonne remplit mieux.
		const solo = isSoloReadable ? gridEl.querySelector(':scope > .git-tile') : null;
		const soloPlan = domBodyPlans[readableRepos[0].id];
		if (solo && soloPlan && !soloPlan.stack) {
			if (columnsOf(solo).some((col) => col.free > col.height * 0.4)) {
				domBodyPlans = {
					[readableRepos[0].id]: {
						...soloPlan,
						wrap2: false,
						breathe: 1,
						left: undefined,
						stack: true
					}
				};
				flushSync();
				fitLists();
			}
		}
	}

	/** Ajuste les listes de chaque tuile à la place de sa colonne : ajoute, retire, puis aère. */
	function fitLists() {
		if (!gridEl) return;
		/** @param {(el: Element, repo: import('#lib/providers/git.js').GitRepo, cur: (typeof domBodyPlans)[string]) => (typeof domBodyPlans)[string]} change */
		const update = (change) => {
			let changed = false;
			const next = { ...domBodyPlans };
			for (const el of gridEl?.querySelectorAll(':scope > .git-tile') ?? []) {
				const repo = readableRepos.find((r) => r.id === el.getAttribute('data-open-repo'));
				if (!repo) continue;
				const cur = next[repo.id];
				if (!cur?.rich) continue;
				const plan = change(el, repo, cur);
				if (plan === cur) continue;
				next[repo.id] = plan;
				changed = true;
			}
			if (!changed) return false;
			domBodyPlans = next;
			flushSync();
			return true;
		};

		// Passe 3 (ascendante) : tant qu'il reste >= 1 ligne réelle de vide avant le pied ET des éléments non affichés, on en ajoute !
		for (let step = 0; step < 24; step += 1) {
			const grew = update((el, repo, cur) => {
				const sampleItem = el.querySelector('.tile-item');
				const realRowH = sampleItem
					? sampleItem.getBoundingClientRect().height + 3
					: 1.45 * rootFontPx;
				let plan = cur;
				for (const { free, over, keys } of columnsOf(el)) {
					if (over > 1 || free < realRowH + 4) continue;
					const key = keys.find((k) => cur[k] < repo[LISTS[k]].length);
					if (key) plan = { ...plan, [key]: cur[key] + 1 };
				}
				return plan;
			});
			if (!grew) break;
		}

		// Passe 4 (descendante) : retire 1 ligne tant qu'une colonne dépasse de > 2 px, sa dernière ligne en dernier.
		for (let step = 0; step < 20; step += 1) {
			const trimmed = update((el, _repo, cur) => {
				let plan = cur;
				for (const { over, keys } of columnsOf(el)) {
					if (over <= 2) continue;
					const key = keys.find((k) => cur[k] > 1) ?? keys.find((k) => cur[k] > 0);
					if (key) plan = { ...plan, [key]: cur[key] - 1 };
				}
				return plan;
			});
			if (!trimmed) break;
		}

		// Passe 5 (titres sur 2 lignes + aération quand tout le contenu est déjà affiché et qu'il reste de la place)
		/** Essais restants de chaque colonne aérée. @type {Map<string, { wrap2: boolean, breathe: number }[]>} */
		const tries = new Map();
		update((el, repo, cur) => {
			const tileH = el.getBoundingClientRect().height;
			let plan = cur;
			for (const { free, left, keys } of columnsOf(el)) {
				if (free <= 1.5 * rootFontPx || keys.some((k) => cur[k] < repo[LISTS[k]].length)) continue;
				const extraRatio = Math.min(1.4, 1 + Math.min(0.4, (free / tileH) * 0.9));
				const [air, ...rest] = isSoloReadable
					? AIRS
					: [
							{ wrap2: true, breathe: Math.round(extraRatio * 50) / 50 },
							{ wrap2: false, breathe: 1 }
						];
				tries.set(`${repo.id}${left}`, rest);
				plan = left ? { ...plan, left: air } : { ...plan, ...air };
			}
			return plan;
		});
		// Une aération qui fait déborder sa colonne laisse la place à la suivante, jusqu'à aucune.
		for (let step = 0; step < AIRS.length; step += 1) {
			const eased = update((el, repo, cur) => {
				let plan = cur;
				for (const { over, left } of columnsOf(el)) {
					const air = over > (isSoloReadable ? 1 : 2) && tries.get(`${repo.id}${left}`)?.shift();
					if (air) plan = left ? { ...plan, left: air } : { ...plan, ...air };
				}
				return plan;
			});
			if (!eased) break;
		}
	}

	function runFit() {
		fitQueued = false;
		if (isFitting || typeof window === 'undefined') return;
		const key = fitKey;
		if (key === lastFitKey) return;
		isFitting = true;
		try {
			fitTilesDom();
			lastFitKey = key;
			// Au centième de pixel : arrondie, la boîte tenue pendant un geste renverrait un mot à la ligne.
			const box = wrapEl && getComputedStyle(wrapEl);
			const [w, h] = box ? [parseFloat(box.width), parseFloat(box.height)] : [0, 0];
			fitBox = w > 0 && h > 0 ? { w, h } : null;
		} finally {
			isFitting = false;
		}
	}

	$effect(() => {
		void fitKey;
		if (still) return;
		if (typeof window === 'undefined' || isFitting || fitQueued) return;
		fitQueued = true;
		queueMicrotask(runFit);
	});

	/**
	 * Action Svelte : laisse le titre du commit sur 2 lignes en mode compact, et active un défilement doux vertical
	 * UNIQUEMENT si le texte dépasse réellement 2 lignes (en mouvement réduit : infobulle complète).
	 * @param {HTMLElement} node
	 * @param {string} text
	 */
	function commitOverflow(node, text) {
		const check = () => {
			const inner = /** @type {HTMLElement | null} */ (node.firstElementChild);
			if (!inner) return;
			const diff = Math.ceil(inner.scrollHeight - node.clientHeight);
			if (diff > 2) {
				node.dataset.overflow = 'true';
				node.style.setProperty('--scroll-y', `-${diff}px`);
				node.title = text;
			} else {
				delete node.dataset.overflow;
				node.style.removeProperty('--scroll-y');
				node.removeAttribute('title');
			}
		};
		const ro = new ResizeObserver(check);
		ro.observe(node);
		queueMicrotask(check);
		return {
			update(/** @type {string} */ next) {
				text = next;
				queueMicrotask(check);
			},
			destroy() {
				ro.disconnect();
			}
		};
	}

	/** @param {MouseEvent} ev @param {string} repoId */
	function handleOpen(ev, repoId) {
		const keyboard = ev.detail === 0;
		const rect = /** @type {HTMLElement} */ (ev.currentTarget).getBoundingClientRect();
		onopen(repoId, {
			clientX: keyboard ? rect.left + rect.width / 2 : ev.clientX,
			clientY: keyboard ? rect.top + rect.height / 2 : ev.clientY,
			keyboard
		});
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

	// Popover "+N calmes" / "+N à voir"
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
</script>

{#snippet activityBlock(
	/** @type {import('#lib/providers/git.js').GitRepo} */ repo,
	/** @type {ReturnType<typeof bodyPlanFor>} */ body
)}
	{@const cells = repo.activity?.status === 'ok' ? activityCells(repo.activity.weeks26, 12) : []}
	{@const thisWeek =
		repo.activity?.status === 'ok' ? (weeklyTotals12(repo.activity.weeks26).at(-1) ?? 0) : null}
	<div class="tile-activity">
		{#if repo.activity?.status === 'ok'}
			<div class="tile-act-row">
				<div
					class="tile-matrix"
					style:--mat-h="{body.matH}px"
					style:--mat-w="{body.matW}px"
					aria-hidden="true"
				>
					{#each cells as cell, i (i)}
						<i class="m-cell l{cell.level}"></i>
					{/each}
				</div>
				<div class="tile-act-stats font-mono">
					<span class="muted">{t('12 sem.')}</span>
					<strong class="tile-act-val">
						{t({ one: '{n} commit', other: '{n} commits' }, { n: fmtInt(repo.activity.total12) })}
					</strong>
					{#if thisWeek !== null}
						<span class="muted">{t('cette sem. : {n}', { n: fmtInt(thisWeek) })}</span>
					{/if}
				</div>
			</div>
		{:else}
			<div class="tile-act-empty font-mono">
				{#if repo.activity?.status === 'budget'}
					{t('Activité mise de côté (<= 48 req/h sans jeton)')}
				{:else if repo.activity?.status === 'unloaded' || repo.activity?.status === 'pending'}
					{t('Activité en cours de lecture')}
				{:else}
					{t('Activité indisponible')}
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

{#snippet prsBlock(
	/** @type {import('#lib/providers/git.js').GitRepo} */ repo,
	/** @type {ReturnType<typeof bodyPlanFor>} */ body
)}
	{#if repo.prs.length === 0}
		<span class="tile-empty-line font-mono">{t('Aucune Pull Request ouverte.')}</span>
	{:else if body.maxPrs > 0}
		<div class="tile-sec">
			<div class="tile-sec-head font-mono">
				<span>{t('Pull Requests ouvertes')}</span>
				<span class="muted">{repo.prs.length}</span>
			</div>
			<ul class="tile-list">
				{#each repo.prs.slice(0, body.maxPrs) as pr (pr.number)}
					<li class="tile-item">
						<span class="item-num font-mono">#{pr.number}</span>
						{#if body.wrap2}
							<span class="item-title is-wrap">{pr.title}</span>
						{:else}
							<span class="cw-clip item-clip" use:autoScroll={pr.title}>
								<span class="item-title">{pr.title}</span>
							</span>
						{/if}
						{#if pr.conflict}
							<span class="st-badge warn">▲ {t('CONFLIT')}</span>
						{:else if pr.reviewRequested}
							<span class="st-badge review">◆ {t('À RELIRE')}</span>
						{:else if pr.draft}
							<span class="st-badge muted">{t('BROUILLON')}</span>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/if}
{/snippet}

{#snippet runsBlock(
	/** @type {import('#lib/providers/git.js').GitRepo} */ repo,
	/** @type {ReturnType<typeof bodyPlanFor>} */ body
)}
	{#if repo.runs.length > 0 && body.maxRuns > 0}
		<div class="tile-sec">
			<div class="tile-sec-head font-mono">
				<span>{t('Actions récentes')}</span>
				<span class="muted">{repo.runs.length}</span>
			</div>
			<ul class="tile-list">
				{#each repo.runs.slice(0, body.maxRuns) as run (run.id)}
					{@const label = run.title || run.name}
					{@const rState =
						run.status === 'fail'
							? 'off'
							: run.status === 'running'
								? 'running'
								: run.status === 'ok'
									? 'ok'
									: 'quiet'}
					<li class="tile-item">
						<span class="cw-dot" data-state={rState} style="--dot-size:7px" aria-hidden="true"
						></span>
						{#if body.wrap2}
							<span class="item-title is-wrap">{label}</span>
						{:else}
							<span class="cw-clip item-clip" use:autoScroll={label}>
								<span class="item-title">{label}</span>
							</span>
						{/if}
						<span class="item-meta font-mono">
							{#if run.durationSec}{formatRunDuration(run.durationSec)} ·
							{/if}{shortAge(run.at)}
						</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
{/snippet}

{#snippet commitsBlock(
	/** @type {import('#lib/providers/git.js').GitRepo} */ repo,
	/** @type {ReturnType<typeof bodyPlanFor>} */ body
)}
	{#if showCommit && repo.commits.length > 0 && body.maxCommits > 0}
		<div class="tile-sec tile-sec-commits">
			<div class="tile-sec-head font-mono">
				<span>{t('Derniers commits')}</span>
				<span class="muted">{repo.commits.length}</span>
			</div>
			<ul class="tile-list">
				{#each repo.commits.slice(0, body.maxCommits) as c (c.sha || c.message)}
					<li class="tile-item">
						<span class="item-sha font-mono">{c.sha}</span>
						{#if body.wrap2}
							<span class="item-title is-wrap">{c.message}</span>
						{:else}
							<span class="cw-clip item-clip" use:autoScroll={c.message}>
								<span class="item-title">{c.message}</span>
							</span>
						{/if}
						<span class="item-meta font-mono">
							{#if c.author}@{c.author} ·
							{/if}{shortAge(c.at)}
						</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
{/snippet}

<div
	class="m1-body"
	class:still
	style:width={still && `${still.w}px`}
	style:height={still && `${still.h}px`}
	style:transform={still && `scale(${Math.min(1, roomW / still.w, roomH / still.h)})`}
	bind:this={wrapEl}
	bind:clientWidth={wrapW}
	bind:clientHeight={wrapH}
>
	{#if readableRepos.length > 0}
		<div
			class="m1-grid"
			bind:this={gridEl}
			style:--cols={plan.cols}
			style:--rows={Math.max(1, plan.rowsCount)}
		>
			{#each plan.visible as repo (repo.id)}
				{@const latest = repo.commits[0]}
				{@const body = bodyPlanFor(repo)}
				{@const split = isSoloReadable && canSplit(repo) && !body.stack}
				{@const tileState =
					repo.mainCi === 'fail'
						? 'is-fail'
						: repo.conflictCount > 0
							? 'is-conflict'
							: repo.reviewCount > 0
								? 'is-review'
								: repo.quiet
									? 'is-quiet'
									: ''}
				<button
					type="button"
					class="cw-socle git-tile {tileState}"
					class:is-solo={isSoloReadable}
					style:--breathe={body.stack || !isSoloReadable ? body.breathe : 1}
					data-open-repo={repo.id}
					data-search
					onclick={(ev) => handleOpen(ev, repo.id)}
				>
					<div class="tile-head">
						<span class="cw-dot" data-state={dotState(repo)} aria-hidden="true"></span>
						<span class="tile-name cw-clip" use:autoScroll={`${repo.owner}/${repo.name}`}>
							<span><span class="owner">{repo.owner}/</span><b>{repo.name}</b></span>
						</span>
						<span class="tile-state">
							{#if repo.mainCi === 'fail'}
								<span class="st-badge fail">× {t('ÉCHEC')}</span>
							{:else if repo.mainCi === 'running'}
								<span class="st-badge review">
									<span
										class="cw-dot"
										data-state="running"
										style="--dot-size:7px"
										aria-hidden="true"
									></span>
									{t('EN COURS')}
								</span>
							{:else if repo.mainCi === 'none'}
								<span class="st-badge muted">○ {t('SANS CI')}</span>
							{:else if repo.quiet}
								<span class="st-badge muted">● {t('CALME')}</span>
							{:else}
								<span class="st-badge ok">● {t('OK')}</span>
							{/if}
						</span>
					</div>

					{#if showVersion}
						<div class="tile-meta font-mono" class:is-split={split}>
							{#if repo.release}
								<span class="tile-rel">
									<strong class="rel-tag">{repo.release.tag}</strong>
									{#if repo.release.prerelease}
										<span class="pre-badge">{t('pré-version')}</span>
									{/if}
									{#if repo.release.publishedAt}
										<span class="muted">{shortAge(repo.release.publishedAt)}</span>
									{/if}
								</span>
							{:else}
								<span class="muted">{t('Sans version')}</span>
							{/if}
							<span class="tile-counts">
								{#if repo.openIssues !== null}
									<span
										>{t(
											{ one: '{n} issue', other: '{n} issues' },
											{ n: fmtInt(repo.openIssues) }
										)}</span
									>
								{/if}
								{#if repo.stars !== null}
									<span>★ {fmtInt(repo.stars)}</span>
								{/if}
							</span>
						</div>
					{/if}

					{#if split}
						<div class="tile-solo-cols">
							<div
								class="tile-solo-left"
								class:is-breathe={(body.left?.breathe ?? 1) > 1}
								style:--b={body.left?.breathe ?? 1}
							>
								{#if showActivity}{@render activityBlock(repo, body)}{/if}
								{@render runsBlock(repo, { ...body, wrap2: body.left?.wrap2 ?? false })}
							</div>
							<div
								class="tile-solo-right"
								class:is-breathe={body.breathe > 1}
								style:--b={body.breathe}
							>
								{#if showPrs}{@render prsBlock(repo, body)}{/if}
								{@render commitsBlock(repo, body)}
							</div>
						</div>
					{:else}
						{#if showActivity}{@render activityBlock(repo, body)}{/if}

						{#if body.rich}
							<div class="tile-rich" class:is-breathe={body.breathe > 1}>
								{#if showPrs}{@render prsBlock(repo, body)}{/if}
								{@render runsBlock(repo, body)}
								{@render commitsBlock(repo, body)}
							</div>
						{:else if showCommit}
							<div class="tile-commit">
								{#if latest}
									<div class="tile-commit-box" use:commitOverflow={latest.message}>
										<span class="tile-commit-msg">{latest.message}</span>
									</div>
									<span class="tile-commit-meta font-mono">
										<span class="sha">{latest.sha}</span>
										<span aria-hidden="true">·</span>
										<span>{shortAge(latest.at)}</span>
									</span>
								{:else}
									<span class="muted font-mono">{t('Aucun commit récent.')}</span>
								{/if}
							</div>
						{/if}
					{/if}

					{#if showPrs}
						<div
							class="tile-prs font-mono"
							title={repo.prCount > 0 && repo.conflictsUnchecked > 0
								? t('conflits non vérifiés')
								: undefined}
						>
							{#if repo.conflictCount > 0}
								<span class="st-badge warn"
									>▲ {t(
										{ one: '{n} CONFLIT', other: '{n} CONFLITS' },
										{ n: repo.conflictCount }
									)}</span
								>
							{/if}
							{#if repo.reviewCount > 0}
								<span class="st-badge review">◆ {t('{n} À RELIRE', { n: repo.reviewCount })}</span>
							{/if}
							<span class="pr-total" class:muted={repo.prCount === 0}>
								{t({ one: '{n} PR', other: '{n} PR' }, { n: repo.prCount })}
							</span>
						</div>
					{/if}
				</button>
			{/each}
		</div>
	{/if}

	{#if unreadableRepos.length > 0}
		<div class="unreadable-strip" bind:this={unreadableEl}>
			{#each unreadableRepos as urepo (urepo.id)}
				<button
					type="button"
					class="cw-socle unreadable-row"
					data-open-repo={urepo.id}
					data-search
					onclick={(ev) => handleOpen(ev, urepo.id)}
				>
					<span class="cw-dot" data-state="quiet" aria-hidden="true"></span>
					<span class="unreadable-name">
						<span class="owner">{urepo.owner}/</span><b>{urepo.name}</b>
					</span>
					<span class="st-badge muted">○ {t('INDISPO')}</span>
					<span class="unreadable-msg font-mono">
						{outside
							? t('Dépôt indisponible.')
							: t('Dépôt privé ou introuvable : ajoute un jeton GitHub qui y a accès')}
					</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if plan.overflow}
		{@const ov = plan.overflow}
		{@const ovNames = ov.repos.map((r) => r.name).join(', ')}
		<div class="ov-more-wrap">
			<button
				bind:this={moreBtn}
				type="button"
				class="ov-more-btn"
				class:has-action={ov.hasAction}
				popovertarget="{uid}-tiles-more"
			>
				<strong>
					{#if ov.hasAction}
						{t('+{n} à voir', { n: ov.count })}
					{:else}
						{t({ one: '+{n} calme', other: '+{n} calmes' }, { n: ov.count })}
					{/if}
				</strong>
				<span class="ov-more-names">{ov.hasAction ? overflowDetail(ov) : ovNames}</span>
			</button>
			<div
				bind:this={morePop}
				id="{uid}-tiles-more"
				popover
				role="dialog"
				class="cw-panel cw-menu ov-popover"
				aria-label={ov.hasAction ? t('Autres dépôts à voir') : t('Autres dépôts calmes')}
				onbeforetoggle={placeMore}
				ontoggle={onMoreToggle}
			>
				<div class="ov-pop-head">
					<h3 class="cw-tag">
						{ov.hasAction
							? t('+{n} À VOIR', { n: ov.count })
							: t({ one: '+{n} CALME', other: '+{n} CALMES' }, { n: ov.count })}
					</h3>
					<button
						type="button"
						class="cw-card-action"
						popovertarget="{uid}-tiles-more"
						popovertargetaction="hide"
					>
						{t('FERMER')} <span aria-hidden="true">✕</span>
					</button>
				</div>
				<ul class="ov-pop-list">
					{#each ov.repos as hr (hr.id)}
						<li>
							<button
								type="button"
								class="ov-pop-row"
								class:is-action={repoNeedsAction(hr)}
								onclick={(ev) => {
									morePop?.hidePopover?.();
									handleOpen(ev, hr.id);
								}}
							>
								<span class="cw-dot" data-state={dotState(hr)} aria-hidden="true"></span>
								<span class="repo">{hr.id}</span>
								{#if hr.mainCi === 'fail'}
									<span class="st-badge fail">× {t('ÉCHEC')}</span>
								{:else if hr.mainCi === 'running'}
									<span class="st-badge review">{t('EN COURS')}</span>
								{/if}
								{#if hr.conflictCount > 0}
									<span class="st-badge warn">▲ {hr.conflictCount}</span>
								{/if}
								{#if hr.reviewCount > 0}
									<span class="st-badge review">◆ {hr.reviewCount}</span>
								{/if}
								<span class="age">{shortAge(hr.commits[0]?.at)}</span>
							</button>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/if}
</div>

<style>
	.m1-body {
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		overflow: hidden;
	}
	.m1-body.still {
		flex: none;
		transform-origin: 0 0;
	}
	.m1-grid {
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		display: grid;
		grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr));
		grid-template-rows: repeat(var(--rows, 2), minmax(0, 1fr));
		gap: 0.55rem;
		overflow: hidden;
	}
	.git-tile {
		--b: var(--breathe, 1);
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		gap: calc(0.32rem * var(--b));
		padding: 0.55rem 0.68rem;
		min-width: 0;
		min-height: 0;
		text-align: left;
		color: inherit;
		cursor: pointer;
		border-left: 2px solid var(--color-line);
		transition:
			background-color 0.12s,
			border-color 0.12s;
	}
	.git-tile:hover,
	.git-tile:focus-visible {
		background: rgb(255 255 255 / 0.055);
		border-color: var(--sec);
	}
	.git-tile.is-fail {
		border-left: 3px solid var(--color-red);
		background: color-mix(in srgb, var(--color-red) 9%, #000);
		box-shadow: var(
			--no-glow,
			inset 3px 0 14px -4px color-mix(in srgb, var(--color-red) 55%, transparent)
		);
	}
	.git-tile.is-conflict {
		border-left: 3px solid var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 6%, #000);
	}
	.git-tile.is-review {
		border-left: 3px solid var(--sec);
		background: color-mix(in srgb, var(--sec) 5%, #000);
	}
	.git-tile.is-quiet {
		border-left-color: var(--color-line-soft);
	}

	.tile-head {
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		gap: 0.42rem;
		min-width: 0;
	}
	.tile-name {
		flex: 1 1 0;
		min-width: 0;
		font-family: var(--font-display);
		font-size: 1rem;
		line-height: 1.15;
		color: var(--color-bright);
		white-space: nowrap;
	}
	.tile-name .owner {
		color: var(--color-label);
		font-weight: 500;
	}
	.tile-name b {
		font-weight: 700;
	}
	.tile-state {
		flex: none;
	}

	.tile-meta {
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
		font-size: 0.68rem;
		color: var(--color-label);
		min-width: 0;
	}
	.tile-rel {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
	}
	.rel-tag {
		color: var(--acc);
		font-weight: 700;
	}
	.pre-badge {
		display: inline-flex;
		align-items: center;
		padding: 0.02rem 0.28rem;
		border: 1px solid color-mix(in srgb, var(--acc) 55%, transparent);
		background: color-mix(in srgb, var(--acc) 10%, #000);
		color: var(--acc);
		font-size: 0.6rem;
		font-weight: 600;
		white-space: nowrap;
	}
	.tile-counts {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		white-space: nowrap;
		flex: none;
	}

	/* Solo 1 dépôt lisible : 2 colonnes (matrice + actions à gauche, PR + commits à droite) */
	.tile-solo-cols,
	.tile-meta.is-split {
		display: grid;
		grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.15fr);
		gap: 0.9rem;
	}
	/* Les compteurs ouvrent la colonne de droite ; une version longue passe à la ligne dans la sienne. */
	.tile-meta.is-split {
		.tile-rel,
		.tile-counts {
			flex-wrap: wrap;
			justify-self: start;
		}
		.rel-tag {
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}
	.tile-solo-cols {
		flex: 1 1 0;
		min-height: 0;
		overflow: hidden;
	}
	.tile-solo-left,
	.tile-solo-right {
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: calc(0.45rem * var(--b));
		overflow: hidden;
	}

	/* Entre deux blocs voisins seulement : rien à tracer devant un bloc vide ou masqué. */
	.is-solo :is(.tile-solo-left, .tile-solo-right, .tile-rich) > :global(* + *),
	.is-solo > .tile-activity + .tile-rich:not(:empty) {
		border-top: 1px solid var(--color-line);
		padding-top: min(calc(0.45rem * var(--b)), 0.7rem);
	}

	/* La matrice descend au haut des capitales du titre voisin, sous le blanc de sa ligne ; au pixel entier, comme le
	   navigateur pose les lettres. Rogner ce blanc collait les lettres au bord de la colonne, qui coupe. */
	.tile-solo-left > .tile-activity {
		margin-top: round(0.215rem, 1px);
	}
	/* Sans PR, cette ligne tient lieu de titre : à sa taille, ses lettres se posent à la même hauteur. */
	.tile-solo-right > .tile-empty-line {
		font-size: 0.62rem;
	}

	/* Activité 12 semaines : matrice bornée, cases quasi carrées (12/7), stats à côté */
	.tile-activity {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.tile-act-row {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		min-width: 0;
	}
	.tile-matrix {
		flex: 0 0 auto;
		width: var(--mat-w, 7.2rem);
		height: var(--mat-h, 4.2rem);
		max-width: 65%;
		max-height: 8rem;
		aspect-ratio: 12 / 7;
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		grid-template-rows: repeat(7, minmax(0, 1fr));
		grid-auto-flow: column;
		gap: 2px;
	}
	.tile-act-stats {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.14rem;
		font-size: 0.66rem;
		line-height: 1.25;
	}
	.tile-act-val {
		color: var(--color-bright);
		font-weight: 700;
		white-space: nowrap;
	}
	.tile-solo-left .tile-act-val {
		white-space: normal;
	}
	.m-cell {
		display: block;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.m-cell.l0 {
		background: transparent;
		box-shadow: inset 0 0 0 1px var(--color-line);
	}
	.m-cell.l1 {
		background: color-mix(in srgb, var(--acc) 26%, #000);
	}
	.m-cell.l2 {
		background: color-mix(in srgb, var(--acc) 52%, #000);
	}
	.m-cell.l3 {
		background: color-mix(in srgb, var(--acc) 78%, #000);
	}
	.m-cell.l4 {
		background: var(--acc);
	}
	.tile-act-empty {
		display: flex;
		align-items: center;
		font-size: 0.65rem;
		color: var(--color-label);
		padding: 0.2rem 0.4rem;
		border: 1px dashed var(--color-line);
	}

	/* Contenu riche sur les tuiles hautes : PR ouvertes -> Actions -> Commits */
	.tile-rich {
		flex: 1 1 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		gap: min(calc(0.45rem * var(--b)), 1.15rem);
		overflow: hidden;
	}
	.tile-rich.is-breathe,
	.tile-solo-left.is-breathe,
	.tile-solo-right.is-breathe {
		justify-content: flex-start;
		gap: min(calc(0.6rem * var(--b)), 1.25rem);
	}
	.tile-empty-line {
		font-size: 0.66rem;
		color: var(--color-label);
	}
	.tile-sec {
		display: flex;
		flex-direction: column;
		gap: calc(0.2rem * var(--b));
		min-width: 0;
	}
	.tile-sec-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
		font-size: 0.62rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-label);
		border-bottom: 1px solid var(--color-line-soft);
		padding-bottom: 0.1rem;
	}
	.tile-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: calc(0.18rem * var(--b));
		min-width: 0;
	}
	.tile-item {
		display: flex;
		align-items: baseline;
		gap: 0.35rem;
		min-width: 0;
		font-size: calc(0.78rem * min(var(--b), 1.15));
		line-height: 1.25;
		padding-block: calc(0.06rem * (var(--b) - 1) * 4);
	}
	/* Deux colonnes, chacune son aération : le texte garde la même taille des deux côtés. */
	.tile-solo-cols .tile-item {
		font-size: 0.78rem;
	}
	.item-num,
	.item-sha {
		flex: none;
		font-size: 0.66rem;
		color: var(--sec);
	}
	.item-clip {
		flex: 1 1 0;
		min-width: 0;
	}
	.item-title {
		font-family: var(--font-display);
		font-weight: 600;
		color: var(--color-bright);
		white-space: nowrap;
	}
	.item-title.is-wrap {
		flex: 1 1 0;
		min-width: 0;
		white-space: normal;
		overflow-wrap: break-word;
	}
	.item-meta {
		flex: none;
		font-size: 0.64rem;
		color: var(--color-label);
		white-space: nowrap;
	}

	/* Bande fine pleine largeur en bas pour les dépôts illisibles */
	.unreadable-strip {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		min-width: 0;
	}
	.unreadable-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.45rem 0.6rem;
		width: 100%;
		padding: 0.38rem 0.68rem;
		border-left: 2px solid var(--color-line);
		text-align: left;
		color: inherit;
		cursor: pointer;
	}
	.unreadable-row:hover,
	.unreadable-row:focus-visible {
		background: rgb(255 255 255 / 0.055);
		border-color: var(--sec);
	}
	.unreadable-name {
		font-family: var(--font-display);
		font-size: 0.92rem;
		color: var(--color-bright);
		white-space: nowrap;
	}
	.unreadable-name .owner {
		color: var(--color-label);
		font-weight: 500;
	}
	.unreadable-msg {
		flex: 1 1 12rem;
		font-size: 0.68rem;
		color: var(--color-label);
	}

	/* Dernier commit compact (tuiles basses : 6 dépôts) */
	.tile-commit {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		min-width: 0;
	}
	.tile-commit-box {
		overflow: hidden;
		max-height: 2.45em;
		font-family: var(--font-display);
		font-size: 0.86rem;
		font-weight: 600;
		line-height: 1.22;
		color: var(--color-bright);
	}
	.tile-commit-msg {
		display: block;
		overflow-wrap: break-word;
	}
	@media (prefers-reduced-motion: no-preference) {
		.git-tile:hover :global(.tile-commit-box[data-overflow='true'] .tile-commit-msg),
		.git-tile:focus-visible :global(.tile-commit-box[data-overflow='true'] .tile-commit-msg) {
			animation: tile-commit-scroll 5s ease-in-out infinite alternate;
		}
	}
	@keyframes tile-commit-scroll {
		0%,
		18% {
			transform: translateY(0);
		}
		82%,
		100% {
			transform: translateY(var(--scroll-y, 0px));
		}
	}
	.tile-commit-meta {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.66rem;
		color: var(--color-label);
	}
	.tile-commit-meta .sha {
		color: var(--sec);
	}

	.tile-prs {
		flex: 0 0 auto;
		margin-top: auto;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.32rem;
		font-size: 0.68rem;
		padding-top: 0.18rem;
		border-top: 1px solid var(--color-line-soft);
	}
	.pr-total {
		margin-left: auto;
		color: var(--color-ink);
	}
	.muted {
		color: var(--color-label);
	}

	/* Badges partagés */
	.st-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.22rem;
		padding: 0.06rem 0.36rem;
		font-family: var(--font-mono);
		font-size: 0.66rem;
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
		color: var(--git-red-text, #ff6b6b);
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

	/* Bouton +N calmes / +N à voir + popover */
	.ov-more-wrap {
		flex: 0 0 auto;
	}
	.ov-more-btn {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		width: 100%;
		min-height: 2.3rem;
		padding: 0 0.7rem;
		border: 1px dashed var(--color-line);
		background: rgb(255 255 255 / 0.02);
		font-family: var(--font-mono);
		font-size: 0.72rem;
		color: var(--color-label);
		cursor: pointer;
	}
	.ov-more-btn.has-action {
		border-color: color-mix(in srgb, var(--color-warn) 70%, transparent);
		background: color-mix(in srgb, var(--color-warn) 7%, #000);
	}
	.ov-more-btn:hover,
	.ov-more-btn:focus-visible {
		border-color: var(--sec);
		color: var(--color-bright);
		background: rgb(255 255 255 / 0.06);
	}
	.ov-more-btn strong {
		color: var(--color-bright);
		white-space: nowrap;
	}
	.ov-more-names {
		overflow: hidden;
		white-space: nowrap;
		text-align: right;
	}
	.ov-popover {
		position: fixed;
		inset: auto;
		width: min(26rem, calc(100vw - 1.5rem));
		margin: 0;
		border: 0;
		--edge-c: var(--sec);
		--card-bg: #08080c;
		color: var(--color-ink);
		box-shadow: 0 14px 36px rgb(0 0 0 / 0.9);
	}
	.ov-popover:not(:popover-open) {
		display: none;
	}
	.ov-popover:popover-open {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.ov-pop-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding-bottom: 0.45rem;
		border-bottom: 1px solid var(--color-line);
	}
	.ov-pop-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-height: 60vh;
		overflow-y: auto;
	}
	.ov-pop-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		width: 100%;
		min-height: 2.35rem;
		padding: 0.32rem 0.55rem;
		border: 0;
		border-left: 2px solid var(--color-line);
		background: rgb(255 255 255 / 0.02);
		font-family: var(--font-mono);
		font-size: 0.72rem;
		color: var(--color-bright);
		text-align: left;
		cursor: pointer;
	}
	.ov-pop-row.is-action {
		border-left-color: var(--color-warn);
	}
	.ov-pop-row:hover,
	.ov-pop-row:focus-visible {
		background: rgb(255 255 255 / 0.08);
		border-left-color: var(--sec);
	}
	.ov-pop-row .repo {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.ov-pop-row .age {
		color: var(--color-label);
		white-space: nowrap;
	}
	@media (pointer: coarse) {
		.unreadable-row,
		.ov-more-btn,
		.ov-pop-row {
			min-height: max(2.75rem, 44px);
		}
	}
</style>
