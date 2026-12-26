import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { machineTop } from '#lib/providers/index.server.js';

/**
 * Le TOP d'une machine Glances : ses processus qui consomment le plus. Du réseau local seulement : les
 * noms des processus et de leurs utilisateurs disent beaucoup d'une machine.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params, url, locals }) {
	if (locals.zone !== 'lan') error(403, t('Du réseau local seulement'));
	const by = url.searchParams.get('by') === 'mem' ? 'mem' : 'cpu';
	const rows = await machineTop(params.source, by).catch(() => undefined);
	if (rows === undefined) error(502, t('Glances ne répond pas'));
	if (rows === null) error(404, t('Pas une machine Glances'));
	return json({ by, rows });
}
