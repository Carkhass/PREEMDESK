import { t } from '#lib/i18n/t.js';

/**
 * Ce que les lectures de l'assistant ont de pur : les niveaux d'envoi, l'allègement des données des cartes, les
 * notes de version. Le catalogue lui-même est dans `reads.server.js`.
 */

/**
 * Les niveaux d'envoi, du plus prudent au plus large. `facts` : l'état, les mesures, les captures sans leurs
 * journaux (le défaut, pour un modèle en ligne) ; `logs` : les journaux masqués en plus ; `all` : les vrais noms
 * du réseau, pour un modèle chez soi. Les secrets ne partent à aucun niveau.
 */
export const LEVELS = /** @type {const} */ (['facts', 'logs', 'all']);

/** @param {unknown} text @returns {(typeof LEVELS)[number]} */
export const levelOf = (text) =>
	LEVELS.includes(/** @type {any} */ (text)) ? /** @type {any} */ (text) : 'facts';

/** Une lecture se fait à son niveau et au-dessus. @param {{ level: string }} read @param {string} level */
export const allowedAt = (read, level) =>
	LEVELS.indexOf(/** @type {any} */ (level)) >= LEVELS.indexOf(/** @type {any} */ (read.level));

/** Ce que l'affichage d'une carte porte et qui ne dit rien au modèle. */
const DROP = new Set([
	'href',
	'color',
	'mono',
	'poster',
	'thumb',
	'spark',
	'dots',
	'tariffSettings'
]);
/** Les heures, en millisecondes dans les données, écrites en clair. */
const TIMES = new Set([
	't',
	'at',
	'end',
	'seen',
	'startedAt',
	'finishedAt',
	'readAt',
	'from',
	'to',
	'last'
]);
const MAX_ITEMS = 40;
const MAX_POINTS = 12;
const MAX_TEXT = 2000;

/** @param {number} n */
const round = (n) => Math.round(n * 100) / 100;

/**
 * Une donnée de carte, allégée pour un modèle : une courbe devient son résumé, une longue liste ses premiers
 * éléments, un long texte son début ; les heures s'écrivent en clair.
 * @param {unknown} value
 * @param {string} [key]
 * @returns {any}
 */
export function slim(value, key = '') {
	if (Array.isArray(value)) {
		// Une courbe : des nombres, ou des paires [heure, valeur].
		const numbers = value.map((one) => (Array.isArray(one) && one.length === 2 ? one[1] : one));
		if (value.length > MAX_POINTS && numbers.every((n) => n === null || typeof n === 'number')) {
			const known = /** @type {number[]} */ (numbers.filter((n) => Number.isFinite(n)));
			return known.length
				? {
						points: value.length,
						min: round(Math.min(...known)),
						max: round(Math.max(...known)),
						last: round(known[known.length - 1])
					}
				: null;
		}
		const kept = value.slice(0, MAX_ITEMS).map((one) => slim(one));
		return value.length > MAX_ITEMS
			? [...kept, t('… et {length} de plus', { length: value.length - MAX_ITEMS })]
			: kept;
	}
	if (value && typeof value === 'object')
		return Object.fromEntries(
			Object.entries(value)
				.filter(([name, one]) => !DROP.has(name) && one !== undefined)
				.map(([name, one]) => [name, slim(one, name)])
		);
	if (typeof value === 'number' && TIMES.has(key) && value > 1e12 && value < 1e13)
		return new Date(value).toISOString();
	if (typeof value === 'string' && value.length > MAX_TEXT) return `${value.slice(0, MAX_TEXT)}…`;
	return value;
}

/**
 * Le dépôt GitHub d'une image, d'après son étiquette `org.opencontainers.image.source`.
 * @param {unknown} project
 */
export function repoOf(project) {
	const found = /^(?:https?:\/\/|git@)github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(
		String(project ?? '')
	);
	return found ? `${found[1]}/${found[2]}` : null;
}

/** `v1.4.2` et `1.4.2` sont la même version. @param {unknown} tag */
const bare = (tag) =>
	String(tag ?? '')
		.trim()
		.replace(/^v(?=\d)/i, '');

const NOTE_CHARS = 3000;

/**
 * Les notes de version qui comptent : celle de l'image qui tourne, et celles parues depuis (cinq au plus). Une
 * version introuvable (un tag `latest`, une empreinte) donne la dernière parue.
 * @param {any[]} releases Les versions publiées, les plus récentes d'abord (API de GitHub).
 * @param {string} version
 */
export function notesFor(releases, version, max = 5) {
	const list = releases.filter((release) => release && !release.draft);
	const at = list.findIndex((release) => bare(release.tag_name) === bare(version));
	const shown = at < 0 ? list.slice(0, 1) : list.slice(Math.max(0, at - max), at + 1);
	return {
		running: version,
		found: at >= 0,
		newer: at < 0 ? null : at,
		releases: shown.map((release) => ({
			tag: release.tag_name,
			name: release.name || release.tag_name,
			date: release.published_at,
			prerelease: !!release.prerelease,
			text:
				String(release.body ?? '').length > NOTE_CHARS
					? `${String(release.body).slice(0, NOTE_CHARS)}…`
					: String(release.body ?? '')
		}))
	};
}

/** Les cartes qu'on peut lire par leur type (`card`) : ni notes, ni caméras, ni maison, ni qui regarde quoi. */
export const CARD_READS = [
	'ups',
	'energy',
	'network',
	'downloads',
	'speed',
	'router',
	'indexers',
	'certificates',
	'uptime',
	'security',
	'remote',
	'counters',
	'traffic'
];

/** Les cartes dont l'assistant lit les données, par `card` ou par une lecture à elles : ENVOYER À L'IA s'y offre. */
export const TALKABLE_CARDS = [
	...CARD_READS,
	'node',
	'guests',
	'containers',
	'storage',
	'backups',
	'updates',
	'services',
	'alerts'
];
