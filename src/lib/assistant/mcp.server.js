import { t } from '#lib/i18n/t.js';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { json } from '@sveltejs/kit';
import { readLimitedBody } from '#lib/auth/guard.server.js';
import { getConfig, isReadOnly, readMcpHash } from '#lib/config/load.server.js';
import { announce } from '#lib/providers/events.server.js';
import { version } from '#lib/version.server.js';
import { answer, toolOf } from './mcp.js';
import { levelOf } from './reads.js';
import { ReadError, catalog, maskFor, runRead } from './reads.server.js';

/**
 * Le serveur MCP de Preemdesk, en HTTP (« Streamable HTTP », réponses en JSON, sans flux) : un jeton dédié,
 * le réseau local (hooks.server.js), le niveau de `assistant.mcp.level`. Chaque client ouvre une session à
 * `initialize` : son masque y garde les mêmes pseudonymes d'un appel à l'autre. Une session meurt si le jeton
 * ou le niveau change ; le client se reconnecte de lui-même (404).
 */

const SESSION_MS = 12 * 3_600_000;
const MAX_SESSIONS = 20;
const MAX_BODY = 1_000_000;
const LEVEL_WORDS = { facts: 'FAITS', logs: 'JOURNAUX', all: 'TOUT' };

/**
 * @typedef {{ hash: string, level: (typeof import('./reads.js').LEVELS)[number], mask: ReturnType<typeof maskFor>, last: number }} Session
 */
const holder = /** @type {any} */ (globalThis);
/** @returns {Map<string, Session>} */
const sessions = () => (holder.__preemdeskMcpSessions ??= new Map());

/** Un nouveau jeton : 256 bits, montré une seule fois. */
export const newToken = () => randomBytes(32).toString('base64url');
/** @param {string} token */
export const tokenHash = (token) => createHash('sha256').update(token).digest('hex');
/** Ferme toutes les sessions : jeton changé ou retiré. */
export const endSessions = () => sessions().clear();
/** Le niveau d'envoi du MCP, dans le YAML. */
export const mcpLevel = () => levelOf(getConfig().config.assistant?.mcp?.level);

/** @param {number} status @param {string} message @param {Record<string, string>} [headers] */
const refuse = (status, message, headers) =>
	json({ jsonrpc: '2.0', id: null, error: { code: -32000, message } }, { status, headers });

/**
 * Ce qui empêche une requête d'entrer, ou `null`.
 * @param {Request} request
 * @param {URL} url
 */
function barrier(request, url) {
	if (isReadOnly())
		return refuse(403, t('Lecture seule (PREEMDESK_READONLY) : l’assistant est coupé.'));
	const hash = readMcpHash();
	if (!hash) return refuse(403, t('MCP fermé : crée un jeton dans Réglages › ADMIN.'));
	// Une page web d'un autre site ne parle pas au MCP par le navigateur de l'utilisateur.
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) return refuse(403, t('Origine refusée.'));
	const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
	const given = Buffer.from(tokenHash(token ?? ''), 'hex');
	if (!token || !timingSafeEqual(given, Buffer.from(hash, 'hex')))
		return refuse(401, t('Jeton manquant ou refusé.'), {
			'WWW-Authenticate': 'Bearer realm="preemdesk"'
		});
	return null;
}

/** @param {Request} request @param {number} now */
function sessionOf(request, now) {
	const id = request.headers.get('mcp-session-id') ?? '';
	const session = sessions().get(id);
	const alive =
		session &&
		session.hash === readMcpHash() &&
		session.level === mcpLevel() &&
		session.last > now - SESSION_MS;
	if (!alive) {
		sessions().delete(id);
		return null;
	}
	session.last = now;
	return session;
}

/** @param {any} params `initialize`. @param {number} now */
function openSession(params, now) {
	const level = mcpLevel();
	/** @type {Session} */
	const session = {
		hash: /** @type {string} */ (readMcpHash()),
		level,
		mask: maskFor(level),
		last: now
	};
	const id = randomUUID();
	sessions().set(id, session);
	// Au-delà, la plus ancienne part : un client qui se reconnecte en boucle n'emplit pas la mémoire.
	for (const old of [...sessions().keys()].slice(0, Math.max(0, sessions().size - MAX_SESSIONS)))
		sessions().delete(old);
	const client = String(params?.clientInfo?.name ?? t('un client')).slice(0, 60);
	announce(
		'info',
		t('[assistant] MCP : {client} connecté, niveau {level}', {
			client,
			level: t(LEVEL_WORDS[level])
		})
	);
	return { id, session };
}

/**
 * Une requête POST sur `/mcp`.
 * @param {Request} request
 * @param {URL} url
 */
export async function handleMcp(request, url) {
	const refused = barrier(request, url);
	if (refused) return refused;
	const raw = await readLimitedBody(request, MAX_BODY);
	if (!raw) return refuse(413, t('Message trop lourd.'));
	let parsed;
	try {
		parsed = JSON.parse(new TextDecoder().decode(raw));
	} catch {
		return json(
			{ jsonrpc: '2.0', id: null, error: { code: -32700, message: t('JSON illisible') } },
			{ status: 400 }
		);
	}
	const messages = Array.isArray(parsed) ? parsed : [parsed];
	if (!messages.length) return refuse(400, t('Aucun message.'));
	const now = Date.now();
	const init = messages.find((message) => message?.method === 'initialize');
	/** @type {Record<string, string>} */
	const headers = {};
	let session;
	if (init) {
		const opened = openSession(init.params, now);
		session = opened.session;
		headers['Mcp-Session-Id'] = opened.id;
	} else {
		if (!request.headers.get('mcp-session-id')) return refuse(400, 'Mcp-Session-Id manquant.');
		session = sessionOf(request, now);
		if (!session) return refuse(404, t('Session inconnue ou expirée : reconnecte-toi.'));
	}
	const { level, mask } = session;
	const server = {
		version: version(),
		tools: () => catalog(level).map(toolOf),
		/** @param {string} name @param {Record<string, unknown>} args */
		call: async (name, args) => {
			try {
				return await runRead(name, args, level, mask);
			} catch (error) {
				if (error instanceof ReadError) throw error;
				// Une panne de lecture se dit sans rien laisser passer : son message passe au masque.
				const text = error instanceof Error ? error.message : String(error);
				throw new Error(mask.text(t('Lecture impossible : {text}', { text })));
			}
		}
	};
	const replies = (await Promise.all(messages.map((message) => answer(message, server)))).filter(
		Boolean
	);
	if (!replies.length) return new Response(null, { status: 202, headers });
	return json(Array.isArray(parsed) ? replies : replies[0], { headers });
}

/**
 * La fin d'une session, demandée par le client.
 * @param {Request} request
 * @param {URL} url
 */
export function closeMcp(request, url) {
	const refused = barrier(request, url);
	if (refused) return refused;
	sessions().delete(request.headers.get('mcp-session-id') ?? '');
	return new Response(null, { status: 204 });
}
