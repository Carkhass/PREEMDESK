import http from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';
import { error } from '@sveltejs/kit';
import { EVENT_MEDIA } from '#lib/providers/frigate.js';
import { cameraEventMedia } from '#lib/providers/index.server.js';

const CONNECT_MS = 8000;

/**
 * Une détection d'une caméra, pour la lightbox : sa miniature, son instantané ou son clip, relayés depuis
 * Frigate. De l'extérieur, `/api/cameras/` est fermé en amont (hooks), sauf si `zones.outside` nomme les
 * caméras. Le clip suit les demandes de plage (`Range`) : la vidéo se parcourt sans tout télécharger.
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ params, request }) {
	const kind = /** @type {(typeof EVENT_MEDIA)[number]} */ (params.kind);
	if (!EVENT_MEDIA.includes(kind)) error(404, 'Inconnu');
	const media = await cameraEventMedia(params.id, params.event, kind).catch(() => null);
	if (!media) error(404, 'Détection indisponible');
	if (!('url' in media)) {
		return new Response(new Uint8Array(/** @type {Buffer} */ (media)), {
			headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' }
		});
	}
	const client = media.url.startsWith('https:') ? https : http;
	const range = request.headers.get('range');
	/** @type {import('node:http').IncomingMessage} */
	const upstream = await new Promise((resolve, reject) => {
		const outgoing = client.get(
			media.url,
			{
				timeout: CONNECT_MS,
				headers: { ...media.headers, ...(range ? { Range: range } : {}) },
				rejectUnauthorized: !media.insecure
			},
			resolve
		);
		outgoing.on('timeout', () => outgoing.destroy(new Error('délai dépassé')));
		outgoing.on('error', reject);
		request.signal.addEventListener('abort', () => outgoing.destroy(), { once: true });
	}).catch(() => error(502, 'Clip indisponible'));
	const status = upstream.statusCode ?? 502;
	if (status !== 200 && status !== 206) {
		upstream.destroy();
		error(502, 'Clip indisponible');
	}
	request.signal.addEventListener('abort', () => upstream.destroy(), { once: true });
	upstream.setTimeout(0);
	/** @type {Record<string, string>} */
	const headers = { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' };
	for (const name of ['content-length', 'content-range', 'accept-ranges']) {
		const value = upstream.headers[name];
		if (typeof value === 'string') headers[name] = value;
	}
	return new Response(/** @type {ReadableStream} */ (Readable.toWeb(upstream)), {
		status,
		headers
	});
}
