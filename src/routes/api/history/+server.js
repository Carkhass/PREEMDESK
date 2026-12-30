import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { readUptime } from '#lib/history/uptime.server.js';
import { UPTIME_RANGES } from '#lib/history/uptime.js';

/**
 * La disponibilité de chaque tuile et invité, et le journal des alertes, sur une durée : `24h`, `7d`,
 * `30d` ou `1y`. Rien que la carte Alertes ne montre déjà : ouvert de l'extérieur aussi.
 */
export async function GET({ url, locals }) {
	const range = url.searchParams.get('range') ?? '24h';
	const hours = UPTIME_RANGES[/** @type {keyof typeof UPTIME_RANGES} */ (range)];
	if (!hours) error(400, t('Durée attendue : 24h, 7d, 30d ou 1y'));
	return json({ range, ...(await readUptime(hours, locals.zone !== 'outside', locals.zone)) });
}
