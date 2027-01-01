import { locale, t } from '#lib/i18n/t.js';
import { repoNeedsAction } from '#lib/providers/git.js';

/**
 * Mise en page adaptative de la carte Git :
 * - choix du format (petite, étroite, grande) selon largeur ET hauteur réelles ;
 * - aucune constante en px fixe dans le navigateur : les fonctions `planSmallRowsMeasured` et
 *   `planMeasuredLarge` travaillent sur les vraies hauteurs DOM mesurées (quelle que soit la
 *   taille racine 14 / 16 / 19,2 / 28,8 px, `--ui-scale` ou la police chargée) ;
 * - rééquilibrage automatique des colonnes (déplacement de `Derniers commits` + mise à l'échelle
 *   bornée quand tout est affiché et qu'il reste de la hauteur libre).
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
 * @typedef {{
 *   key: string,
 *   count: number,
 *   headH: number,
 *   emptyH: number,
 *   heights: number[],
 *   gap: number
 * }} MeasuredSection
 * @typedef {{
 *   colGap: number,
 *   repoH: number,
 *   activityH: number,
 *   trafficBaseH: number,
 *   trafficListsOverheadH: number,
 *   trafficItemHeights: number[],
 *   trafficItemGap: number,
 *   trafficQuietNoteH: number,
 *   runs: MeasuredSection,
 *   prs: MeasuredSection,
 *   commits: MeasuredSection,
 *   showActivity: boolean,
 *   trafficVisible: boolean,
 *   trafficQuietNote: boolean,
 *   defaultCommitsOnLeft?: boolean,
 *   safetyPx?: number
 * }} MeasuredLargeInput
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
 * Résumé de débordement : compte exact par état (`échec`, `conflit`, `à relire`, `calmes`).
 * @param {GitRepo[]} hidden
 * @returns {SmallOverflow | null}
 */
