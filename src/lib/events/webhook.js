import { t } from '#lib/i18n/t.js';

/**
 * Normalisation et file d'état des événements entrants (`POST /api/events`).
 * Ce module reste pur (sans I/O Node) pour pouvoir être testé directement.
 */

const MAX_TITLE = 120;
const MAX_MESSAGE = 400;
const MAX_SOURCE = 32;
const MAX_KEY = 80;
const MAX_ALERTS = 64;
const MAX_RECENT = 100;
const DEFAULT_TTL_MINUTES = 360;
const MAX_TTL_MINUTES = 10080;

/** @type {Record<string, 'resolve' | 'info' | 'warning' | 'critical'>} */
const LEVELS = {
	ok: 'resolve',
	resolved: 'resolve',
	resolve: 'resolve',
	info: 'info',
	notice: 'info',
	warn: 'warning',
	warning: 'warning',
	error: 'critical',
	err: 'critical',
	crit: 'critical',
	critical: 'critical',
	fatal: 'critical',
	alert: 'critical'
};

/** @param {unknown} value @param {number} max */
const cleanText = (value, max) =>
	typeof value === 'string'
		? value
				.replace(/[\r\n\t]+/g, ' ')
				.trim()
				.slice(0, max)
		: '';

/** @param {unknown} value */
const slug = (value) =>
	String(value ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9._:-]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, MAX_KEY);

/** @param {unknown} value */
function safeHref(value) {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value !== 'string') return null;
	try {
		const url = new URL(value.trim());
		return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
	} catch {
		return null;
	}
}

/**
 * Valide et normalise le JSON reçu sur `/api/events`.
 * @param {unknown} body
 * @param {number} [now]
 * @returns {{
 *   ok: true,
 *   event: {
 *     kind: 'resolve' | 'info' | 'warning' | 'critical',
 *     source: string,
 *     title: string,
 *     message: string,
 *     key: string,
 *     id: string,
 *     href?: string,
 *     raiseAlert: boolean,
 *     blackbox: boolean,
 *     ttlMs: number,
 *     at: number
 *   }
 * } | { ok: false, message: string }}
 */
export function parseEventPayload(body, now = Date.now()) {
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		return { ok: false, message: t('Corps JSON attendu.') };
	}
	const raw = /** @type {Record<string, unknown>} */ (body);
	const rawLevel = String(raw.level ?? raw.severity ?? 'info')
		.trim()
		.toLowerCase();
	const kind = LEVELS[rawLevel];
	if (!kind) {
		return {
			ok: false,
			message: t('Niveau invalide (attendu : info, warning, critical ou ok).')
		};
	}

	const rawSource = cleanText(raw.source, MAX_SOURCE)
		.toLowerCase()
		.replace(/[^a-z0-9._-]+/g, '-');
	const source = rawSource.replace(/^-+|-+$/g, '') || 'webhook';
	const message = cleanText(raw.message ?? raw.meta ?? raw.text ?? '', MAX_MESSAGE);
	let title = cleanText(raw.title ?? '', MAX_TITLE);
	if (!title && message) title = message.slice(0, MAX_TITLE);
	if (kind === 'resolve' && !title && raw.key)
		title = t('{key} résolu', { key: cleanText(raw.key, 60) });
	if (!title) {
		return { ok: false, message: t('Champ title ou message requis.') };
	}

	const href = safeHref(raw.href ?? raw.url);
	if (href === null) {
		return { ok: false, message: t('Lien href invalide (http:// ou https:// uniquement).') };
	}

	const rawKey = cleanText(raw.key ?? raw.id ?? '', MAX_KEY);
	const baseKey = slug(rawKey || `${source}:${title}`) || `${source}:${now}`;
	const id = baseKey.startsWith('webhook:') ? baseKey : `webhook:${baseKey}`;

	const rawTtl = raw.ttlMinutes ?? raw.ttl ?? DEFAULT_TTL_MINUTES;
	const ttlMinutes =
		typeof rawTtl === 'number' && Number.isFinite(rawTtl)
			? Math.min(MAX_TTL_MINUTES, Math.max(1, Math.round(rawTtl)))
			: DEFAULT_TTL_MINUTES;

	const raiseAlert =
		kind !== 'resolve' &&
		(kind === 'warning' || kind === 'critical' || raw.alert === true) &&
		raw.alert !== false;

	const blackbox =
		kind !== 'resolve' &&
		raiseAlert &&
		(raw.blackbox === true || (kind === 'critical' && raw.blackbox !== false));

	return {
		ok: true,
		event: {
			kind,
			source,
			title,
			message,
			key: baseKey,
			id,
			...(href ? { href } : {}),
			raiseAlert,
			blackbox,
			ttlMs: ttlMinutes * 60_000,
			at: now
		}
	};
}

