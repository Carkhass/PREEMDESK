import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { parseDataKey } from '#lib/config/instances.js';
import { getConfig } from '#lib/config/load.server.js';
import { dataKeyProblem, fetchGitWidget, fetchWidget } from '#lib/providers/index.server.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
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
	const wantActivity = url.searchParams.get('activity') === '1';
	const raw =
		type === 'git'
			? await fetchGitWidget(params.id, offline, url.searchParams.get('repo'), locals.zone, {
					overviewActivity: wantActivity
				})
			: await fetchWidget(params.id, offline, trafficRange, locals.zone);
	const widget = screenWidget(type, raw, locals.zone);
	return json({ ...widget, revision });
}
