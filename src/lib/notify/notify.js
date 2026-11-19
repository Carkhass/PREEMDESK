import { elapsedLabel } from '#lib/freshness.js';

/**
 * Notifications sortantes : ce qui a changé dans les alertes depuis le dernier passage, et le message
 * de chaque service (Discord, Telegram, ntfy, Gotify, webhook générique). Tout ici est pur : la veille
 * (`notify.server.js`) relève, envoie et retient.
 *
 * @typedef {'warning' | 'critical'} Level
 * @typedef {{ id: string, title: string, meta?: string, href?: string, severity: string, muted?: number }} Alert
 * @typedef {{ title: string, severity: Level, since: number, muted?: boolean }} Known
 * @typedef {{ id: string, title: string, meta?: string, href?: string, severity: Level, worse?: boolean }} Opened
 * @typedef {{ id: string, title: string, severity: Level, durationMs: number }} Resolved
 * @typedef {{ opened: Opened[], resolved: Resolved[], test?: boolean }} Batch
 * @typedef {{ kind: string, url?: string, token?: string, chat?: string | number, min?: Level, name?: string }} Destination
 */

export const NOTIFY_KINDS = /** @type {const} */ ([
	'discord',
	'telegram',
	'ntfy',
	'gotify',
	'webhook'
]);

/** @type {Record<string, number>} */
const RANK = { warning: 1, critical: 2 };

/**
 * Ce qui naît, s'aggrave ou disparaît, et l'état à retenir pour le prochain passage. Une alerte
 * d'information ne part jamais ; une alerte qui passe de warning à critical repart, marquée. Une alerte
 * en sourdine (`muted`) ne dit rien : déjà envoyée, elle reste retenue et se tait, même rétablie ; pas
 * encore envoyée, elle partira si elle dure après la sourdine.
 * @param {Record<string, Known>} previous
 * @param {Alert[]} alerts
 * @param {number} now
 * @returns {Batch & { next: Record<string, Known> }}
 */
export function notifyChanges(previous, alerts, now) {
	/** @type {Record<string, Known>} */
	const next = {};
	/** @type {Opened[]} */
	const opened = [];
	for (const alert of alerts) {
		if (!RANK[alert.severity]) continue;
		const severity = /** @type {Level} */ (alert.severity);
		const known = previous[alert.id];
		if (alert.muted) {
			if (known) next[alert.id] = { ...known, muted: true };
			continue;
		}
		next[alert.id] = { title: alert.title, severity, since: known?.since ?? now };
		const { id, title, meta, href } = alert;
		if (!known) opened.push({ id, title, meta, href, severity });
		else if (RANK[severity] > RANK[known.severity]) {
			opened.push({ id, title, meta, href, severity, worse: true });
		}
	}
	const resolved = Object.entries(previous)
		.filter(([id, known]) => !next[id] && !known.muted)
		.map(([id, known]) => ({
			id,
			title: known.title,
			severity: known.severity,
			durationMs: now - known.since
		}));
	return { opened, resolved, next };
}

/**
 * La part d'une destination : seulement les alertes à sa gravité (`min`, warning par défaut).
 * @param {Batch} batch
 * @param {Level} [min]
 * @returns {Batch}
 */
export function forDestination(batch, min = 'warning') {
	const keep = (/** @type {{ severity: Level }} */ item) => RANK[item.severity] >= RANK[min];
	return { opened: batch.opened.filter(keep), resolved: batch.resolved.filter(keep) };
}

/** @param {Batch} batch */
export const isEmpty = (batch) => !batch.test && !batch.opened.length && !batch.resolved.length;

const ICON = { critical: '🔴', warning: '🟠', resolved: '✅' };
/** Couleurs des cartes Discord : rouge, orange, vert. */
const COLOR = { critical: 0xe5484d, warning: 0xf5a524, resolved: 0x3fb950 };
const TEST_TEXT = 'Preemdesk : essai de notification. Si tu lis ceci, les alertes arriveront ici.';
/** Discord n'accepte que 10 cartes par message. */
const MAX_EMBEDS = 10;

/** @param {Opened} item */
const openedLine = (item) =>
	`${ICON[item.severity]} ${item.title}${item.worse ? ' (s’aggrave)' : ''}${item.meta ? ` — ${item.meta}` : ''}`;
/** @param {Resolved} item */
const resolvedLine = (item) =>
	`${ICON.resolved} ${item.title} : rétabli après ${elapsedLabel(item.durationMs)}`;

/** Le titre d'un envoi : l'alerte seule, ou leur nombre. @param {Batch} batch */
function batchTitle(batch) {
	if (batch.test) return 'Preemdesk : essai';
	const count = batch.opened.length + batch.resolved.length;
	if (count > 1) return `Preemdesk : ${count} changements`;
	const [opened] = batch.opened;
	if (opened) return `${ICON[opened.severity]} ${opened.title}`;
	return `${ICON.resolved} ${batch.resolved[0].title} : rétabli`;
}

