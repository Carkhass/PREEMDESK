import { t } from '#lib/i18n/t.js';

/**
 * Vues disponibles pour la carte Git (option YAML `options.view`, choisie dans la roue crantée) :
 * - `auto` : tuiles de 2 à 6 dépôts visibles, tableau à partir de 7, détail pour 1 seul dépôt ;
 * - `tiles` : grille de tuiles (M1) ;
 * - `table` : tableau dense + bandeau « À traiter » (M2) ;
 * - `detail` : vue détaillée à onglets (ancienne vue par défaut).
 */
export const GIT_VIEWS = /** @type {const} */ (['auto', 'tiles', 'table', 'detail']);

/** @typedef {(typeof GIT_VIEWS)[number]} GitViewPref */
/** @typedef {'small' | 'tiles' | 'table' | 'detail'} ResolvedGitView */

const VIEW_SET = new Set(/** @type {readonly string[]} */ (GIT_VIEWS));

/**
 * Lit et normalise `options.view` d'une carte Git (`auto` par défaut).
 * @param {{ view?: unknown } | undefined} options
 * @returns {GitViewPref}
 */
export function gitViewOf(options) {
	const raw = options?.view;
	return typeof raw === 'string' && VIEW_SET.has(raw) ? /** @type {GitViewPref} */ (raw) : 'auto';
}

/**
 * Détermine la vue effectivement affichée selon la préférence, le nombre de dépôts **réellement
 * affichés** (hors LAN : uniquement les dépôts publics) et le format de la carte.
 * @param {GitViewPref} pref
 * @param {number} visibleRepoCount
 * @param {'small' | 'narrow' | 'wide'} cardMode
 * @returns {ResolvedGitView}
 */
export function resolveGitView(pref, visibleRepoCount, cardMode) {
	if (cardMode === 'small') return 'small';
	if (visibleRepoCount <= 1) return 'detail';
	if (pref === 'detail') return 'detail';
	if (pref === 'tiles') return 'tiles';
	if (pref === 'table') return 'table';
	return visibleRepoCount <= 6 ? 'tiles' : 'table';
}

/**
 * Blocs masquables dans la roue crantée selon la vue affichée (clé YAML + libellé localisé).
 * @param {'tiles' | 'table' | 'detail'} view
 * @returns {[string, string][]}
 */
export function fieldsForGitView(view) {
	if (view === 'tiles') {
		return [
			['version', t('Version et âge')],
			['activity', t('Activité 12 semaines')],
			['commit', t('Dernier commit')],
			['prs', t('PR / conflits / à relire')]
		];
	}
	if (view === 'table') {
		return [
			['banner', t('Bandeau d’actions en haut')],
			['version', t('Colonne Version')],
			['activity', t('Colonne Activité (12 sem.)')],
			['commit', t('Colonne Dernier commit')],
			['prs', t('Colonne PR')],
			['issues', t('Colonne Issues')]
		];
	}
	return [
		['activity', t('Activité commits')],
		['traffic', t('Trafic (14 jours)')]
	];
}