export function buildSmallOverflow(hidden) {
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
 * Empaquette les dépôts dans la hauteur disponible de la petite carte à partir de leurs VRAIES
 * hauteurs mesurées dans le DOM (aucune constante en px fixe) :
 * 1. Si tous tiennent en entier (`full`), on les affiche tous en entier.
 * 2. Sinon, les dépôts calmes passent sur 1 ligne (`compact`), puis dans « +N calmes ».
 * 3. Si les dépôts à traiter seuls ne tiennent pas en `full`, ils passent sur 1 ligne (`compact`)
 *    pour qu'aucun échec, conflit ni PR à relire ne soit caché.
 * 4. Si même en 1 ligne tout ne tient pas, les plus urgents restent visibles et le reste passe dans
 *    « +N à voir » avec le compte exact par état.
 * @param {GitRepo[]} rawRepos
 * @param {number} availHeight Hauteur utile de la liste en px (`0` = pas encore mesuré / hauteur libre).
 * @param {{
 *   fullHeights: number[],
 *   compactHeights: number[],
 *   moreH: number,
 *   gap: number,
 *   safetyPx?: number
 * }} measured Hauteurs mesurées dans l'ordre trié (`sortGitRepos`).
 * @returns {{ rows: SmallRowPlan[], overflow: SmallOverflow | null }}
 */
export function planSmallRowsMeasured(rawRepos, availHeight, measured) {
	const sorted = sortGitRepos(rawRepos);
	if (!sorted.length) return { rows: [], overflow: null };

	if (!availHeight || availHeight <= 0) {
		return {
			rows: sorted.map((repo) => ({ repo, density: 'full' })),
			overflow: null
		};
	}

	const { fullHeights, compactHeights, moreH, gap, safetyPx = 1 } = measured;
	const idxOf = new Map(sorted.map((r, i) => [r.id, i]));
	/** @param {SmallRowPlan} item */
	const rowH = (item) => {
		const idx = idxOf.get(item.repo.id) ?? 0;
		const arr = item.density === 'full' ? fullHeights : compactHeights;
		return arr[idx] ?? arr[0] ?? 44;
	};
	/** @param {SmallRowPlan[]} rows @param {boolean} withMore */
	const totalH = (rows, withMore) => {
		const count = rows.length + (withMore ? 1 : 0);
		if (!count) return 0;
		const sum = rows.reduce((acc, item) => acc + rowH(item), 0);
		return sum + (withMore ? moreH : 0) + Math.max(0, count - 1) * gap + safetyPx;
	};

	// 1. Essai tout en entier (`full`).
	const allFull = sorted.map((repo) => ({ repo, density: /** @type {const} */ ('full') }));
	if (totalH(allFull, false) <= availHeight) {
		return { rows: allFull, overflow: null };
	}

	const actionRepos = sorted.filter(repoNeedsAction);
	const calmRepos = sorted.filter((r) => !repoNeedsAction(r));

	// 2. Toutes les actions en `full` + autant de calmes en `compact` que possible.
	const fullActions = actionRepos.map((repo) => ({ repo, density: /** @type {const} */ ('full') }));
	if (totalH(fullActions, calmRepos.length > 0) <= availHeight) {
		const allCalmCompact = [
			...fullActions,
			...calmRepos.map((repo) => ({ repo, density: /** @type {const} */ ('compact') }))
		];
		if (totalH(allCalmCompact, false) <= availHeight) {
			const upgraded = allCalmCompact.map((item) => ({ ...item }));
			for (let i = fullActions.length; i < upgraded.length; i += 1) {
				const candidate = upgraded.map((item, idx) =>
					idx === i ? { ...item, density: /** @type {const} */ ('full') } : item
				);
				if (totalH(candidate, false) <= availHeight) {
					upgraded[i].density = 'full';
				} else {
					break;
				}
			}
			return { rows: upgraded, overflow: null };
		}
		/** @type {SmallRowPlan[]} */
		const rows = [...fullActions];
		let shownCalm = 0;
		for (const repo of calmRepos) {
			const remaining = calmRepos.length - (shownCalm + 1);
			const next = [...rows, { repo, density: /** @type {const} */ ('compact') }];
			if (totalH(next, remaining > 0) <= availHeight) {
				rows.push({ repo, density: 'compact' });
				shownCalm += 1;
			} else {
				break;
			}
		}
		return { rows, overflow: buildSmallOverflow(calmRepos.slice(shownCalm)) };
	}

	// 3. Hauteur serrée : actions en 1 ligne (`compact`) pour qu'aucun dépôt à traiter ne soit caché.
	const compactActions = actionRepos.map((repo) => ({
		repo,
		density: /** @type {const} */ ('compact')
	}));
	if (totalH(compactActions, calmRepos.length > 0) <= availHeight) {
		/** @type {SmallRowPlan[]} */
		const rows = compactActions.map((item) => ({ ...item }));
		for (let i = 0; i < rows.length; i += 1) {
			const candidate = rows.map((r, idx) =>
				idx === i ? { ...r, density: /** @type {const} */ ('full') } : r
			);
			if (totalH(candidate, calmRepos.length > 0) <= availHeight) {
				rows[i].density = 'full';
			} else {
				break;
			}
		}
		let shownCalm = 0;
		for (const repo of calmRepos) {
			const remaining = calmRepos.length - (shownCalm + 1);
			const next = [...rows, { repo, density: /** @type {const} */ ('compact') }];
			if (totalH(next, remaining > 0) <= availHeight) {
				rows.push({ repo, density: 'compact' });
				shownCalm += 1;
			} else {
				break;
			}
		}
		return { rows, overflow: buildSmallOverflow(calmRepos.slice(shownCalm)) };
	}

	// 4. Même en 1 ligne, toutes les actions ne tiennent pas : les plus urgentes + `+N à voir`.
	/** @type {SmallRowPlan[]} */
	const rows = [];
	let shown = 0;
	for (const repo of sorted) {
		const remaining = sorted.length - (shown + 1);
		const next = [...rows, { repo, density: /** @type {const} */ ('compact') }];
		if (totalH(next, remaining > 0) <= availHeight || rows.length === 0) {
			rows.push({ repo, density: 'compact' });
			shown += 1;
		} else {
			break;
		}
	}
	return { rows, overflow: buildSmallOverflow(sorted.slice(shown)) };
}

/**
 * Repli SSR / hors navigateur (en `rem` proportionnés à `rootPx`) : dans le navigateur, la carte
 * utilise toujours `planSmallRowsMeasured` avec les vraies hauteurs DOM.
 * @param {GitRepo[]} rawRepos
 * @param {number} availHeight
 * @param {number} availWidth
 * @param {{ coarse?: boolean, rootPx?: number }} [opts]
 */
export function planSmallRows(rawRepos, availHeight, availWidth, opts = {}) {
	const sorted = sortGitRepos(rawRepos);
	const rem = opts.rootPx ?? 16;
	const coarse = Boolean(opts.coarse);
	const narrow = availWidth > 0 && availWidth < 380;
	const compactH = coarse ? Math.max(44, 2.75 * rem) : (narrow ? 2.25 : 2.15) * rem;
	const moreH = coarse ? Math.max(44, 2.75 * rem) : 2.25 * rem;
	const fullHeights = sorted.map((repo) => {
		const hasPr = repo.conflictCount > 0 || repo.reviewCount > 0;
		const hasCommit = Boolean(repo.commits?.length) && !repo.error;
		const h =
			(narrow ? 1.45 : 1.32) * rem +
			(hasPr ? 1.25 * rem : 0) +
			(hasCommit ? 1.15 * rem : 0) +
			(coarse ? 0.9 : 0.78) * rem;
		return Math.max(coarse ? 44 : 2.5 * rem, h);
	});
	const compactHeights = sorted.map(() => compactH);
	return planSmallRowsMeasured(sorted, availHeight, {
		fullHeights,
		compactHeights,
		moreH,
		gap: 0.3 * rem,
		safetyPx: 1
	});
}

/**
 * Alloue dynamiquement les lignes entre plusieurs sections empilées dans une même colonne à partir
 * des vraies hauteurs mesurées de chaque ligne :
 * - garantit d'abord 1 ligne à chaque section non vide si possible ;
 * - distribue ensuite en round-robin tant qu'une ligne supplémentaire de n'importe quelle section tient ;
 * - ne laisse jamais « +N » au-dessus d'un espace suffisant pour une ligne de plus.
 * @param {number} availH
 * @param {MeasuredSection[]} sections
 * @param {{ colGap?: number, safetyPx?: number }} [opts]
 */
export function allocateColumnSections(availH, sections, opts = {}) {
	const colGap = opts.colGap ?? 0;
	const safetyPx = opts.safetyPx ?? 1;
	/** @type {Record<string, number>} */
	const taken = Object.fromEntries(sections.map((s) => [s.key, 0]));
	if (!sections.length) return { taken, usedH: 0, leftover: Math.max(0, availH), allShown: true };

	/** @param {MeasuredSection} sec @param {number} idx */
	const heightAt = (sec, idx) => sec.heights[idx] ?? sec.heights[sec.heights.length - 1] ?? 0;

	const fixedCost =
		safetyPx +
		Math.max(0, sections.length - 1) * colGap +
		sections.reduce((sum, s) => sum + s.headH + (s.count === 0 ? s.emptyH : 0), 0);

	let rem = availH - fixedCost;

	// Passe 1 : 1 ligne minimale par section non vide.
	for (const sec of sections) {
		if (sec.count <= 0) continue;
		const h0 = heightAt(sec, 0);
		if (rem >= h0 || sections.every((s) => taken[s.key] === 0)) {
			taken[sec.key] = 1;
			rem -= h0;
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

	let usedH = Math.max(0, sections.length - 1) * colGap;
	for (const sec of sections) {
		const k = taken[sec.key];
		usedH += sec.headH;
		if (sec.count === 0) {
			usedH += sec.emptyH;
		} else if (k > 0) {
			for (let i = 0; i < k; i += 1) usedH += heightAt(sec, i);
			usedH += Math.max(0, k - 1) * sec.gap;
		}
	}

	const allShown = sections.every((s) => taken[s.key] >= s.count);
	return { taken, usedH, leftover: Math.max(0, availH - usedH), allShown };
}

/**
 * Calcule la hauteur réelle du bloc Trafic pour `k` lignes de top (0..N) à partir des mesures DOM.
 * @param {MeasuredLargeInput} m
 * @param {number} k
 */
function measuredTrafficHeight(m, k) {
	if (!m.trafficVisible) return 0;
	if (k <= 0 || !m.trafficItemHeights.length) return m.trafficBaseH;
	const n = Math.min(k, m.trafficItemHeights.length);
	let itemsH = 0;
	for (let i = 0; i < n; i += 1) itemsH += m.trafficItemHeights[i];
	itemsH += Math.max(0, n - 1) * m.trafficItemGap;
	return m.trafficBaseH + m.trafficListsOverheadH + itemsH;
}

/**
 * Nombre maximal de lignes de top Trafic (0..maxAvail) qui tiennent dans `freeH`.
 * @param {MeasuredLargeInput} m
 * @param {number} freeH
 */
function fitTrafficItems(m, freeH) {
	if (!m.trafficVisible) return 0;
	const maxAvail = m.trafficItemHeights.length;
	for (let k = maxAvail; k >= 0; k -= 1) {
		if (measuredTrafficHeight(m, k) <= freeH) return k;
	}
	return 0;
}

/**
 * Calcule un facteur d'échelle raisonnable (`1.0`..`1.22`) quand tout le contenu est affiché
 * et qu'il reste une marge verticale importante.
 * @param {number} availH
 * @param {number} maxColUsedH
 * @param {boolean} allShown
 */
function computeComfortScale(availH, maxColUsedH, allShown) {
	if (!allShown || availH <= 0 || maxColUsedH <= 0) return 1;
	const fillRatio = maxColUsedH / availH;
	if (fillRatio >= 0.78) return 1;
	const raw = Math.min(1.22, Math.max(1, Math.pow(0.84 / fillRatio, 0.42)));
	return Math.round(raw * 50) / 50;
}

/**
 * Planifie la grande carte (étroite ou large) à partir des VRAIES hauteurs DOM mesurées :
 * - aucun plafond arbitraire, aucune constante en px fixe ;
 * - évalue les deux placements de `Derniers commits` (gauche vs droite) :
 *   1) préfère le placement qui montre le plus d'éléments (réduit les `+N`) ;
 *   2) quand tout est déjà montré, déplace `Derniers commits` dans la colonne la plus courte
 *      si le déséquilibre est marqué ;
 * - quand tout est montré et qu'il reste du vide, agrandit modérément lignes et texte (`rowScale`
 *   <= 1.22) et la hauteur de la matrice (`actScale` <= 1.32, le cadre suivant toujours la matrice).
 * @param {'narrow' | 'wide'} mode
 * @param {number} availHeight
 * @param {MeasuredLargeInput} m
 */
export function planMeasuredLarge(mode, availHeight, m) {
	const colGap = m.colGap ?? 0;
	const safetyPx = m.safetyPx ?? 1;

	if (!availHeight || availHeight <= 0) {
		return {
			maxRuns: Math.min(m.runs.count, 4),
			maxPrs: Math.min(m.prs.count, 3),
			maxCommits: Math.min(m.commits.count, 4),
			maxTrafficItems: Math.min(m.trafficItemHeights.length || 3, 3),
			inlineActivity: false,
			commitsOnLeft: mode === 'wide' && !m.trafficVisible,
			rowScale: 1,
			actScale: 1
		};
	}

	if (mode === 'narrow') {
		const minRunsH =
			m.runs.headH +
			(m.runs.count === 0
				? m.runs.emptyH
				: (m.runs.heights[0] ?? 0) +
					(m.runs.count >= 2 ? (m.runs.heights[1] ?? m.runs.heights[0] ?? 0) + m.runs.gap : 0));
		const minPrsH = m.prs.headH + (m.prs.count === 0 ? m.prs.emptyH : (m.prs.heights[0] ?? 0));
		const minCommitsH =
			m.commits.headH + (m.commits.count === 0 ? m.commits.emptyH : (m.commits.heights[0] ?? 0));
		const minOverviewNeed =
			safetyPx +
			m.repoH +
			colGap +
			m.activityH +
			colGap +
			minRunsH +
			colGap +
			minPrsH +
			colGap +
			minCommitsH;

		const inlineActivity = Boolean(
			m.showActivity && m.activityH > 0 && availHeight >= minOverviewNeed
		);
		const usedTop = m.repoH + colGap + (inlineActivity ? m.activityH + colGap : 0);
		const alloc = allocateColumnSections(availHeight - usedTop, [m.runs, m.prs, m.commits], {
			colGap,
			safetyPx
		});
		const freeForTrafficTab =
			availHeight -
			m.repoH -
			colGap -
			(!inlineActivity && m.showActivity ? m.activityH + colGap : 0) -
			safetyPx;
		const maxTrafficItems = fitTrafficItems(m, freeForTrafficTab);
		const totalUsed = usedTop + alloc.usedH;
		const rowScale = computeComfortScale(availHeight, totalUsed, alloc.allShown);
		const actScale =
			inlineActivity && alloc.allShown && alloc.leftover > 48
				? Math.min(1.25, Math.round((1 + alloc.leftover / (availHeight * 2.2)) * 50) / 50)
				: 1;

		return {
			maxRuns: alloc.taken.runs,
			maxPrs: alloc.taken.prs,
			maxCommits: alloc.taken.commits,
			maxTrafficItems,
			inlineActivity,
			commitsOnLeft: false,
			rowScale,
			actScale
		};
	}

	// Mode `wide` (2 colonnes)
	const defaultOnLeft = m.defaultCommitsOnLeft ?? !m.trafficVisible;
	let leftFixedNoTraffic = m.repoH;
	if (m.showActivity && m.activityH > 0) leftFixedNoTraffic += colGap + m.activityH;
	if (m.trafficQuietNote && !m.trafficVisible && m.trafficQuietNoteH > 0) {
		leftFixedNoTraffic += colGap + m.trafficQuietNoteH;
	}

	const freeForTraffic = availHeight - leftFixedNoTraffic - colGap - safetyPx;
	const maxTrafficItems = fitTrafficItems(m, freeForTraffic);
	const leftFixedWithTraffic =
		leftFixedNoTraffic +
		(m.trafficVisible ? colGap + measuredTrafficHeight(m, maxTrafficItems) : 0);

	// Option L : Derniers commits dans la colonne gauche
	const leftForCommits = availHeight - leftFixedWithTraffic - colGap;
	const minCommitNeed =
		safetyPx +
		m.commits.headH +
		(m.commits.count === 0 ? m.commits.emptyH : (m.commits.heights[0] ?? 0));
	const optionLViable = !m.trafficVisible || leftForCommits >= minCommitNeed;
	const cLeft = allocateColumnSections(leftForCommits, [m.commits], { colGap, safetyPx });
	const rLeft = allocateColumnSections(availHeight, [m.runs, m.prs], { colGap, safetyPx });
	const hiddenL =
		Math.max(0, m.runs.count - rLeft.taken.runs) +
		Math.max(0, m.prs.count - rLeft.taken.prs) +
		Math.max(0, m.commits.count - cLeft.taken.commits);
	const usedLeftL = leftFixedWithTraffic + colGap + cLeft.usedH;
	const usedRightL = rLeft.usedH;

	// Option R : Derniers commits dans la colonne droite
	const rRight = allocateColumnSections(availHeight, [m.runs, m.prs, m.commits], {
		colGap,
		safetyPx
	});
	const hiddenR =
		Math.max(0, m.runs.count - rRight.taken.runs) +
		Math.max(0, m.prs.count - rRight.taken.prs) +
		Math.max(0, m.commits.count - rRight.taken.commits);
	const usedLeftR = leftFixedWithTraffic;
	const usedRightR = rRight.usedH;

	let commitsOnLeft = defaultOnLeft;
	if (optionLViable && hiddenL < hiddenR) {
		commitsOnLeft = true;
	} else if (hiddenR < hiddenL) {
		commitsOnLeft = false;
	} else {
		// Même nombre d'éléments masqués (souvent 0) : si le déséquilibre entre colonnes est marqué,
		// déplace Derniers commits vers la colonne la plus courte.
		const imbL = Math.abs(usedLeftL - usedRightL);
		const imbR = Math.abs(usedLeftR - usedRightR);
		const imbDef = defaultOnLeft ? imbL : imbR;
		const imbAlt = defaultOnLeft ? imbR : imbL;
		const threshold = Math.max(260, availHeight * 0.25);
		if (imbDef >= threshold && imbAlt < imbDef - 60) {
			if (!defaultOnLeft && optionLViable) commitsOnLeft = true;
			else if (defaultOnLeft) commitsOnLeft = false;
		}
	}

	const maxRuns = commitsOnLeft ? rLeft.taken.runs : rRight.taken.runs;
	const maxPrs = commitsOnLeft ? rLeft.taken.prs : rRight.taken.prs;
	const maxCommits = commitsOnLeft ? cLeft.taken.commits : rRight.taken.commits;
	const allShown = commitsOnLeft ? cLeft.allShown && rLeft.allShown : rRight.allShown;
	const usedLeft = commitsOnLeft ? usedLeftL : usedLeftR;
	const usedRight = commitsOnLeft ? usedRightL : usedRightR;

	const rowScale = computeComfortScale(availHeight, Math.max(usedLeft, usedRight), allShown);
	const leftSpare = Math.max(0, availHeight - usedLeft);
	const actScale =
		m.showActivity && m.activityH > 0 && allShown && leftSpare > 60
			? Math.min(1.32, Math.round((1 + leftSpare / (availHeight * 2.2)) * 50) / 50)
			: 1;

	return {
		maxRuns,
		maxPrs,
		maxCommits,
		maxTrafficItems,
		inlineActivity: false,
		commitsOnLeft,
		rowScale,
		actScale
	};
}

/**
 * Repli SSR / hors navigateur (en `rem` proportionnés à `rootPx`) : dans le navigateur, la carte
 * utilise toujours `planMeasuredLarge` avec les vraies hauteurs DOM.
 * @param {'narrow' | 'wide'} mode
 * @param {number} availHeight
 * @param {{
 *   runCount?: number,
 *   prCount?: number,
 *   commitCount?: number,
 *   showActivity?: boolean,
 *   trafficVisible?: boolean,
 *   trafficQuietNote?: boolean,
 *   commitsOnLeft?: boolean,
 *   bothHidden?: boolean,
 *   rootPx?: number
 * }} [opts]
 */
export function planLargeCounts(mode, availHeight, opts = {}) {
	const rem = opts.rootPx ?? 16;
	const runCount = opts.runCount ?? 15;
	const prCount = opts.prCount ?? 10;
	const commitCount = opts.commitCount ?? 15;
	const showActivity = opts.showActivity ?? !opts.bothHidden;
	const trafficVisible = opts.trafficVisible ?? false;
	const trafficQuietNote = opts.trafficQuietNote ?? false;

	return planMeasuredLarge(mode, availHeight, {
		colGap: 0.75 * rem,
		repoH: (mode === 'narrow' ? 2.8 : 5.4) * rem,
		activityH: showActivity ? (mode === 'narrow' ? 10.2 : 10.8) * rem : 0,
		trafficBaseH: trafficVisible ? 11.6 * rem : 0,
		trafficListsOverheadH: 2.1 * rem,
		trafficItemHeights: trafficVisible ? [1.9 * rem, 1.9 * rem, 1.9 * rem, 1.9 * rem] : [],
		trafficItemGap: 0.36 * rem,
		trafficQuietNoteH: trafficQuietNote && !trafficVisible ? 2.1 * rem : 0,
		runs: {
			key: 'runs',
			count: runCount,
			headH: 1.5 * rem,
			emptyH: 2.25 * rem,
			heights: new Array(runCount).fill(3.0 * rem),
			gap: 0.25 * rem
		},
		prs: {
			key: 'prs',
			count: prCount,
			headH: 1.5 * rem,
			emptyH: 2.25 * rem,
			heights: new Array(prCount).fill(3.8 * rem),
			gap: 0.3 * rem
		},
		commits: {
			key: 'commits',
			count: commitCount,
			headH: 1.5 * rem,
			emptyH: 2.25 * rem,
			heights: new Array(commitCount).fill(3.0 * rem),
			gap: 0.2 * rem
		},
		showActivity,
		trafficVisible,
		trafficQuietNote,
		defaultCommitsOnLeft: opts.commitsOnLeft
	});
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
 * Texte de détail par état pour le bouton `+N à voir` de la petite carte ou des vues multi-dépôts.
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

/**
 * Agrège les 12 dernières semaines (84 jours) en 12 totaux hebdomadaires pour la mini-courbe du tableau.
 * @param {number[] | undefined} weeks26
 * @returns {number[]}
 */
export function weeklyTotals12(weeks26) {
	const raw = Array.isArray(weeks26) ? weeks26 : [];
	const slice =
		raw.length >= 84
			? raw.slice(-84)
			: [...new Array(Math.max(0, 84 - raw.length)).fill(0), ...raw];
	/** @type {number[]} */
	const totals = [];
	for (let w = 0; w < 12; w += 1) {
		let sum = 0;
		for (let d = 0; d < 7; d += 1) sum += slice[w * 7 + d] || 0;
		totals.push(sum);
	}
	return totals;
}

/**
 * Calcule les points SVG (`polyline` et `polygon`) d'une mini-courbe 12 semaines
 * étalonnée entre 0 (bas) et le maximum du dépôt (haut), sur toute la hauteur disponible.
 * @param {number[] | undefined} weeks26
 * @param {number} [width]
 * @param {number} [height]
 */
export function sparklinePoints(weeks26, width = 88, height = 24) {
	const totals = weeklyTotals12(weeks26);
	const max = Math.max(0, ...totals);
	const padX = 1;
	const padY = 1;
	const usableW = Math.max(1, width - padX * 2);
	const usableH = Math.max(1, height - padY * 2);
	const pts = totals.map((val, i) => {
		const x = padX + (i / 11) * usableW;
		const ratio = max > 0 ? val / max : 0;
		const y = padY + (1 - ratio) * usableH;
		return `${x.toFixed(1)},${y.toFixed(1)}`;
	});
	const line = pts.join(' ');
	const bottomY = (height - padY).toFixed(1);
	const area = `${line} ${(width - padX).toFixed(1)},${bottomY} ${padX.toFixed(1)},${bottomY}`;
	return { line, area, max, totals };
}

/**
 * Calcule la grille de tuiles (M1) sur la place réelle disponible et les dimensions mesurées d'une tuile.
 * Les dépôts en échec / conflit / à relire arrivent toujours en tête : un dépôt en échec n'est jamais
 * caché derrière « calmes » (`overflow.hasAction` bascule sur « +N à voir » si un dépôt à traiter déborde).
 * @param {GitRepo[]} rawRepos
 * @param {number} availWidth
 * @param {number} availHeight
 * @param {{
 *   minTileW: number,
 *   minTileH: number,
 *   moreH: number,
 *   gap: number,
 *   safetyPx?: number
 * }} measured
 * @returns {{
 *   cols: number,
 *   rowsCount: number,
 *   visible: GitRepo[],
 *   overflow: SmallOverflow | null
 * }}
 */
export function planTileGrid(rawRepos, availWidth, availHeight, measured) {
	const sorted = sortGitRepos(rawRepos);
	if (!sorted.length) return { cols: 1, rowsCount: 0, visible: [], overflow: null };

	const gap = Math.max(0, measured.gap || 0);
	const minTileW = Math.max(120, measured.minTileW || 240);
	const minTileH = Math.max(80, measured.minTileH || 150);
	const moreH = Math.max(32, measured.moreH || 38);
	const safetyPx = measured.safetyPx ?? 2;

	const maxColsByWidth =
		availWidth > 0
			? Math.max(1, Math.min(4, Math.floor((availWidth + gap) / (minTileW + gap))))
			: 3;

	// Choix harmonieux du nombre de colonnes pour 2 à 6 dépôts (2->2x1, 3->3x1 ou 2x2, 4->2x2, 5-6->3x2).
	let cols = maxColsByWidth;
	if (sorted.length === 2) {
		cols = Math.min(2, maxColsByWidth);
	} else if (sorted.length === 3) {
		cols = Math.min(3, maxColsByWidth);
	} else if (sorted.length === 4) {
		cols = Math.min(2, maxColsByWidth);
	} else if (sorted.length <= 6) {
		cols = Math.min(3, maxColsByWidth);
	}

	if (!availHeight || availHeight <= 0) {
		return {
			cols,
			rowsCount: Math.ceil(sorted.length / cols),
			visible: sorted,
			overflow: null
		};
	}

	const maxRowsAll = Math.max(1, Math.floor((availHeight - safetyPx + gap) / (minTileH + gap)));
	const neededRows = Math.ceil(sorted.length / cols);
	if (neededRows <= maxRowsAll) {
		return {
			cols,
			rowsCount: neededRows,
			visible: sorted,
			overflow: null
		};
	}

	// Si élargir à plus de colonnes permet de tout afficher sans `+N`, on en profite (ex. 4 dépôts sur 3 ou 4 cols si très bas).
	if (maxColsByWidth > cols) {
		const altRows = Math.ceil(sorted.length / maxColsByWidth);
		if (altRows <= maxRowsAll) {
			return {
				cols: maxColsByWidth,
				rowsCount: altRows,
				visible: sorted,
				overflow: null
			};
		}
		cols = maxColsByWidth;
	}

	// Débordement : réserve la place du bouton `+N` en bas et ajuste le nombre de rangées de tuiles.
	const availWithMore = Math.max(minTileH, availHeight - moreH - gap - safetyPx);
	const maxRowsWithMore = Math.max(1, Math.floor((availWithMore + gap) / (minTileH + gap)));
	const capacity = Math.min(sorted.length, Math.max(1, cols * maxRowsWithMore));
	const visible = sorted.slice(0, capacity);
	const hidden = sorted.slice(capacity);
	return {
		cols,
		rowsCount: Math.ceil(visible.length / cols),
		visible,
		overflow: buildSmallOverflow(hidden)
	};
}

/**
 * Calcule les dimensions bornées de la matrice 12×7 dans une tuile (cases quasi carrées,
 * hauteur <= 25 % de la tuile et <= 7.5 rem) et la répartition des listes riches
 * (PR ouvertes → dernières actions → derniers commits) dans la hauteur restante mesurée.
 * @param {number} tileH Hauteur disponible d'une tuile (px).
 * @param {number} tileInnerW Largeur intérieure disponible d'une tuile (px).
 * @param {{
 *   rootPx?: number,
 *   showActivity?: boolean,
 *   prCount: number,
 *   runCount: number,
 *   commitCount: number,
 *   fixedH: number,
 *   rowH?: number,
 *   secHeadH?: number,
 *   emptyLineH?: number,
 *   gap?: number
 * }} opts
 */
export function planTileBody(tileH, tileInnerW, opts) {
	const rem = opts.rootPx ?? 16;
	const gap = opts.gap ?? 0.35 * rem;
	const rowH = Math.max(20, opts.rowH ?? 1.85 * rem);
	const secHeadH = Math.max(14, opts.secHeadH ?? 1.15 * rem);
	const emptyLineH = Math.max(16, opts.emptyLineH ?? 1.3 * rem);

	// Matrice 12×7 : cases carrées (ratio 12/7), plafonnée à 25 % de la tuile et 7.5 rem.
	const maxMatByTile = Math.max(2.4 * rem, tileH * 0.24);
	const maxMatByRem = 7.5 * rem;
	// Laisse la place au bloc stats à droite si la tuile est assez large.
	const maxMatW = Math.max(5.5 * rem, tileInnerW * 0.62);
	const maxMatByW = maxMatW * (7 / 12);
	const matH = opts.showActivity
		? Math.max(2.4 * rem, Math.floor(Math.min(maxMatByTile, maxMatByRem, maxMatByW)))
		: 0;
	const matW = matH > 0 ? Math.round(matH * (12 / 7)) : 0;

	const avail = Math.max(0, tileH - opts.fixedH - (matH > 0 ? matH + gap : 0));
	// En dessous d'un seuil (~6.5 rem libres), mode compact : dernier commit seul (comme avant à 6 dépôts).
	if (avail < 6.5 * rem) {
		return { rich: false, matH, matW, maxPrs: 0, maxRuns: 0, maxCommits: 1 };
	}

	let remH = avail;
	let maxPrs = 0;
	let maxRuns = 0;
	let maxCommits = 0;

	// 1. PR ouvertes : 1 ligne discrète « Aucune PR ouverte » si vide, sinon en-tête + lignes.
	if (opts.prCount === 0) {
		if (remH >= emptyLineH + gap) {
			remH -= emptyLineH + gap;
		}
	} else if (remH >= secHeadH + rowH) {
		remH -= secHeadH;
		// Réserve une part pour actions et commits s'ils existent.
		const reserve =
			(opts.runCount > 0 ? secHeadH + rowH + gap : 0) +
			(opts.commitCount > 0 ? secHeadH + rowH + gap : 0);
		const prBudget = Math.max(rowH, remH - reserve);
		maxPrs = Math.min(opts.prCount, Math.max(1, Math.floor((prBudget + 2) / (rowH + 2))));
		remH -= maxPrs * (rowH + 2) + gap;
	}

	// 2. Dernières actions (si présentes)
	if (opts.runCount > 0 && remH >= secHeadH + rowH) {
		remH -= secHeadH;
		const reserve = opts.commitCount > 0 ? secHeadH + rowH + gap : 0;
		const runBudget = Math.max(rowH, remH - reserve);
		const cap = opts.commitCount > 0 ? Math.min(opts.runCount, 4) : opts.runCount;
		maxRuns = Math.min(cap, Math.max(1, Math.floor((runBudget + 2) / (rowH + 2))));
		remH -= maxRuns * (rowH + 2) + gap;
	}

	// 3. Derniers commits : remplissent toute la hauteur restante
	if (opts.commitCount > 0 && remH >= secHeadH + rowH) {
		remH -= secHeadH;
		maxCommits = Math.min(opts.commitCount, Math.max(1, Math.floor((remH + 2) / (rowH + 2))));
		remH -= maxCommits * (rowH + 2);
	}

	// Si de la place reste après commits, ajoute d'autres actions ou PR disponibles
	while (remH >= rowH + 2 && (maxRuns < opts.runCount || maxPrs < opts.prCount)) {
		if (maxRuns < opts.runCount) {
			maxRuns += 1;
			remH -= rowH + 2;
		} else if (maxPrs < opts.prCount) {
			maxPrs += 1;
			remH -= rowH + 2;
		}
	}

	return { rich: true, matH, matW, maxPrs, maxRuns, maxCommits };
}

/**
 * Calcule les lignes visibles du tableau (M2) à partir des vraies hauteurs DOM mesurées :
 * - « +N calmes » n'apparaît que s'il ne reste plus la place d'une ligne ;
 * - un dépôt en échec (ou conflit / à relire) n'est jamais caché derrière « calmes » (`+N à voir`) ;
 * - s'il reste du vide une fois tous les dépôts affichés, agrandit les lignes (hauteur et texte)
 *   dans une limite raisonnable (`rowHeight <= 1.48 × base`, `fontScale <= 1.16`).
 * @param {GitRepo[]} rawRepos
 * @param {number} availHeight
 * @param {{
 *   bannerH: number,
 *   theadH: number,
 *   rowH: number,
 *   moreH: number,
 *   gap?: number,
 *   safetyPx?: number
 * }} measured
 * @returns {{
 *   visible: GitRepo[],
 *   overflow: SmallOverflow | null,
 *   rowHeight: number,
 *   fontScale: number
 * }}
 */
export function planTableRowsMeasured(rawRepos, availHeight, measured) {
	const sorted = sortGitRepos(rawRepos);
	const baseRowH = Math.max(28, measured.rowH || 44);
	if (!sorted.length) {
		return { visible: [], overflow: null, rowHeight: baseRowH, fontScale: 1 };
	}
	if (!availHeight || availHeight <= 0) {
		return { visible: sorted, overflow: null, rowHeight: baseRowH, fontScale: 1 };
	}

	const bannerH = Math.max(0, measured.bannerH || 0);
	const theadH = Math.max(0, measured.theadH || 0);
	const moreH = Math.max(32, measured.moreH || 38);
	const gap = Math.max(0, measured.gap || 0);
	const safetyPx = measured.safetyPx ?? 2;

	const bodyH = Math.max(baseRowH, availHeight - bannerH - theadH - safetyPx);
	const allNeed = sorted.length * baseRowH + Math.max(0, sorted.length - 1) * gap;

	if (allNeed <= bodyH) {
		// Tous les dépôts tiennent : les lignes remplissent la hauteur disponible (sans vide en bas)
		// et agrandissent texte et courbe dans une limite lisible.
		const totalGaps = Math.max(0, sorted.length - 1) * gap;
		const perRowAvail = (bodyH - totalGaps) / sorted.length;
		const expandedH = Math.max(baseRowH, Math.floor(perRowAvail));
		const ratio = expandedH / baseRowH;
		const fontScale =
			ratio > 1.06 ? Math.min(1.28, Math.round((1 + (ratio - 1) * 0.28) * 50) / 50) : 1;
		return {
			visible: sorted,
			overflow: null,
			rowHeight: expandedH,
			fontScale
		};
	}

	// Débordement : réserve la place du bouton `+N calmes` / `+N à voir` en bas.
	const availForRows = Math.max(baseRowH, bodyH - moreH - gap);
	const capacity = Math.max(1, Math.floor((availForRows + gap) / (baseRowH + gap)));
	const clamped = Math.min(sorted.length - 1, capacity);
	const visible = sorted.slice(0, clamped);
	const hidden = sorted.slice(clamped);
	return {
		visible,
		overflow: buildSmallOverflow(hidden),
		rowHeight: baseRowH,
		fontScale: 1
	};
}

/**
 * Repli SSR / tests unitaires (proportionné à `rootPx`) pour le tableau M2.
 * @param {GitRepo[]} rawRepos
 * @param {number} availHeight
 * @param {{ hasBanner?: boolean, rootPx?: number, coarse?: boolean }} [opts]
 */
export function planTableRows(rawRepos, availHeight, opts = {}) {
	const rem = opts.rootPx ?? 16;
	const coarse = Boolean(opts.coarse);
	return planTableRowsMeasured(rawRepos, availHeight, {
		bannerH: opts.hasBanner ? 2.8 * rem : 0,
		theadH: 1.9 * rem,
		rowH: coarse ? Math.max(44, 2.85 * rem) : 2.75 * rem,
		moreH: coarse ? Math.max(44, 2.75 * rem) : 2.35 * rem,
		gap: 0,
		safetyPx: 2
	});
}
