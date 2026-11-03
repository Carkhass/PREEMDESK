import { error, json } from '@sveltejs/kit';
import { getConfig } from '#lib/config/load.server.js';
import { fetchWidget } from '#lib/providers/index.server.js';
import { WIDGET_TYPES } from '#lib/widgets/types.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url }) {
	if (!WIDGET_TYPES.includes(params.id)) error(404, 'Widget inconnu');
	const offline = new Set((url.searchParams.get('offline') ?? '').split(',').filter(Boolean));
	const widget = await fetchWidget(params.id, offline);
	return json({ ...widget, revision: getConfig().revision });
}
