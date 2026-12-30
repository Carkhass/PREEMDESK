import { locale, t } from '#lib/i18n/t.js';
import { repoNeedsAction } from '#lib/providers/git.js';

/**
 * Mise en page adaptative de la carte Git :
 * - choix du format (petite, étroite, grande) selon largeur ET hauteur réelles ;
 * - empaquetage de la petite carte sans défilement ni rognage, y compris à 360 px et avec 8 dépôts tous à traiter ;
 * - plafonds de lignes de la grande carte (et de la carte étroite 560–999 px pour tenir en 1080p).
 *
 * @typedef {import('#lib/providers/git.js').GitRepo} GitRepo
 * @typedef {'small' | 'narrow' | 'wide'} GitMode
 * @typedef {{ repo: GitRepo, density: 'full' | 'compact' }} SmallRowPlan
 * @typedef {{
 *   count: number,
 *   failCount: number,
 *   conflictCount: number,
 *   reviewCount: number,
 *   calmCount: number,
 *   hasAction: boolean,
 *   repos: GitRepo[]
 * }} SmallOverflow
 */

/**
 * Mode d'affichage selon la taille réelle de la carte (largeur ET hauteur).
 * @param {number} width
 * @param {number} height
 * @returns {GitMode}
 */
export function gitCardMode(width, height) {
	if (width > 0 && width < 560) return 'small';
	if (height > 0 && height < 420) return 'small';
	if (width > 0 && width < 1000) return 'narrow';
	return 'wide';
}

/**
 * Priorité de tri des dépôts : échec main d'abord, puis conflits, puis PR à relire, puis actifs, puis calmes.
 * @param {GitRepo} repo
 */
function repoPriority(repo) {
	if (repo.mainCi === 'fail') return 0;
	if (repo.conflictCount > 0) return 1;
	if (repo.reviewCount > 0) return 2;
	if (!repo.quiet && !repo.error) return 3;
	if (repo.quiet) return 4;
	return 5;
}

/**
 * Trie les dépôts en gardant l'ordre d'origine à priorité égale.
 * @param {GitRepo[]} repos
 * @returns {GitRepo[]}
 */
export function sortGitRepos(repos) {
	return repos
		.map((repo, index) => ({ repo, index }))
		.sort((a, b) => repoPriority(a.repo) - repoPriority(b.repo) || a.index - b.index)
		.map((entry) => entry.repo);
}

/**
 * Estimation de la hauteur d'une ligne en petite carte (en px), selon la largeur et le pointeur.
 * Au doigt (`coarse: true`), les cibles tactiles respectent >= 44 px (lignes compactes et bouton +N).
 * @param {GitRepo} repo
 * @param {'full' | 'compact'} density
 * @param {number} width
 * @param {{ coarse?: boolean }} [opts]
 */
export function estimateSmallRowHeight(repo, density, width, opts = {}) {
	const narrow = width > 0 && width < 380;
	const coarse = Boolean(opts.coarse);
	if (density === 'compact') {
		if (coarse) return 44;
		return narrow ? 36 : 34;
	}
	const hasPrRow = repo.conflictCount > 0 || repo.reviewCount > 0;
	const hasCommit = Boolean(repo.commits?.length) && !repo.error;
	const topH = narrow ? 23 : 21;
	const prH = hasPrRow ? 20 : 0;
	const commitH = hasCommit ? 18 : 0;
	const padAndGaps = (coarse ? 14 : 12) + (prH ? 3 : 0) + (commitH ? 3 : 0);
	return Math.max(coarse ? 44 : 40, topH + prH + commitH + padAndGaps);
}

const SMALL_GAP = 5;
const MORE_BTN_H = 36;
const MORE_BTN_COARSE_H = 44;

/**
 * Calcule la hauteur totale d'un plan de lignes.
 * @param {SmallRowPlan[]} rows
 * @param {number} width
 * @param {boolean} withMore
 * @param {{ coarse?: boolean }} [opts]
 */
