import { t } from '#lib/i18n/t.js';
import { WebSocket } from 'ws';

/** Un ordre qui n'est pas parti dans ce délai est abandonné : la caméra reste où elle est. */
const SEND_MS = 4000;

/**
 * Envoie un ordre de PTZ par le WebSocket de Frigate (`/ws`) : `{ topic: '<caméra>/ptz', payload }`, comme son
 * interface. La connexion se ferme une fois l'ordre parti.
 * @param {{ url: string, headers: Record<string, string>, insecure: boolean }} target
 * @param {string} camera
 * @param {string} payload
 * @returns {Promise<void>}
 */
export function sendPtz(target, camera, payload) {
	return new Promise((resolve, reject) => {
		const socket = new WebSocket(target.url, {
			headers: target.headers,
			rejectUnauthorized: !target.insecure,
			handshakeTimeout: SEND_MS
		});
		const timer = setTimeout(() => {
			socket.terminate();
			reject(new Error(t('Frigate ne répond pas')));
		}, SEND_MS);
		socket.on('open', () => {
			socket.send(JSON.stringify({ topic: `${camera}/ptz`, payload }), () => {
				clearTimeout(timer);
				socket.close();
				resolve();
			});
		});
		socket.on('error', (problem) => {
			clearTimeout(timer);
			reject(problem);
		});
	});
}
