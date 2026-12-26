import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { EVENT_MEDIA } from '#lib/providers/frigate.js';
import { cameraEventMedia } from '#lib/providers/index.server.js';
import { relayVideo } from '#lib/providers/video-relay.server.js';

/**
 * Une détection d'une caméra, pour la lightbox : sa miniature, son instantané ou son clip, relayés depuis
 * Frigate. De l'extérieur, `/api/cameras/` est fermé en amont (hooks), sauf si `zones.outside` nomme les
 * caméras. Le clip suit les demandes de plage (`Range`) : la vidéo se parcourt sans tout télécharger.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params, request }) {
	const kind = /** @type {(typeof EVENT_MEDIA)[number]} */ (params.kind);
	if (!EVENT_MEDIA.includes(kind)) error(404, t('Inconnu'));
	const media = await cameraEventMedia(params.id, params.event, kind).catch(() => null);
	if (!media) error(404, t('Détection indisponible'));
	if (!('url' in media)) {
		return new Response(new Uint8Array(/** @type {Buffer} */ (media)), {
			headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' }
		});
	}
	return relayVideo(media, request);
}