function planHeight(rows, width, withMore, opts = {}) {
	const count = rows.length + (withMore ? 1 : 0);
	if (!count) return 0;
	const rowsH = rows.reduce(
		(sum, item) => sum + estimateSmallRowHeight(item.repo, item.density, width, opts),
		0
	);
	const moreH = opts.coarse ? MORE_BTN_COARSE_H : MORE_BTN_H;
	return rowsH + (withMore ? moreH : 0) + Math.max(0, count - 1) * SMALL_GAP;
}

/**
 * Résumé de débordement : compte exact par état (`échec`, `conflit`, `à relire`, `calmes`).
 * @param {GitRepo[]} hidden
 * @returns {SmallOverflow | null}
 */
function buildOverflow(hidden) {
	if (!hidden.length) return null;
	const failCount = hidden.filter((r) => r.mainCi === 'fail').length;
	const conflictCount = hidden.filter((r) => r.conflictCount > 0).length;
	const reviewCount = hidden.filter((r) => r.reviewCount > 0).length;
	const calmCount = hidden.filter((r) => !repoNeedsAction(r)).length;
	return {
		count: hidden.length,
		failCount,
		conflictCount,
		reviewCount,
		calmCount,
		hasAction: hidden.some(repoNeedsAction),
		repos: hidden
	};
}

/**
 * Empaquette les dépôts dans la hauteur disponible de la petite carte, sans défilement ni rognage :
 * 1. Si tous tiennent en entier (`full`), on les affiche tous en entier.
 * 2. Sinon, les dépôts calmes passent sur 1 ligne (`compact`), puis dans « +N calmes ».
 * 3. Si les dépôts à traiter seuls ne tiennent pas en `full` (ex. 8 dépôts tous à traiter dans 470 px),
 *    ils passent sur 1 ligne (`compact`) pour qu'aucun échec, conflit ni PR à relire ne soit caché.
 * 4. Si même en 1 ligne tout ne tient pas, les plus urgents restent visibles et le reste passe dans
 *    « +N à voir » avec le compte exact par état.
 * @param {GitRepo[]} rawRepos
 * @param {number} availHeight Hauteur utile de la liste en px (`0` = pas encore mesuré / hauteur libre).
 * @param {number} availWidth Largeur utile de la liste en px.
 * @param {{ coarse?: boolean }} [opts]
 * @returns {{ rows: SmallRowPlan[], overflow: SmallOverflow | null }}
 */
