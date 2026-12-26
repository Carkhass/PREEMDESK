import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { hasSession } from '#lib/auth/guard.server.js';
import { readPassword } from '#lib/config/load.server.js';
import { containerLogs } from '#lib/providers/index.server.js';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * Journal en direct d'un conteneur Docker ou Portainer. Réseau local et session admin uniquement ;
 * les secrets connus et motifs usuels sont masqués avant l'envoi.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params, url, locals, cookies }) {
	if (locals.zone !== 'lan') error(403, t('Du réseau local seulement'));
	if (!hasSession(cookies)) {
		return json(
			{ ok: false, locked: true, unlockable: !!readPassword() },
			{ status: 401, headers: NO_STORE }
		);
	}
	const rawTail = Number(url.searchParams.get('tail') ?? 200);
	const tail = Number.isFinite(rawTail) ? Math.max(10, Math.min(1000, Math.round(rawTail))) : 200;
	const rawSince = Number(url.searchParams.get('since') ?? 0);
	const since = Number.isFinite(rawSince) && rawSince > 0 ? Math.floor(rawSince) : 0;

	const result = await containerLogs(params.source, params.name, { since, tail }).catch(
		() => undefined
	);
	if (result === undefined) {
		return json(
			{ ok: false, message: t('Source Docker ou Portainer injoignable.') },
			{ status: 502, headers: NO_STORE }
		);
	}
	if (result === null) {
		return json(
			{ ok: false, message: t('Conteneur introuvable.') },
			{ status: 404, headers: NO_STORE }
		);
	}
	return json(result, { headers: NO_STORE });
}
