import { t } from '#lib/i18n/t.js';
import http from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';
import { error } from '@sveltejs/kit';

const CONNECT_MS = 8000;

/**
 * Relaie une vidéo MP4 de Frigate (clip d'une détection, passage de l'enregistrement) : le navigateur ne
 * parle jamais à Frigate. Les demandes de plage (`Range`) suivent, pour parcourir la vidéo sans tout
 * télécharger ; la connexion à Frigate se ferme quand le navigateur abandonne.
 * @param {{ url: string, headers: Record<string, string>, insecure?: boolean }} media
 * @param {Request} request
 */
export async function relayVideo(media, request) {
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
		outgoing.on('timeout', () => outgoing.destroy(new Error(t('délai dépassé'))));
		outgoing.on('error', reject);
		request.signal.addEventListener('abort', () => outgoing.destroy(), { once: true });
	}).catch(() => error(502, t('Clip indisponible')));
	const status = upstream.statusCode ?? 502;
	if (status !== 200 && status !== 206) {
		upstream.destroy();
		// Frigate répond 400 quand rien n'est enregistré sur la plage demandée.
		error(status === 400 || status === 404 ? 404 : 502, t('Clip indisponible'));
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
