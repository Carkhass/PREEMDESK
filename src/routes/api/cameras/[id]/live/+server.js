import { t } from '#lib/i18n/t.js';
import http from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';
import { error } from '@sveltejs/kit';
import { cameraHeight } from '#lib/providers/frigate.js';
import { cameraLiveUrl } from '#lib/providers/index.server.js';

/** Sans première image en 8 s, Frigate ne répondra pas : la vignette reste sur sa dernière image. */
const CONNECT_MS = 8000;

/**
 * Le direct d'une caméra (cadence « LIVE » de la carte) : le MJPEG de Frigate, relayé tel quel. Le
 * navigateur ne parle jamais à Frigate ; la connexion à Frigate se ferme dès que la vignette disparaît.
 * De l'extérieur, `/api/cameras/` est fermé en amont (hooks), sauf si `zones.outside` nomme les caméras.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params, url, request }) {
	const target = await cameraLiveUrl(params.id, cameraHeight(url.searchParams.get('h'))).catch(
		() => null
	);
	if (!target) error(404, t('Caméra indisponible'));
	const client = target.url.startsWith('https:') ? https : http;
	/** @type {import('node:http').IncomingMessage} */
	const upstream = await new Promise((resolve, reject) => {
		const outgoing = client.get(
			target.url,
			{ timeout: CONNECT_MS, headers: target.headers, rejectUnauthorized: !target.insecure },
			resolve
		);
		outgoing.on('timeout', () => outgoing.destroy(new Error(t('délai dépassé'))));
		outgoing.on('error', reject);
		request.signal.addEventListener('abort', () => outgoing.destroy(), { once: true });
	}).catch(() => error(502, t('Direct indisponible')));
	const type = String(upstream.headers['content-type'] ?? '');
	if (upstream.statusCode !== 200 || !type.startsWith('multipart/')) {
		upstream.destroy();
		error(502, t('Direct indisponible'));
	}
	// La vignette fermée : la requête du navigateur s'interrompt, le flux de Frigate aussi.
	request.signal.addEventListener('abort', () => upstream.destroy(), { once: true });
	upstream.setTimeout(0);
	return new Response(/** @type {ReadableStream} */ (Readable.toWeb(upstream)), {
		headers: { 'Content-Type': type, 'Cache-Control': 'no-store' }
	});
}
