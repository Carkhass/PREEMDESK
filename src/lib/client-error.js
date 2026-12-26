import { t } from '#lib/i18n/t.js';

/**
 * Les erreurs du navigateur, relayées au journal du conteneur : celles qui font « 500 Internal Error »
 * pendant un changement de desk, et les autres, qui ne laissaient de trace que dans la console de
 * l'onglet. Un bêta-testeur colle son `docker logs`, et la cause y est.
 *
 * Seulement le message, le haut de la pile, le chemin, le desk et la version de la page : ni l'adresse
 * complète, ni les données des cartes.
 */

export const CLIENT_ERROR_PATH = '/api/client-error';
export const MAX_REPORT_BYTES = 4096;
/** Par chargement de page : un onglet en boucle ne noie pas le journal. */
export const MAX_REPORTS_PER_PAGE = 5;
const STACK_LINES = 6;

/**
 * Ce qui ne dit rien d'utile : l'avertissement bénin de ResizeObserver, une requête coupée par une
 * navigation ou par la perte du réseau (le pouls de la page le signale déjà).
 * @param {unknown} error
 */
export function isNoise(error) {
	const err = /** @type {any} */ (error);
	const message = String(err?.message ?? err ?? '');
	return /^ResizeObserver loop|^AbortError|aborted|^Failed to fetch$|^NetworkError|^Load failed$/.test(
		err?.name === 'AbortError' ? 'AbortError' : message
	);
}

/**
 * Le rapport qu'envoie le navigateur.
 * @param {unknown} error
 * @param {string} build La version du build de la page (`version` de `$app/env`).
 * @param {{ pathname: string, search: string }} where
 */
export function clientReport(error, build, where) {
	const err = /** @type {any} */ (error);
	const message =
		typeof err === 'string' ? err : String(err?.message ?? err ?? t('erreur inconnue'));
	const stack =
		typeof err?.stack === 'string' ? err.stack.split('\n').slice(0, STACK_LINES + 1) : [];
	return {
		message,
		stack: stack.join('\n'),
		path: where.pathname,
		desk: new URLSearchParams(where.search).get('desk') ?? '',
		build
	};
}

/** @param {unknown} value @param {number} max */
const clean = (value, max) =>
	(typeof value === 'string' ? value : '')
		// eslint-disable-next-line no-control-regex
		.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
		.slice(0, max);

/**
 * Les lignes du journal pour un rapport reçu, nettoyé : aucune ligne injectée, tout tronqué.
 * @param {any} report
 * @param {string} build La version du build du serveur.
 * @returns {string | null} `null` si le rapport n'a pas de message.
 */
export function clientErrorLine(report, build) {
	/** @param {unknown} value @param {number} max */
	const oneLine = (value, max) => clean(value, max).replace(/\n/g, ' ');
	const message = oneLine(report?.message, 300);
	if (!message) return null;
	const where = [oneLine(report.path, 80), report.desk ? `desk ${oneLine(report.desk, 40)}` : '']
		.filter(Boolean)
		.join(' · ');
	// Une page restée ouverte sur la version d'avant un redéploiement : Ctrl+Maj+R la répare.
	const stale = report.build && report.build !== build ? t(' · page d’une version antérieure') : '';
	const stack = clean(report.stack, 1500)
		.split('\n')
		.slice(1, STACK_LINES + 1)
		.map((line) => `    ${line.trim().slice(0, 200)}`)
		.filter((line) => line.trim());
	return [`[navigateur] ${message} (${where || '?'}${stale})`, ...stack].join('\n');
}
