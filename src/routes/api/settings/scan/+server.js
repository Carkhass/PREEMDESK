import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { readLimitedBody, requireSession } from '#lib/auth/guard.server.js';
import { importContext } from '#lib/config/load.server.js';
import { localSubnets, scanNetwork } from '#lib/network/scan.server.js';

const MAX_BODY_BYTES = 8 * 1024;

/**
 * Sous-réseaux locaux détectés sur l'hôte (lecture passive, aucun paquet émis).
 */
export async function GET({ request, url, cookies }) {
	requireSession(request, url, cookies);
	return json({ ok: true, subnets: localSubnets() });
}

/**
 * Scan réseau léger déclenché explicitement par l'admin sur le LAN.
 */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const bytes = await readLimitedBody(request, MAX_BODY_BYTES);
	if (!bytes) error(413, t('Requête trop grande'));
	/** @type {any} */
	let body;
	try {
		body = JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		error(400, t('Requête invalide'));
	}
	const target = typeof body?.target === 'string' ? body.target.trim() : '';
	const result = await scanNetwork(target, importContext());
	if (result.error) {
		return json({ ok: false, message: result.error, ...result }, { status: 400 });
	}
	return json({ ok: true, ...result });
}
