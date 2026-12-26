import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { clipRange } from '#lib/providers/frigate.js';
import { cameraRecordingClip } from '#lib/providers/index.server.js';
import { relayVideo } from '#lib/providers/video-relay.server.js';

/**
 * Un passage de l'enregistrement d'une caméra (`?start=&end=`, en secondes), assemblé par Frigate et
 * relayé : dix minutes au plus, dans les dernières 24 h. De l'extérieur, `/api/cameras/` est fermé en
 * amont (hooks).
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params, url, request }) {
	const range = clipRange(url.searchParams.get('start'), url.searchParams.get('end'));
	if (!range) error(400, t('Plage invalide'));
	const media = await cameraRecordingClip(params.id, range).catch(() => null);
	if (!media) error(404, t('Caméra inconnue'));
	return relayVideo(media, request);
}
