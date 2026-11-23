import { error, json } from '@sveltejs/kit';
import { machineTop } from '#lib/providers/index.server.js';

/**
 * Le TOP d'une machine Glances : ses processus qui consomment le plus. Du réseau local seulement : les
 * noms des processus et de leurs utilisateurs disent beaucoup d'une machine.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params, url, locals }) {
	if (locals.zone !== 'lan') error(403, 'Du réseau local seulement');
	const by = url.searchParams.get('by') === 'mem' ? 'mem' : 'cpu';
	const rows = await machineTop(params.source, by).catch(() => undefined);
	if (rows === undefined) error(502, 'Glances ne répond pas');
	if (rows === null) error(404, 'Pas une machine Glances');
	return json({ by, rows });
}