export function planSmallRows(rawRepos, availHeight, availWidth, opts = {}) {
	const sorted = sortGitRepos(rawRepos);
	if (!sorted.length) return { rows: [], overflow: null };

	// Hauteur libre (ex. pile mobile sans hauteur imposée) : tous les dépôts en entier.
	if (!availHeight || availHeight <= 0) {
		return {
			rows: sorted.map((repo) => ({ repo, density: 'full' })),
			overflow: null
		};
	}

	// 1. Essai tout en entier (`full`).
	const allFull = sorted.map((repo) => ({ repo, density: /** @type {const} */ ('full') }));
	if (planHeight(allFull, availWidth, false, opts) <= availHeight) {
		return { rows: allFull, overflow: null };
	}

	const actionRepos = sorted.filter(repoNeedsAction);
	const calmRepos = sorted.filter((r) => !repoNeedsAction(r));

	// 2. Toutes les actions en `full` + autant de calmes en `compact` que possible.
	const fullActions = actionRepos.map((repo) => ({ repo, density: /** @type {const} */ ('full') }));
	if (planHeight(fullActions, availWidth, calmRepos.length > 0, opts) <= availHeight) {
		// Peut-on faire tenir TOUS les calmes en `compact` sans bouton +N ?
		const allCalmCompact = [
			...fullActions,
			...calmRepos.map((repo) => ({ repo, density: /** @type {const} */ ('compact') }))
		];
		if (planHeight(allCalmCompact, availWidth, false, opts) <= availHeight) {
			// Remplit d'abord la hauteur libre en redéployant les calmes du haut vers le bas en `full`.
			const upgraded = allCalmCompact.map((item) => ({ ...item }));
			for (let i = fullActions.length; i < upgraded.length; i += 1) {
				const candidate = upgraded.map((item, idx) =>
					idx === i ? { ...item, density: /** @type {const} */ ('full') } : item
				);
				if (planHeight(candidate, availWidth, false, opts) <= availHeight) {
					upgraded[i].density = 'full';
				} else {
					break;
				}
			}
			return { rows: upgraded, overflow: null };
		}
		// Sinon, autant de calmes condensés que la hauteur permet au-dessus de `+N calmes`.
		/** @type {SmallRowPlan[]} */
		const rows = [...fullActions];
		let shownCalm = 0;
		for (const repo of calmRepos) {
			const remaining = calmRepos.length - (shownCalm + 1);
			const next = [...rows, { repo, density: /** @type {const} */ ('compact') }];
			if (planHeight(next, availWidth, remaining > 0, opts) <= availHeight) {
				rows.push({ repo, density: 'compact' });
				shownCalm += 1;
			} else {
				break;
			}
		}
		return { rows, overflow: buildOverflow(calmRepos.slice(shownCalm)) };
	}

	// 3. Hauteur serrée : on passe les actions en 1 ligne (`compact`) pour qu'aucun dépôt à traiter ne soit caché.
	const compactActions = actionRepos.map((repo) => ({
		repo,
		density: /** @type {const} */ ('compact')
	}));
	if (planHeight(compactActions, availWidth, calmRepos.length > 0, opts) <= availHeight) {
		/** @type {SmallRowPlan[]} */
		const rows = compactActions.map((item) => ({ ...item }));
		// Si la place le permet, on redéploie les actions les plus urgentes (du haut vers le bas) en `full`
		// tant que TOUTES les actions restent visibles.
		for (let i = 0; i < rows.length; i += 1) {
			const candidate = rows.map((r, idx) =>
				idx === i ? { ...r, density: /** @type {const} */ ('full') } : r
			);
			if (planHeight(candidate, availWidth, calmRepos.length > 0, opts) <= availHeight) {
				rows[i].density = 'full';
			} else {
				break;
			}
		}
		// Puis on ajoute les calmes condensés qui tiennent encore.
		let shownCalm = 0;
		for (const repo of calmRepos) {
			const remaining = calmRepos.length - (shownCalm + 1);
			const next = [...rows, { repo, density: /** @type {const} */ ('compact') }];
			if (planHeight(next, availWidth, remaining > 0, opts) <= availHeight) {
				rows.push({ repo, density: 'compact' });
				shownCalm += 1;
			} else {
				break;
			}
		}
		return { rows, overflow: buildOverflow(calmRepos.slice(shownCalm)) };
	}

	// 4. Même en 1 ligne, toutes les actions ne tiennent pas : autant d'actions 1 ligne que possible + `+N à voir`.
	/** @type {SmallRowPlan[]} */
	const rows = [];
	let shown = 0;
	for (const repo of sorted) {
		const remaining = sorted.length - (shown + 1);
		const next = [...rows, { repo, density: /** @type {const} */ ('compact') }];
		if (planHeight(next, availWidth, remaining > 0, opts) <= availHeight || rows.length === 0) {
			rows.push({ repo, density: 'compact' });
			shown += 1;
		} else {
			break;
		}
	}
	return { rows, overflow: buildOverflow(sorted.slice(shown)) };
}

/** Constantes géométriques des blocs de la grande carte (en px, alignées sur Component.svelte). */
const SEC_HEAD_H = 22;
const BLOCK_GAP = 12;
const EMPTY_STATE_H = 36;
const ACTIVITY_MIN_H = 172;
const ACTIVITY_COMPACT_H = 164;
const TRAFFIC_BASE_H = 216;
const TRAFFIC_ITEM_H = 30;
const RUN_DEFAULT_H = 48;
const PR_DEFAULT_H = 61;
const COMMIT_DEFAULT_H = 48;
const RUN_GAP = 4;
const PR_GAP = 5;
const COMMIT_GAP = 3;
const COL_SAFETY_PX = 6;

