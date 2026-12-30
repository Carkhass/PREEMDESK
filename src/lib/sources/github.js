import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Secret, Severity } from './common.js';

/**
 * Format strict d'un dépôt GitHub : `propriétaire/nom`.
 * Le propriétaire n'accepte que lettres, chiffres et tirets internes (39 car. max) ;
 * le nom du dépôt n'accepte que lettres, chiffres, points, tirets et tirets bas (100 car. max),
 * sans segment `.` ou `..`.
 */
export const GITHUB_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
export const GITHUB_NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;
export const MAX_GITHUB_REPOS = 20;

/**
 * Vérifie strictement une entrée `propriétaire/nom`.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isGitHubRepo(value) {
	if (typeof value !== 'string') return false;
	const parts = value.split('/');
	if (parts.length !== 2) return false;
	const [owner, name] = parts;
	if (!GITHUB_OWNER_RE.test(owner) || !GITHUB_NAME_RE.test(name)) return false;
	if (name === '.' || name === '..' || name.includes('..')) return false;
	return true;
}

const GitHubRepo = v.pipe(
	v.string(),
	v.trim(),
	v.check(
		(/** @type {string} */ value) => isGitHubRepo(value),
		() => t('attendu un dépôt au format propriétaire/nom')
	)
);

/** @type {import('./common.js').Source} */
export default {
	id: 'github',
	name: 'GitHub',
	group: 'Outils',
	help: 'Actions, Pull Requests, derniers commits, activité et trafic 14 jours de tes dépôts GitHub dans la carte Git.',
	fields: [
		{
			key: 'repos',
			label: 'Dépôts',
			kind: 'list',
			required: true,
			placeholder: 'owner/repo, org/other',
			help: 'Dépôts au format propriétaire/nom, séparés par des virgules (20 au plus).'
		},
		{
			key: 'key',
			label: 'Jeton d’API',
			kind: 'secret',
			required: false,
			env: 'GITHUB_TOKEN',
			help: 'Facultatif (60 req/h sans jeton, 5 000 req/h avec). Jeton fin en lecture seule : Metadata, Contents, Actions, Pull requests, Checks. Droit « Administration : read » facultatif pour le trafic 14 jours.'
		}
	],
	schema: v.object({
		repos: v.pipe(v.array(GitHubRepo), v.minLength(1), v.maxLength(MAX_GITHUB_REPOS)),
		key: v.optional(Secret),
		severity: Severity
	}),
	docs: {
		'': 'GitHub (api.github.com) : Actions, Pull Requests, commits, activité et trafic 14 jours dans la carte Git.',
		repos: 'Liste de dépôts au format propriétaire/nom (1 à 20 dépôts).',
		key: 'Jeton fin (Fine-grained PAT) facultatif en lecture seule, rangé dans .env (${GITHUB_TOKEN}). Sans jeton : 60 req/h ; droit « Administration : read » facultatif pour le trafic 14 jours.'
	},
	severity: 'warning',
	page: false,
	site: () => 'https://github.com',
	cards: ['git']
};
