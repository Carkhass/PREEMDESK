import { WebSocketServer } from 'ws';
import { announce } from '#lib/providers/events.server.js';
import { SOCKET_PATH, parseClientMessage, sizeOf } from './protocol.js';
import { openShell } from './ssh.server.js';
import { UNLOCK_COOKIE, cookieValue, isUnlocked, sshTargets, touch } from './unlock.server.js';
import { PREVIEW_COOKIE, visitZone } from '#lib/zones.server.js';

/**
 * Le shell du terminal, par WebSocket : SvelteKit n'en sert pas, le serveur HTTP (`server.js` en
 * production, un plugin Vite en développement) passe ici les demandes de `SOCKET_PATH`. Une session
 * n'ouvre que si le navigateur a déverrouillé le terminal, depuis cette page, vers une machine connue.
 */

/** Au-delà, la sortie du shell attend que le navigateur ait suivi (un `cat` d'un gros fichier). */
const BUFFER_LIMIT = 1024 * 1024;
const RESUME_CHECK_MS = 50;
/** Le verrou est relu à ce rythme : une session ouverte se ferme quand il retombe. */
const LOCK_CHECK_MS = 15000;

/**
 * @typedef {{ ws: import('ws').WebSocket, token: string, close: (reason: 'locked' | 'closed' | 'error' | 'end' | 'failed') => void }} Session
 * @type {{ __preemdeskShells?: { wss: WebSocketServer, sessions: Set<Session>, timer?: ReturnType<typeof setInterval> } }}
 */
const holder = /** @type {any} */ (globalThis);

function store() {
	holder.__preemdeskShells ??= {
		wss: new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 }),
		sessions: new Set()
	};
	const state = holder.__preemdeskShells;
	if (!state.timer) {
		state.timer = setInterval(() => {
			for (const session of state.sessions) {
				if (!isUnlocked(session.token)) session.close('locked');
			}
		}, LOCK_CHECK_MS);
		state.timer.unref?.();
	}
	return state;
}

/**
 * Ferme les sessions d'un déverrouillage (LOCK), ou toutes.
 * @param {string} [token]
 */
export function closeShells(token) {
	for (const session of store().sessions) {
		if (!token || session.token === token) session.close('locked');
	}
}

/**
 * La requête vient-elle de cette page ? Un autre site pourrait sinon ouvrir un shell depuis le
 * navigateur d'un visiteur déverrouillé.
 * @param {import('node:http').IncomingMessage} request
 */
function sameOrigin(request) {
	const origin = request.headers.origin;
	const forwarded = request.headers['x-forwarded-host'];
	const host = (Array.isArray(forwarded) ? forwarded[0] : forwarded) ?? request.headers.host;
	try {
		return !!origin && !!host && new URL(origin).host === host;
	} catch {
		return false;
	}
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
 * Passe une demande de WebSocket au terminal. Faux si elle ne le concerne pas (le rechargement à chaud
 * de Vite, par exemple) : le serveur la laisse alors à d'autres.
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:stream').Duplex} socket
 * @param {Buffer} head
 */
export function handleUpgrade(request, socket, head) {
	const url = new URL(request.url ?? '/', 'http://local');
	if (url.pathname !== SOCKET_PATH) return false;
	if (!sameOrigin(request)) return refuse(socket, 403, 'Forbidden');
	// Le shell n'existe que sur le réseau local : de l'extérieur, la porte reste fermée.
	const zone = visitZone({
		peer: request.socket?.remoteAddress,
		header: (name) => {
			const value = request.headers[name];
			return Array.isArray(value) ? value.join(', ') : value;
		},
		preview: cookieValue(request.headers.cookie, PREVIEW_COOKIE)
	});
	if (zone === 'outside') return refuse(socket, 403, 'Forbidden');
	const token = cookieValue(request.headers.cookie, UNLOCK_COOKIE);
	if (!token || !isUnlocked(token)) return refuse(socket, 401, 'Unauthorized');
	const target = sshTargets().find((item) => item.name === url.searchParams.get('target'));
	if (!target) return refuse(socket, 404, 'Not Found');

	const { wss } = store();
	wss.handleUpgrade(request, socket, head, (ws) =>
		runSession(ws, token, target, sizeOf(url.searchParams))
	);
	return true;
}

/**
 * @param {import('ws').WebSocket} ws
 * @param {string} token
 * @param {{ name: string, config: import('./ssh.server.js').SshTarget }} target
 * @param {{ cols: number, rows: number }} size
 */
function runSession(ws, token, target, size) {
	const { sessions } = store();
	/** @type {import('ssh2').ClientChannel | null} */
	let stream = null;
	/** @type {import('ssh2').Client | null} */
	let client = null;
	let closed = false;

	/** @type {Session} */
	const session = {
		ws,
		token,
		/** @param {'locked' | 'closed' | 'error' | 'end' | 'failed'} reason Court, en ASCII : la raison d'une fermeture tient en 123 octets. */
		close(reason) {
			if (closed) return;
			closed = true;
			sessions.delete(session);
			if (reason === 'locked' && ws.readyState === ws.OPEN)
				ws.send(JSON.stringify({ t: 'locked' }));
			ws.close(1000, reason);
			client?.end();
			if (stream) announce('muted', `[terminal] session fermée sur ${target.name}`);
		}
	};
	sessions.add(session);
	ws.on('close', () => session.close('closed'));
	ws.on('error', () => session.close('error'));

	openShell(target.config, size).then(
		(opened) => {
			if (closed) {
				opened.client.end();
				return;
			}
			({ stream, client } = opened);
			const shell = opened.stream;
			announce('info', `[terminal] session ouverte sur ${target.name}`);
			ws.send(JSON.stringify({ t: 'ready' }));

			/** @param {Buffer} chunk */
			const forward = (chunk) => {
				if (ws.readyState !== ws.OPEN) return;
				ws.send(chunk);
				if (ws.bufferedAmount <= BUFFER_LIMIT) return;
				shell.pause();
				const resume = setInterval(() => {
					if (ws.bufferedAmount > BUFFER_LIMIT && ws.readyState === ws.OPEN) return;
					clearInterval(resume);
					shell.resume();
				}, RESUME_CHECK_MS);
			};
			shell.on('data', forward);
			shell.stderr.on('data', forward);
			shell.on('close', () => session.close('end'));
			opened.client.on('close', () => session.close('end'));

			ws.on('message', (raw, binary) => {
				const message = parseClientMessage(binary ? null : raw.toString());
				if (!message) return;
				if (message.t === 'd') {
					touch(token);
					shell.write(message.d);
				} else shell.setWindow(message.rows, message.cols, 0, 0);
			});
		},
		(error) => {
			if (closed) return;
			ws.send(JSON.stringify({ t: 'error', message: error.message }));
			announce('alert', `[terminal] ${target.name} : ${error.message}`);
			session.close('failed');
		}
	);
}