/**
 * Estime la hauteur réelle (px) de chaque ligne d'action selon la longueur de son titre et la largeur de colonne
 * (police Rajdhani condensée ~5.5 px/car.).
 * @param {import('#lib/providers/git.js').GitRun[]} runs
 * @param {number} [colWidth]
 * @returns {number[]}
 */
export function estimateRunHeights(runs, colWidth = 520) {
	const textW = Math.max(180, colWidth - 140);
	const charsPerLine = Math.max(28, Math.floor(textW / 5.5));
	return (runs ?? []).map((run) => {
		const title = run.title && run.title !== run.name ? run.title : '';
		if (!title) return 44;
		const lines = Math.min(4, Math.max(1, Math.ceil(title.length / charsPerLine)));
		return 32 + lines * 16;
	});
}

/**
 * Estime la hauteur réelle (px) de chaque ligne de PR selon la longueur de son titre et la largeur de colonne.
 * @param {import('#lib/providers/git.js').GitPr[]} prs
 * @param {number} [colWidth]
 * @returns {number[]}
 */
export function estimatePrHeights(prs, colWidth = 520) {
	const textW = Math.max(170, colWidth - 75);
	const charsPerLine = Math.max(26, Math.floor(textW / 6.1));
	return (prs ?? []).map((pr) => {
		const lines = Math.min(3, Math.max(1, Math.ceil((pr.title?.length ?? 0) / charsPerLine)));
		return 43 + lines * 18;
	});
}

/**
 * Estime la hauteur réelle (px) de chaque ligne de commit selon la longueur du message et la largeur de colonne.
 * @param {import('#lib/providers/git.js').GitCommit[]} commits
 * @param {number} [colWidth]
 * @returns {number[]}
 */
export function estimateCommitHeights(commits, colWidth = 520) {
	const textW = Math.max(150, colWidth - 165);
	const charsPerLine = Math.max(22, Math.floor(textW / 6.5));
	return (commits ?? []).map((c) => {
		const lines = Math.min(2, Math.max(1, Math.ceil((c.message?.length ?? 0) / charsPerLine)));
		return 28 + lines * 19;
	});
}

/**
 * Alloue dynamiquement les lignes entre plusieurs sections empilées dans une même colonne :
 * - garantit d'abord 1 ligne à chaque section non vide si possible ;
 * - distribue ensuite en round-robin tant qu'il reste la place d'une ligne ;
 * - ne laisse jamais « +N » au-dessus d'un espace suffisant pour une ligne de plus.
 * @param {number} availH
 * @param {{ key: string, count: number, heights?: number[], defaultH: number, gap: number }[]} sections
 */
function allocateColumnSections(availH, sections) {
	/** @type {Record<string, number>} */
	const taken = Object.fromEntries(sections.map((s) => [s.key, 0]));
	if (!sections.length) return { taken, leftover: Math.max(0, availH), allShown: true };

	const heightAt = (/** @type {typeof sections[number]} */ sec, /** @type {number} */ idx) =>
		sec.heights?.[idx] ?? sec.defaultH;

	const fixedCost =
		COL_SAFETY_PX +
		Math.max(0, sections.length - 1) * BLOCK_GAP +
		sections.reduce((sum, s) => sum + SEC_HEAD_H + (s.count === 0 ? EMPTY_STATE_H : 0), 0);

	let rem = availH - fixedCost;

	// Passe 1 : 1 ligne minimale par section non vide.
	for (const sec of sections) {
		if (sec.count <= 0) continue;
		const h0 = heightAt(sec, 0);
		if (rem >= h0 || taken[sec.key] === 0) {
			if (rem >= h0 || sections.every((s) => taken[s.key] === 0)) {
				taken[sec.key] = 1;
				rem -= h0;
			}
		}
	}

	// Passe 2 : distribution équilibrée tant qu'au moins une ligne supplémentaire tient dans `rem`.
	let progress = true;
	while (progress) {
		progress = false;
		for (const sec of sections) {
			const cur = taken[sec.key];
			if (cur >= sec.count) continue;
			const addH = heightAt(sec, cur) + (cur > 0 ? sec.gap : 0);
			if (rem >= addH) {
				taken[sec.key] = cur + 1;
				rem -= addH;
				progress = true;
			}
		}
	}

	const allShown = sections.every((s) => taken[s.key] >= s.count);
	return { taken, leftover: Math.max(0, rem), allShown };
}