/**
 * Formate l'événement pour le journal en direct du Terminal.
 * @param {Extract<ReturnType<typeof parseEventPayload>, { ok: true }>['event']} event
 */
export function terminalLineOf(event) {
	const kind =
		event.kind === 'resolve'
			? 'ok'
			: event.kind === 'warning' || event.kind === 'critical'
				? 'alert'
				: 'info';
	const body =
		event.message && event.message !== event.title
			? `${event.title} · ${event.message}`
			: event.title;
	return { kind, text: `[${event.source}] ${body}` };
}

/**
 * Stocke en mémoire les alertes webhook actives (auto-expirables, dédupliquées par `id`).
 */
export function createWebhookStore() {
	/** @type {Map<string, any>} */
	const alerts = new Map();
	/** @type {any[]} */
	const recent = [];

	/** @param {number} now */
	const prune = (now) => {
		for (const [id, entry] of alerts) {
			if (entry.expiresAt <= now) alerts.delete(id);
		}
	};

	return {
		/**
		 * @param {Extract<ReturnType<typeof parseEventPayload>, { ok: true }>['event']} event
		 * @param {number} [now]
		 */
		ingest(event, now = Date.now()) {
			prune(now);
			let resolved = false;
			let raised = null;

			if (event.kind === 'resolve') {
				resolved = alerts.delete(event.id);
			} else if (event.raiseAlert) {
				const severity = event.kind === 'critical' ? 'critical' : 'warning';
				const meta =
					event.message && event.message !== event.title
						? `${event.source} · ${event.message}`
						: event.source;
				raised = {
					id: event.id,
					title: event.title,
					meta,
					severity,
					...(severity === 'warning' ? { warn: true } : {}),
					...(event.href ? { href: event.href } : {}),
					source: event.source,
					createdAt: alerts.get(event.id)?.createdAt ?? now,
					updatedAt: now,
					expiresAt: now + event.ttlMs
				};
				if (alerts.has(event.id)) alerts.delete(event.id);
				alerts.set(event.id, raised);
				while (alerts.size > MAX_ALERTS) {
					const oldest = alerts.keys().next().value;
					if (oldest) alerts.delete(oldest);
					else break;
				}
			}

			recent.push({
				id: event.id,
				kind: event.kind,
				source: event.source,
				title: event.title,
				message: event.message,
				at: now
			});
			if (recent.length > MAX_RECENT) recent.splice(0, recent.length - MAX_RECENT);

			return {
				alert: raised ? toAlert(raised) : null,
				resolved,
				blackbox: event.blackbox,
				totalActive: alerts.size
			};
		},

		/** @param {number} [now] */
		activeAlerts(now = Date.now()) {
			prune(now);
			return [...alerts.values()].map(toAlert);
		},

		/** @param {number} [now] */
		hasAlerts(now = Date.now()) {
			prune(now);
			return alerts.size > 0;
		},

		/** @param {string} [keyOrId] */
		clear(keyOrId) {
			if (!keyOrId) {
				const n = alerts.size;
				alerts.clear();
				return n;
			}
			const clean = slug(keyOrId);
			const id = clean.startsWith('webhook:') ? clean : `webhook:${clean}`;
			return alerts.delete(id) ? 1 : 0;
		},

		recentEvents() {
			return [...recent];
		}
	};
}

/** @param {any} entry */
function toAlert(entry) {
	return {
		id: entry.id,
		title: entry.title,
		meta: entry.meta,
		severity: entry.severity,
		...(entry.warn ? { warn: true } : {}),
		...(entry.href ? { href: entry.href } : {})
	};
}
