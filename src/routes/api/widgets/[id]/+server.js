import { error, json } from '@sveltejs/kit';
import { getConfig } from '#lib/config/load.server.js';
import { fetchWidget } from '#lib/providers/index.server.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
import { WIDGET_TYPES } from '#lib/widgets/types.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url }) {
	if (!WIDGET_TYPES.includes(params.id)) error(404, 'Widget inconnu');
	const offline = new Set((url.searchParams.get('offline') ?? '').split(',').filter(Boolean));
	const { config, revision } = getConfig();
	const { trafficRange } = parseAppearance(url.searchParams, {
		...DEFAULTS,
		...config.appearance
	});
	const widget = await fetchWidget(params.id, offline, trafficRange);
	return json({ ...widget, revision });
}