/**
 * Calcule le nombre de lignes visibles par colonne d'après la hauteur réellement libre :
 * - aucun plafond arbitraire à 4 lignes ;
 * - « +N » n'apparaît que s'il ne reste plus la place d'une ligne dans la colonne ;
 * - en mode étroit (560–999 px), décide si l'Activité tient directement sous Dépôt dans l'APERÇU ;
 * - signale `growActivity` / `growTraffic` quand tout est déjà montré et qu'il reste de la place.
 * @param {'narrow' | 'wide'} mode
 * @param {number} availHeight Hauteur utile de la grille (px), ou 0 avant mesure.
 * @param {{
 *   runCount?: number,
 *   prCount?: number,
 *   commitCount?: number,
 *   runHeights?: number[],
 *   prHeights?: number[],
 *   commitHeights?: number[],
 *   showActivity?: boolean,
 *   trafficVisible?: boolean,
 *   trafficQuietNote?: boolean,
 *   commitsOnLeft?: boolean,
 *   bothHidden?: boolean,
 *   colWidth?: number
 * }} [opts]
 */
export function planLargeCounts(mode, availHeight, opts = {}) {
	const runCount = opts.runCount ?? 15;
	const prCount = opts.prCount ?? 10;
	const commitCount = opts.commitCount ?? 15;
	const showActivity = opts.showActivity ?? !opts.bothHidden;
	const trafficVisible = opts.trafficVisible ?? false;
	const trafficQuietNote = opts.trafficQuietNote ?? false;
	const colWidth = opts.colWidth ?? (mode === 'narrow' ? 820 : 540);

	// Avant la première mesure clientHeight : repli raisonnable, recalculé immédiatement au montage.
	if (!availHeight || availHeight <= 0) {
		return {
			maxRuns: Math.min(runCount, 4),
			maxPrs: Math.min(prCount, 3),
			maxCommits: Math.min(commitCount, 4),
			maxTrafficItems: 3,
			inlineActivity: false,
			growActivity: false,
			growTraffic: false
		};
	}

	if (mode === 'narrow') {
		const narrowRepoH = colWidth < 680 ? 68 : 44;
		const minRunsH =
			SEC_HEAD_H +
			(runCount === 0
				? EMPTY_STATE_H
				: (opts.runHeights?.[0] ?? RUN_DEFAULT_H) +
					(runCount >= 2 ? (opts.runHeights?.[1] ?? RUN_DEFAULT_H) + RUN_GAP : 0));
		const minPrsH =
			SEC_HEAD_H + (prCount === 0 ? EMPTY_STATE_H : (opts.prHeights?.[0] ?? PR_DEFAULT_H));
		const minCommitsH =
			SEC_HEAD_H +
			(commitCount === 0 ? EMPTY_STATE_H : (opts.commitHeights?.[0] ?? COMMIT_DEFAULT_H));
		const minOverviewNeed =
			narrowRepoH +
			BLOCK_GAP +
			ACTIVITY_COMPACT_H +
			BLOCK_GAP +
			minRunsH +
			BLOCK_GAP +
			minPrsH +
			BLOCK_GAP +
			minCommitsH;

		const inlineActivity = Boolean(showActivity && availHeight >= minOverviewNeed);
		const usedTop = narrowRepoH + BLOCK_GAP + (inlineActivity ? ACTIVITY_COMPACT_H + BLOCK_GAP : 0);
		const { taken, leftover, allShown } = allocateColumnSections(availHeight - usedTop, [
			{
				key: 'runs',
				count: runCount,
				heights: opts.runHeights,
				defaultH: RUN_DEFAULT_H,
				gap: RUN_GAP
			},
			{ key: 'prs', count: prCount, heights: opts.prHeights, defaultH: PR_DEFAULT_H, gap: PR_GAP },
			{
				key: 'commits',
				count: commitCount,
				heights: opts.commitHeights,
				defaultH: COMMIT_DEFAULT_H,
				gap: COMMIT_GAP
			}
		]);
		const trafficItems = Math.max(
			2,
			Math.min(4, Math.floor((availHeight - 92 - TRAFFIC_BASE_H) / TRAFFIC_ITEM_H))
		);
		return {
			maxRuns: taken.runs,
			maxPrs: taken.prs,
			maxCommits: taken.commits,
			maxTrafficItems: trafficItems,
			inlineActivity,
			growActivity: Boolean(inlineActivity && allShown && leftover >= 36),
			growTraffic: true
		};
	}

	// Mode `wide` (2 colonnes) :
	// Colonne gauche : Dépôt + Activité? + Trafic? (ou note 403 + Derniers commits si !trafficVisible)
	// Colonne droite : Actions récentes + Pull Requests ouvertes (+ Derniers commits si trafficVisible)
	const commitsOnLeft = opts.commitsOnLeft ?? !trafficVisible;

	const repoBlockH = colWidth < 500 ? 104 : 86;
	const quietNoteH = colWidth < 520 ? 50 : 34;
	const compactWideActivity = Boolean(showActivity && trafficVisible && availHeight < 480);
	let leftFixed = repoBlockH;
	if (showActivity)
		leftFixed += BLOCK_GAP + (compactWideActivity ? ACTIVITY_COMPACT_H : ACTIVITY_MIN_H);
	if (trafficQuietNote && !trafficVisible) leftFixed += BLOCK_GAP + quietNoteH;

	let maxCommits = 0;
	let maxTrafficItems = 3;
	let growActivity = false;
	let growTraffic = false;

	if (commitsOnLeft) {
		const leftForCommits = availHeight - leftFixed - BLOCK_GAP;
		const leftAlloc = allocateColumnSections(leftForCommits, [
			{
				key: 'commits',
				count: commitCount,
				heights: opts.commitHeights,
				defaultH: COMMIT_DEFAULT_H,
				gap: COMMIT_GAP
			}
		]);
		maxCommits = leftAlloc.taken.commits;
		growActivity = Boolean(showActivity && leftAlloc.allShown && leftAlloc.leftover >= 24);
	} else {
		// Trafic affiché en colonne gauche : calcule combien d'items de top tiennent (0..4) sans jamais rogner.
		const freeForTraffic = availHeight - leftFixed - BLOCK_GAP;
		const trafficChartOnlyH = 186;
		const trafficListsHeaderH = 34;
		maxTrafficItems =
			freeForTraffic < trafficChartOnlyH + trafficListsHeaderH + TRAFFIC_ITEM_H
				? 0
				: Math.min(
						4,
						Math.floor((freeForTraffic - trafficChartOnlyH - trafficListsHeaderH) / TRAFFIC_ITEM_H)
					);
		const trafficUsed =
			trafficChartOnlyH +
			(maxTrafficItems > 0 ? trafficListsHeaderH + maxTrafficItems * TRAFFIC_ITEM_H : 0);
		const leftSurplus = freeForTraffic - trafficUsed;
		growActivity = Boolean(showActivity && leftSurplus >= 36);
		growTraffic = leftSurplus >= 16;
	}

	const rightSections = [
		{
			key: 'runs',
			count: runCount,
			heights: opts.runHeights,
			defaultH: RUN_DEFAULT_H,
			gap: RUN_GAP
		},
		{ key: 'prs', count: prCount, heights: opts.prHeights, defaultH: PR_DEFAULT_H, gap: PR_GAP }
	];
	if (!commitsOnLeft) {
		rightSections.push({
			key: 'commits',
			count: commitCount,
			heights: opts.commitHeights,
			defaultH: COMMIT_DEFAULT_H,
			gap: COMMIT_GAP
		});
	}

	const rightAlloc = allocateColumnSections(availHeight, rightSections);
	if (!commitsOnLeft) {
		maxCommits = rightAlloc.taken.commits;
	}

	return {
		maxRuns: rightAlloc.taken.runs,
		maxPrs: rightAlloc.taken.prs,
		maxCommits,
		maxTrafficItems,
		inlineActivity: false,
		growActivity,
		growTraffic
	};
}

