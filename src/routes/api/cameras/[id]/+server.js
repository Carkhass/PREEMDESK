import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { cameraHeight } from '#lib/providers/frigate.js';
import { cameraImage } from '#lib/providers/index.server.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, url }) {
	// La hauteur de la vignette, ramenée à un palier : le navigateur ne choisit pas n'importe quelle taille.
	const height = cameraHeight(url.searchParams.get('h'));
	const image = await cameraImage(params.id, height).catch(() => null);
	if (!image) error(404, t('Caméra indisponible'));
	return new Response(new Uint8Array(image), {
		headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' }
	});
}
