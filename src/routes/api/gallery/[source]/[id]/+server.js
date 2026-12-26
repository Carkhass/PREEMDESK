import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { galleryImage } from '#lib/providers/index.server.js';

/** Une image de la carte Galerie, par l'identifiant que la carte a reçu : il ne change jamais d'image. */
export async function GET({ params, locals }) {
	const image = await galleryImage(params.source, params.id, locals.zone).catch(() => null);
	if (!image) error(404, t('Image indisponible'));
	return new Response(new Uint8Array(image.bytes), {
		headers: {
			'Content-Type': image.type,
			'Cache-Control': 'private, max-age=86400',
			'X-Content-Type-Options': 'nosniff',
			'Content-Security-Policy': "default-src 'none'"
		}
	});
}