/**
 * Découpe la matrice d'activité sur 12 ou 26 semaines avec niveaux 0..4 et infobulles localisées.
 * @param {number[]} weeks26
 * @param {12 | 26} weeks
 */
export function activityCells(weeks26, weeks) {
	const count = weeks * 7;
	const raw = Array.isArray(weeks26) ? weeks26 : [];
	const slice =
		raw.length >= count
			? raw.slice(-count)
			: [...new Array(Math.max(0, count - raw.length)).fill(0), ...raw];
	const maxVal = Math.max(1, ...slice);
	const dayLabels = [t('lun.'), t('mar.'), t('mer.'), t('jeu.'), t('ven.'), t('sam.'), t('dim.')];
	return slice.map((val, idx) => {
		const level =
			val <= 0
				? 0
				: val >= Math.ceil(maxVal * 0.78)
					? 4
					: val >= Math.ceil(maxVal * 0.5)
						? 3
						: val >= Math.ceil(maxVal * 0.25)
							? 2
							: 1;
		const weekBack = weeks - Math.floor(idx / 7);
		const day = dayLabels[idx % 7];
		const label = t(
			{ one: 'S-{w} ({day}) · {n} commit', other: 'S-{w} ({day}) · {n} commits' },
			{ w: weekBack, day, n: val }
		);
		return { val, level, label };
	});
}

