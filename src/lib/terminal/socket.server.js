import { t } from '#lib/i18n/t.js';
import { WebSocketServer } from 'ws';
import { announce } from '#lib/providers/events.server.js';
import { SOCKET_PATH, parseClientMessage, sizeOf } from './protocol.js';
import { openLocalShell } from './shell.server.js';
import { ADMIN_COOKIE, cookieValue, isUnlocked, touch } from '#lib/auth/admin-mode.server.js';
import { isTerminalOff } from '#lib/config/load.server.js';
import { PREVIEW_COOKIE, isTrustedProxy, visitZone } from '#lib/zones.server.js';
import { sameOrigin } from '#lib/auth/origin.js';

/**
 * Le shell du terminal, par WebSocket : SvelteKit n'en sert pas, le serveur HTTP (`server.js` en
 * production, un plugin Vite en développement) passe ici les demandes de `SOCKET_PATH`. Une session
 * n'ouvre que si le navigateur est en mode admin, depuis cette page et le réseau local.
 */

/**
 * La première ligne d'une session, en gris : comment joindre une machine, et comment rendre la main.
 * Envoyée avant tout ce que dit le shell, elle ne se mêle jamais à son invite.
 */
export const shellHint = () =>
	`\x1b[90m${t('Astuce : ssh root@ip pour joindre une machine ; les boutons sous le shell collent celles que Preemdesk connaît, sans rien lancer. Maj+Échap rend la main à la page.')}\x1b[0m\r\n`;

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
				if (isTerminalOff() || !isUnlocked(session.token)) session.close('locked');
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
function fromThisPage(request) {
	const origin = request.headers.origin;
	const forwarded = isTrustedProxy(request.socket?.remoteAddress)
		? request.headers['x-forwarded-host']
		: undefined;
	const host = (Array.isArray(forwarded) ? forwarded[0] : forwarded) ?? request.headers.host;
	return sameOrigin(origin, host);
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
	if (!fromThisPage(request)) return refuse(socket, 403, 'Forbidden');
	// Le shell n'existe que sur le réseau local : de l'extérieur, la porte reste fermée.
	const { zone } = visitZone({
		peer: request.socket?.remoteAddress,
		header: (name) => {
			const value = request.headers[name];
			return Array.isArray(value) ? value.join(', ') : value;
		},
		preview: cookieValue(request.headers.cookie, PREVIEW_COOKIE)
	});
	if (zone === 'outside') return refuse(socket, 403, 'Forbidden');
	if (isTerminalOff()) return refuse(socket, 403, 'Forbidden');
	const token = cookieValue(request.headers.cookie, ADMIN_COOKIE);
	if (!token || !isUnlocked(token)) return refuse(socket, 401, 'Unauthorized');

	const { wss } = store();
	wss.handleUpgrade(request, socket, head, (ws) => runSession(ws, token, sizeOf(url.searchParams)));
	return true;
}

/**
 * @param {import('ws').WebSocket} ws
 * @param {string} token
 * @param {{ cols: number, rows: number }} size
 */
function runSession(ws, token, size) {
	const { sessions } = store();
	/** @type {import('@homebridge/node-pty-prebuilt-multiarch').IPty | null} */
	let shell = null;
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
			if (shell) {
				try {
					shell.kill();
				} catch {
					// Déjà terminé.
				}
				announce('muted', t('log.terminal.closed'));
			}
		}
	};
	sessions.add(session);
	ws.on('close', () => session.close('closed'));
	ws.on('error', () => session.close('error'));

	openLocalShell(size).then(
		(opened) => {
			if (closed) {
				opened.kill();
				return;
			}
			shell = opened;
			announce('info', t('log.terminal.opened'));
			ws.send(JSON.stringify({ t: 'ready' }));
			// La sortie du shell part en binaire : un message texte, pour la page, est un avis en JSON.
			ws.send(Buffer.from(shellHint()));

			opened.onData((chunk) => {
				if (ws.readyState !== ws.OPEN) return;
				ws.send(Buffer.from(chunk));
				if (ws.bufferedAmount <= BUFFER_LIMIT) return;
				opened.pause();
				const resume = setInterval(() => {
					if (ws.bufferedAmount > BUFFER_LIMIT && ws.readyState === ws.OPEN) return;
					clearInterval(resume);
					opened.resume();
				}, RESUME_CHECK_MS);
			});
			opened.onExit(() => session.close('end'));

			ws.on('message', (raw, binary) => {
				const message = parseClientMessage(binary ? null : raw.toString());
				if (!message) return;
				if (isTerminalOff() || !touch(token)) {
					session.close('locked');
					return;
				}
				if (message.t === 'd') opened.write(message.d);
				else opened.resize(message.cols, message.rows);
			});
		},
		(error) => {
			if (closed) return;
			ws.send(JSON.stringify({ t: 'error', message: error.message }));
			announce('alert', `[terminal] ${error.message}`);
			session.close('failed');
		}
	);
}
