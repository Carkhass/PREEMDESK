import { t } from '#lib/i18n/t.js';
import { request } from '#lib/providers/http.server.js';
import { GITHUB_API_ORIGIN, githubFetch } from '#lib/providers/github.server.js';
import { isGitHubRepo } from './github.js';
import { normalizeRepos } from '#lib/providers/git.js';

const PROBE_TIMEOUT_MS = 6000;
const PROBE_MAX_BYTES = 512 * 1024;

/**
 * Teste la connexion à `https://api.github.com` sur le premier dépôt déclaré.
 * Ne suit jamais de redirection et n'inclut jamais le jeton dans un message.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} _readError
 * @param {{ baseUrl?: string, requestFn?: typeof request }} [options]
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, _readError, options = {}) {
	const rawRepos = Array.isArray(values.repos) ? values.repos : [];
	if (!rawRepos.length) {
		return { ok: false, message: t('indique au moins un dépôt au format propriétaire/nom') };
	}
	const bad = rawRepos.find((item) => !isGitHubRepo(String(item ?? '').trim()));
	if (bad !== undefined) {
		return { ok: false, message: t('dépôt invalide : attendu propriétaire/nom') };
	}
	const repos = normalizeRepos(rawRepos);
	const first = repos[0];
	const token = typeof values.key === 'string' && values.key.trim() ? values.key.trim() : '';
	const started = performance.now();
	const res = await githubFetch({
		baseUrl: options.baseUrl ?? GITHUB_API_ORIGIN,
		path: `/repos/${first}`,
		token,
		requestFn: options.requestFn ?? request,
		timeoutMs: PROBE_TIMEOUT_MS,
		maxBytes: PROBE_MAX_BYTES
	});
	const ms = Math.round(performance.now() - started);

	if (res.kind === 'ok') {
		return {
			ok: true,
			message: token
				? t('connecté en {ms} ms ({repo})', { ms, repo: first })
				: t('connecté en {ms} ms ({repo}, sans jeton : 60 req/h)', { ms, repo: first })
		};
	}
	if (res.kind === 'unauthorized') return { ok: false, message: t('jeton GitHub refusé') };
	if (res.kind === 'ratelimit') {
		return { ok: false, message: t('limite de requêtes GitHub atteinte : réessaie plus tard') };
	}
	if (res.kind === 'forbidden') return { ok: false, message: t('accès refusé sur ce dépôt') };
	if (res.kind === 'not_found') {
		return {
			ok: false,
			message: t('dépôt introuvable ou privé sans jeton ({repo})', { repo: first })
		};
	}
	if (res.kind === 'redirect') return { ok: false, message: t('redirection refusée') };
	if (res.kind === 'timeout') return { ok: false, message: t('pas de réponse à temps') };
	if (res.kind === 'toobig') return { ok: false, message: t('réponse trop lourde') };
	if (res.kind === 'malformed') return { ok: false, message: t('réponse JSON invalide') };
	return { ok: false, message: t('connexion impossible') };
}