/**
 * Âge court localisé depuis un horodatage ms (`18 min`, `4 h`, `5 j`, `3 mois`).
 * @param {number | null | undefined} atMs
 * @param {number} [nowMs]
 */
export function shortAge(atMs, nowMs = Date.now()) {
	if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return '—';
	const diffSec = Math.max(0, Math.round((nowMs - atMs) / 1000));
	if (diffSec < 60) return t('< 1 min');
	const mins = Math.round(diffSec / 60);
	if (mins < 60) return t('{n} min', { n: mins });
	const hours = Math.round(mins / 60);
	if (hours < 24) return t('{n} h', { n: hours });
	const days = Math.round(hours / 24);
	if (days < 45) return t('{n} j', { n: days });
	const months = Math.max(1, Math.round(days / 30));
	return t('{n} mois', { n: months });
}

/**
 * Durée d'une exécution CI en secondes (`3m 42s`, `28s`).
 * @param {number | null | undefined} sec
 */
export function formatRunDuration(sec) {
	if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return '';
	const m = Math.floor(sec / 60);
	const s = Math.round(sec % 60);
	return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

/**
 * Formate un nombre entier dans la locale courante.
 * @param {number | null | undefined} value
 */
export function fmtInt(value) {
	return typeof value === 'number' && Number.isFinite(value)
		? Math.round(value).toLocaleString(locale())
		: '—';
}

/**
 * Formate une date `YYYY-MM-DD` courte dans la locale courante (`17 déc.`).
 * @param {string} isoDate
 */
export function shortDay(isoDate) {
	const ms = Date.parse(`${isoDate}T12:00:00Z`);
	if (!Number.isFinite(ms)) return isoDate;
	return new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
}

/**
 * Texte de détail par état pour le bouton `+N à voir` de la petite carte.
 * @param {SmallOverflow} overflow
 */
export function overflowDetail(overflow) {
	/** @type {string[]} */
	const parts = [];
	if (overflow.failCount) {
		parts.push(t({ one: '{n} échec', other: '{n} échecs' }, { n: overflow.failCount }));
	}
	if (overflow.conflictCount) {
		parts.push(t({ one: '{n} conflit', other: '{n} conflits' }, { n: overflow.conflictCount }));
	}
	if (overflow.reviewCount) {
		parts.push(t('{n} à relire', { n: overflow.reviewCount }));
	}
	if (overflow.calmCount && overflow.hasAction) {
		parts.push(t({ one: '{n} calme', other: '{n} calmes' }, { n: overflow.calmCount }));
	}
	return parts.join(' · ');
}
