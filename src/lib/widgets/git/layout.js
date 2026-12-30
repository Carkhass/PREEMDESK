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
		return narrow ? 38 : 36;
	}
	const hasPrRow = repo.conflictCount > 0 || repo.reviewCount > 0;
	const hasCommit = Boolean(repo.commits?.length) && !repo.error;
	const topH = narrow ? 24 : 22;
	const prH = hasPrRow ? 22 : 0;
	const commitH = hasCommit ? 19 : 0;
	const padAndGaps = 14 + (prH ? 3 : 0) + (commitH ? 3 : 0);
	return Math.max(coarse ? 44 : 42, topH + prH + commitH + padAndGaps);
}

const SMALL_GAP = 5;
const MORE_BTN_H = 38;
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

/**
 * Nombre maximal de lignes dans la grande carte selon sa largeur et sa hauteur réelle,
 * pour tenir dans le cadre sans défilement ni chevauchement (y compris étroite 560–999 px en 1080p).
 * @param {'narrow' | 'wide'} mode
 * @param {number} availHeight
 * @param {{ bothHidden?: boolean }} [opts]
 */
export function planLargeCounts(mode, availHeight, opts = {}) {
	if (mode === 'narrow') {
		if (availHeight > 0 && availHeight < 560) {
			return { maxRuns: 2, maxPrs: 2, maxCommits: 2, maxTrafficItems: 3 };
		}
		if (availHeight >= 760) {
			return { maxRuns: 4, maxPrs: 3, maxCommits: 4, maxTrafficItems: 4 };
		}
		return { maxRuns: 3, maxPrs: 2, maxCommits: 3, maxTrafficItems: 4 };
	}
	if (opts.bothHidden) {
		return {
			maxRuns: availHeight > 0 && availHeight < 540 ? 3 : 4,
			maxPrs: availHeight > 0 && availHeight < 540 ? 2 : 3,
			maxCommits: availHeight > 0 && availHeight < 540 ? 3 : 4,
			maxTrafficItems: 4
		};
	}
	if (availHeight > 0 && availHeight < 560) {
		return { maxRuns: 2, maxPrs: 2, maxCommits: 2, maxTrafficItems: 3 };
	}
	if (availHeight > 0 && availHeight < 700) {
		return { maxRuns: 3, maxPrs: 2, maxCommits: 3, maxTrafficItems: 3 };
	}
	return { maxRuns: 4, maxPrs: 3, maxCommits: 4, maxTrafficItems: 4 };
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