/** @param {Batch} batch */
function batchText(batch) {
	if (batch.test) return TEST_TEXT;
	return [...batch.opened.map(openedLine), ...batch.resolved.map(resolvedLine)].join('\n');
}

/** La gravité la plus haute d'un envoi, pour la priorité de ntfy et de Gotify. @param {Batch} batch */
const topLevel = (batch) =>
	batch.opened.some((item) => item.severity === 'critical')
		? 'critical'
		: batch.opened.length
			? 'warning'
			: 'resolved';

/** @param {string} text */
const escapeHtml = (text) =>
	text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c);

/**
 * La requête qui porte un envoi à une destination. `link` : l'adresse de Preemdesk, si elle est connue.
 * @param {Destination} destination
 * @param {Batch} batch
 * @param {string} [link]
 * @returns {{ url: string, init: RequestInit }}
 */
export function notifyRequest(destination, batch, link) {
	const json = (
		/** @type {unknown} */ body,
		/** @type {Record<string, string>} */ headers = {}
	) => ({
		method: 'POST',
		headers: { 'Content-Type': 'application/json', ...headers },
		body: JSON.stringify(body)
	});
	const title = batchTitle(batch);
	const text = batchText(batch);
	const level = batch.test ? 'resolved' : topLevel(batch);

	switch (destination.kind) {
		case 'discord': {
			/** @type {any[]} */
			const embeds = batch.test
				? [{ title, description: TEST_TEXT, color: COLOR.resolved, url: link }]
				: [
						...batch.opened.map((item) => ({
							title: `${item.title}${item.worse ? ' (s’aggrave)' : ''}`,
							description: item.meta || undefined,
							url: item.href || link,
							color: COLOR[item.severity]
						})),
						...batch.resolved.map((item) => ({
							title: `${item.title} : rétabli`,
							description: `après ${elapsedLabel(item.durationMs)}`,
							color: COLOR.resolved
						}))
					];
			const shown = embeds.slice(0, MAX_EMBEDS);
			if (embeds.length > MAX_EMBEDS) {
				shown[MAX_EMBEDS - 1] = {
					title: `+ ${embeds.length - MAX_EMBEDS + 1} autres changements`,
					description: link ? `Voir ${link}` : undefined,
					color: COLOR[level]
				};
			}
			return { url: String(destination.url), init: json({ username: 'Preemdesk', embeds: shown }) };
		}
		case 'telegram': {
			const body = `<b>${escapeHtml(title)}</b>\n${escapeHtml(text)}${link ? `\n${escapeHtml(link)}` : ''}`;
			return {
				url: `https://api.telegram.org/bot${destination.token}/sendMessage`,
				init: json({
					chat_id: destination.chat,
					text: body,
					parse_mode: 'HTML',
					disable_web_page_preview: true
				})
			};
		}
		case 'ntfy': {
			/** @type {Record<string, string>} */
			const headers = {
				'Content-Type': 'text/plain; charset=utf-8',
				// Un en-tête HTTP ne porte que de l'ASCII : ntfy lit l'UTF-8 encodé selon la RFC 2047.
				Title: `=?UTF-8?B?${Buffer.from(title).toString('base64')}?=`,
				Priority: { critical: '5', warning: '4', resolved: '3' }[level],
				Tags: { critical: 'rotating_light', warning: 'warning', resolved: 'white_check_mark' }[
					level
				]
			};
			if (link) headers.Click = link;
			if (destination.token) headers.Authorization = `Bearer ${destination.token}`;
			return { url: String(destination.url), init: { method: 'POST', headers, body: text } };
		}
		case 'gotify': {
			const base = String(destination.url).replace(/\/+$/, '');
			return {
				url: `${base}/message`,
				init: json(
					{
						title,
						message: text,
						priority: { critical: 8, warning: 5, resolved: 2 }[level],
						...(link ? { extras: { 'client::notification': { click: { url: link } } } } : {})
					},
					{ 'X-Gotify-Key': String(destination.token ?? '') }
				)
			};
		}
		default:
			return {
				url: String(destination.url),
				init: json({
					source: 'preemdesk',
					test: !!batch.test,
					title,
					text,
					opened: batch.opened,
					resolved: batch.resolved,
					link: link ?? null
				})
			};
	}
}

/**
 * Le nom d'une destination dans le journal et la page de réglages, sans rien de son adresse.
 * @param {Destination} destination
 * @param {number} index
 */
export const destinationLabel = (destination, index) =>
	destination.name || `${destination.kind} ${index + 1}`;
