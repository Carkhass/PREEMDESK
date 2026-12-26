import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { plexPoster } from '#lib/providers/index.server.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params }) {
	const poster = await plexPoster(params.id).catch(() => null);
	// Seulement une image : le type vient du serveur relayé, qui pourrait renvoyer du HTML.
	if (!poster || !String(poster.type).startsWith('image/')) error(404, t('Affiche indisponible'));
	return new Response(new Uint8Array(poster.buffer), {
		headers: { 'Content-Type': poster.type, 'Cache-Control': 'private, max-age=300' }
	});
}
