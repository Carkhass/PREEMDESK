import { t } from '#lib/i18n/t.js';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readEventsHash, secretValues } from '#lib/config/load.server.js';
import { maskSecrets } from '#lib/blackbox/logs.js';
import { announce } from '#lib/providers/events.server.js';
import { createWebhookStore, parseEventPayload, terminalLineOf } from './webhook.js';

/**
 * Pont serveur du webhook d'événements entrants (`POST /api/events`) :
 * jeton dédié en SHA-256 dans `.env`, masquage des secrets connus, journal en direct et alertes.
 * Sur `globalThis` pour survivre au rechargement à chaud de Vite.
 * @type {{ __preemdeskWebhook?: ReturnType<typeof createWebhookStore> }}
 */
const holder = /** @type {any} */ (globalThis);

function store() {
	holder.__preemdeskWebhook ??= createWebhookStore();
	return holder.__preemdeskWebhook;
}

/** Un nouveau jeton (32 octets aléatoires) à afficher une seule fois. */
export const newEventsToken = () => randomBytes(24).toString('base64url');

/** L'empreinte SHA-256 écrite dans `.env`. @param {string} token */
export const eventsTokenHash = (token) => createHash('sha256').update(token).digest('hex');

/**
 * Vérifie `Authorization: Bearer <token>` contre `PREEMDESK_EVENTS_TOKEN_HASH`.
 * @param {Request} request
 * @returns {{ ok: true } | { ok: false, status: 401 | 403, message: string }}
 */
export function verifyEventsToken(request) {
	const hash = readEventsHash();
	if (!hash) {
		return {
			ok: false,
			status: 403,
			message: t('Webhook fermé : crée un jeton dans Réglages › ADMIN.')
		};
	}
	const auth = request.headers.get('authorization') ?? '';
	const match = /^Bearer\s+(\S+)$/i.exec(auth.trim());
	if (!match) {
		return { ok: false, status: 401, message: t('En-tête Authorization: Bearer requis.') };
	}
	const given = Buffer.from(eventsTokenHash(match[1]));
	const expected = Buffer.from(hash);
	if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
		return { ok: false, status: 401, message: t('Jeton refusé.') };
	}
	return { ok: true };
}

/**
 * Valide un événement entrant, le masque si besoin, l'ajoute au Terminal et aux alertes.
 * @param {unknown} body
 * @param {number} [now]
 */
export function receiveWebhookEvent(body, now = Date.now()) {
	const parsed = parseEventPayload(body, now);
	if (!parsed.ok) return parsed;
	const secrets = secretValues();
	const event = {
		...parsed.event,
		title: maskSecrets(parsed.event.title, secrets),
		message: maskSecrets(parsed.event.message, secrets)
	};
	const outcome = store().ingest(event, now);
	const line = terminalLineOf(event);
	announce(line.kind, line.text);
	return { ok: /** @type {const} */ (true), ...outcome, event };
}

export const activeWebhookAlerts = (now = Date.now()) => store().activeAlerts(now);
export const hasWebhookAlerts = (now = Date.now()) => store().hasAlerts(now);
/** @param {string} [key] */
export const clearWebhookAlerts = (key) => store().clear(key);
