import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { parseDataKey } from '#lib/config/instances.js';
import { getConfig } from '#lib/config/load.server.js';
import { dataKeyProblem, fetchWidget } from '#lib/providers/index.server.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
import { isGitHubRepo } from '#lib/sources/github.js';
import { WIDGET_TYPES } from '#lib/widgets/types.js';
import { screenWidget } from '#lib/zones.server.js';

/**
 * Données d'une carte. `id` est son type, suivi de ses sources si elle en choisit : `node@pve-garage`.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params, url, locals }) {
	const { type } = parseDataKey(params.id);
	if (!WIDGET_TYPES.includes(type)) error(404, t('Widget inconnu'));
	if (dataKeyProblem(params.id)) error(404, t('Sources inconnues pour ce widget'));
	const offline = new Set((url.searchParams.get('offline') ?? '').split(',').filter(Boolean));
	const { config, revision } = getConfig();
	const { trafficRange } = parseAppearance(url.searchParams, {
		...DEFAULTS,
		...config.appearance
	});
	const rawRepo = type === 'git' ? url.searchParams.get('repo') : null;
	const repo = rawRepo && isGitHubRepo(rawRepo) ? rawRepo : undefined;
	const widget = screenWidget(
		type,
		await fetchWidget(params.id, offline, type === 'git' ? repo : trafficRange),
		locals.zone
	);
	return json({ ...widget, revision });
}
