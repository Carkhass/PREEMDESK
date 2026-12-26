import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { isIP } from 'node:net';
import { flowZoom } from '#lib/providers/index.server.js';

/**
 * Ce qui tourne sur une machine de la carte Flux, et ses débits : redemandé au rythme de la carte tant
 * qu'elle reste ouverte. Une adresse IP seulement : rien d'autre ne sert à la retrouver.
 */
export async function GET({ url }) {
	const ip = url.searchParams.get('ip') ?? '';
	if (!isIP(ip)) error(400, t('Adresse IP attendue'));
	return json(await flowZoom(ip));
}
