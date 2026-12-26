import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { cameraTimeline } from '#lib/providers/index.server.js';

/**
 * La chronologie d'une caméra pour la lightbox : ce que Frigate a enregistré sur 24 h, et ses alertes et
 * détections. De l'extérieur, `/api/cameras/` est fermé en amont (hooks).
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params }) {
	const timeline = await cameraTimeline(params.id).catch(() => undefined);
	if (timeline === undefined) error(502, t('Frigate ne répond pas'));
	if (!timeline) error(404, t('Caméra inconnue'));
	return json(timeline, { headers: { 'Cache-Control': 'no-store' } });
}
