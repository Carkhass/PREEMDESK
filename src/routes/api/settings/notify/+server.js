import { error, json } from '@sveltejs/kit';
import { requireSession } from '#lib/auth/guard.server.js';
import { getConfig } from '#lib/config/load.server.js';
import { destinationLabel } from '#lib/notify/notify.js';
import { sendTo } from '#lib/notify/notify.server.js';

/** Envoie un message d'essai à une destination de `notify`, désignée par sa place dans la liste. */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const body = await request.json().catch(() => null);
	const index = Number(body?.index);
	const destination = (getConfig().config.notify ?? [])[index];
	if (!Number.isInteger(index) || !destination) error(404, 'Destination inconnue');
	const problem = await sendTo(destination, { opened: [], resolved: [], test: true });
	const label = destinationLabel(destination, index);
	return json(
		problem
			? { ok: false, message: `${label} : ${problem}.` }
			: { ok: true, message: `${label} : essai envoyé.` }
	);
}
