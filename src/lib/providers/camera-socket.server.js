import { WebSocket, WebSocketServer } from 'ws';
import { pageAuth } from '#lib/auth/page-auth.js';
import { sameOrigin } from '#lib/auth/origin.js';
import { PAGE_COOKIE, verifySession } from '#lib/auth/session.server.js';
import { getConfig, readAuthPassword } from '#lib/config/load.server.js';
import { cookieValue } from '#lib/terminal/unlock.server.js';
import { PREVIEW_COOKIE, allowedIn, isTrustedProxy, visitZone } from '#lib/zones.server.js';
import { cameraMseTarget } from './index.server.js';

/**
 * Le vrai direct d'une caméra : le WebSocket MSE de go2rtc, que Frigate sert, relayé tel quel. Le navigateur
 * ne parle jamais à Frigate ; la connexion à Frigate se ferme avec celle du navigateur. Les mêmes gardes que
 * les images des caméras : même origine, la zone (de l'extérieur, seulement si `zones.outside` les nomme),
 * et le mot de passe de la page s'il en faut un. SvelteKit ne sert pas de WebSocket : `server.js` et le
 * plugin de `vite.config.js` passent ici les demandes de `/api/cameras/<id>/mse`.
 */

export const CAMERA_SOCKET = /^\/api\/cameras\/([^/]{1,64})\/mse$/;
/** Assez pour un mur de caméras ; au-delà, un onglet oublié ne charge pas Frigate et le réseau sans fin. */
const MAX_RELAYS = 12;
/** Un navigateur qui ne lit plus (onglet gelé) : au-delà, le relais s'arrête plutôt que d'enfler. */
const MAX_BUFFERED = 8 * 1024 * 1024;
const CONNECT_MS = 8000;

/** @returns {{ wss: WebSocketServer, relays: Set<WebSocket> }} */
function store() {
	const holder = /** @type {any} */ (globalThis);
	holder.__preemdeskCameraSockets ??= {
		wss: new WebSocketServer({ noServer: true, perMessageDeflate: false }),
		relays: new Set()
	};
	return holder.__preemdeskCameraSockets;
}

/**
 * @param {import('node:stream').Duplex} socket
 * @param {number} status
 * @param {string} text
 */
function refuse(socket, status, text) {
	socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
	return true;
}

/**
 * Qui demande, et s'il a le droit de voir les caméras.
 * @param {import('node:http').IncomingMessage} request
 * @returns {number} 0 si oui, sinon le code du refus.
 */
function refusal(request) {
	const origin = request.headers.origin;
	const peer = request.socket?.remoteAddress ?? null;
	const forwarded = isTrustedProxy(peer) ? request.headers['x-forwarded-host'] : undefined;
	const host = (Array.isArray(forwarded) ? forwarded[0] : forwarded) ?? request.headers.host;
	if (!sameOrigin(origin, host)) return 403;
	/** @param {string} name */
	const header = (name) => {
		const value = request.headers[name.toLowerCase()];
		return Array.isArray(value) ? value.join(', ') : value;
	};
	const { zone } = visitZone({
		peer,
		header,
		preview: cookieValue(request.headers.cookie, PREVIEW_COOKIE)
	});
	const password = readAuthPassword();
	const auth = pageAuth(getConfig().config, {
		zone,
		peer,
		header,
		password: !!password,
		session: verifySession(
			cookieValue(request.headers.cookie, PAGE_COOKIE),
			password,
			Date.now(),
			'page'
		)
	});
	if (!auth.ok) return 401;
	return allowedIn('cameras', zone) ? 0 : 403;
}

/**
 * Relie le navigateur au flux de go2rtc, dans les deux sens : ses demandes (le format qu'il sait lire),
 * puis la vidéo.
 * @param {WebSocket} client
 * @param {{ url: string, headers: Record<string, string>, insecure: boolean }} target
 */
function relay(client, target) {
	const { relays } = store();
	relays.add(client);
	const upstream = new WebSocket(target.url, {
		headers: target.headers,
		rejectUnauthorized: !target.insecure,
		perMessageDeflate: false,
		handshakeTimeout: CONNECT_MS
	});
	/** @type {(string | Buffer)[]} */
	const early = [];
	const close = () => {
		relays.delete(client);
		upstream.terminate();
		client.terminate();
	};
	client.on('message', (data, binary) => {
		const message = binary ? /** @type {Buffer} */ (data) : String(data);
		if (upstream.readyState === WebSocket.OPEN) upstream.send(message);
		else early.push(message);
	});
	upstream.on('open', () => {
		for (const message of early.splice(0)) upstream.send(message);
	});
	upstream.on('message', (data, binary) => {
		if (client.bufferedAmount > MAX_BUFFERED) return close();
		client.send(binary ? /** @type {Buffer} */ (data) : String(data));
	});
	upstream.on('unexpected-response', close);
	upstream.on('error', close);
	upstream.on('close', close);
	client.on('close', close);
	client.on('error', close);
}

/**
 * Passe une demande de WebSocket au direct d'une caméra. Faux si elle ne le concerne pas.
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:stream').Duplex} socket
 * @param {Buffer} head
 */
export function handleCameraUpgrade(request, socket, head) {
	const url = new URL(request.url ?? '/', 'http://local');
	const match = CAMERA_SOCKET.exec(url.pathname);
	if (!match) return false;
	const status = refusal(request);
	if (status) return refuse(socket, status, status === 401 ? 'Unauthorized' : 'Forbidden');
	const { wss, relays } = store();
	if (relays.size >= MAX_RELAYS) return refuse(socket, 503, 'Service Unavailable');
	const id = decodeURIComponent(match[1]);
	const quality = url.searchParams.get('q') === 'main' ? 'main' : 'sub';
	cameraMseTarget(id, quality)
		.catch(() => null)
		.then((target) => {
			if (!target) return refuse(socket, 404, 'Not Found');
			wss.handleUpgrade(request, socket, head, (client) => relay(client, target));
		});
	return true;
}
