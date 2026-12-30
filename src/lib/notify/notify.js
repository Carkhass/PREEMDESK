import { t } from '#lib/i18n/t.js';
import { elapsedLabel } from '#lib/freshness.js';

/**
 * Notifications sortantes : ce qui a changé dans les alertes depuis le dernier passage, et le message
 * de chaque service (Discord, Telegram, ntfy, Gotify, Pushover, webhook générique). Tout ici est pur : la veille
 * (`notify.server.js`) relève, envoie et retient.
 *
 * @typedef {'warning' | 'critical'} Level
 * @typedef {{ id: string, title: string, meta?: string, href?: string, severity: string, muted?: number, private?: boolean }} Alert
 * @typedef {{ title: string, severity: Level, since: number, muted?: boolean, private?: boolean }} Known
 * @typedef {{ id: string, title: string, meta?: string, href?: string, severity: Level, worse?: boolean, ongoingMs?: number, private?: boolean }} Opened
 * @typedef {{ id: string, title: string, severity: Level, durationMs: number, private?: boolean }} Resolved
 * @typedef {{ opened: Opened[], resolved: Resolved[], test?: boolean, report?: { title: string, text: string } }} Batch
 *   `report` : un bilan ou un diagnostic de l'assistant, à la place des alertes.
 * @typedef {{ kind: string, url?: string, token?: string, user?: string, device?: string, sound?: string, emergency?: boolean, chat?: string | number, room?: string, urls?: string, tag?: string, min?: Level, name?: string, remind?: number, quiet?: string }} Destination
 * @typedef {{ sent: Record<string, number>, held: Resolved[] }} Memo Ce qu'une destination a reçu : chaque
 *   alerte annoncée et quand (pour le rappel), et les rétablissements retenus pendant les heures calmes.
 */

export const NOTIFY_KINDS = /** @type {const} */ ([
	'discord',
	'telegram',
	'slack',
	'matrix',
	'apprise',
	'ntfy',
	'gotify',
	'pushover',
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
		next[alert.id] = {
			title: alert.title,
			severity,
			since: known?.since ?? now,
			...(alert.private ? { private: true } : {})
		};
		const { id, title, meta, href } = alert;
		const priv = alert.private ? { private: true } : {};
		if (!known) opened.push({ id, title, meta, href, severity, ...priv });
		else if (RANK[severity] > RANK[known.severity]) {
			opened.push({ id, title, meta, href, severity, worse: true, ...priv });
		}
	}
	const resolved = Object.entries(previous)
		.filter(([id, known]) => !next[id] && !known.muted)
		.map(([id, known]) => ({
			id,
			title: known.title,
			severity: known.severity,
			durationMs: now - known.since,
			...(known.private ? { private: true } : {})
		}));
	return { opened, resolved, next };
}

const HOUR_MS = 3_600_000;

/**
 * Ce que reçoit une destination à ce passage, selon sa gravité (`min`), son rappel (`remind`, en heures)
 * et ses heures calmes (`quiet`) : pendant elles, seul le critique part ; le reste attend leur fin, où
 * partent d'un coup ce qui dure encore et ce qui s'est rétabli entre-temps. Une alerte encore en cours
 * repart toutes les `remind` heures, marquée de sa durée. Sans mémoire (destination nouvelle, ou mise
 * à jour), les alertes déjà connues comptent comme annoncées : rien n'est renvoyé d'un coup.
 * @param {Batch} changes Le résultat de `notifyChanges`.
 * @param {Record<string, Known>} next L'état des alertes après ce passage.
 * @param {Record<string, Known>} previous L'état d'avant, pour une mémoire neuve.
 * @param {Destination} destination
 * @param {Memo | undefined} memo
 * @param {{ now: number, quiet: boolean }} moment
 * @returns {{ batch: Batch, memo: Memo }}
 */
export function planDestination(changes, next, previous, destination, memo, { now, quiet }) {
	const min = RANK[destination.min ?? 'warning'];
	/** @param {Level} severity */
	const allowed = (severity) => RANK[severity] >= min && (!quiet || severity === 'critical');
	const sent = { ...(memo?.sent ?? seed(previous, now)) };
	let held = [...(memo?.held ?? [])];
	/** @type {Opened[]} */
	const opened = [];
	/** @type {Resolved[]} */
	const resolved = [];

	const fresh = new Map(changes.opened.map((item) => [item.id, item]));
	const remindMs = (destination.remind ?? 0) * HOUR_MS;
	for (const [id, known] of Object.entries(next)) {
		if (known.muted || RANK[known.severity] < min) continue;
		const item = fresh.get(id);
		const due = id in sent && remindMs > 0 && now - sent[id] >= remindMs;
		if ((!(id in sent) || item?.worse || due) && allowed(known.severity)) {
			opened.push({
				id,
				title: known.title,
				severity: known.severity,
				...(item ? { meta: item.meta, href: item.href, worse: item.worse } : {}),
				// Rappel, ou annonce retenue par les heures calmes : depuis quand elle dure.
				...(!item || due ? { ongoingMs: now - known.since } : {})
			});
			sent[id] = now;
		}
	}
	for (const item of changes.resolved) {
		if (!(item.id in sent)) continue;
		delete sent[item.id];
		if (RANK[item.severity] < min) continue;
		if (allowed(item.severity)) resolved.push(item);
		else held.push(item);
	}
	if (!quiet && held.length) {
		resolved.push(...held);
		held = [];
	}
	for (const id of Object.keys(sent)) if (!next[id]) delete sent[id];
	return { batch: { opened, resolved }, memo: { sent, held } };
}

/** Une mémoire neuve : les alertes déjà connues, comme annoncées. @param {Record<string, Known>} previous @param {number} now */
const seed = (previous, now) =>
	Object.fromEntries(
		Object.entries(previous)
			.filter(([, known]) => !known.muted)
			.map(([id]) => [id, now])
	);

/** @param {Batch} batch */
export const isEmpty = (batch) =>
	!batch.test && !batch.report && !batch.opened.length && !batch.resolved.length;

const ICON = { critical: '🔴', warning: '🟠', resolved: '✅' };
/** Couleurs des cartes Discord : rouge, orange, vert. */
const COLOR = { critical: 0xe5484d, warning: 0xf5a524, resolved: 0x3fb950 };
/** Discord n'accepte que 10 cartes par message, et 4 096 caractères par carte. */
const MAX_EMBEDS = 10;
const MAX_DESCRIPTION = 4096;

/** « (s'aggrave) », « (en cours depuis 6 h) ». @param {Opened} item */
const openedNote = (item) =>
	item.worse
		? t('notify.worse')
		: item.ongoingMs !== undefined
			? t('notify.ongoing', { elapsed: elapsedLabel(item.ongoingMs) })
			: '';
/** @param {Opened} item */
const openedLine = (item) =>
	`${ICON[item.severity]} ${item.title}${openedNote(item)}${item.meta ? ` — ${item.meta}` : ''}`;
/** @param {Resolved} item */
const resolvedLine = (item) =>
	`${ICON.resolved} ${t('notify.resolvedAfter', { title: item.title, elapsed: elapsedLabel(item.durationMs) })}`;

/** Le titre d'un envoi : l'alerte seule, ou leur nombre. @param {Batch} batch */
function batchTitle(batch) {
	if (batch.report) return batch.report.title;
	if (batch.test) return t('notify.test.title');
	const count = batch.opened.length + batch.resolved.length;
	if (count > 1) return t('notify.changes', { n: count });
	const [opened] = batch.opened;
	if (opened) return `${ICON[opened.severity]} ${opened.title}`;
	return `${ICON.resolved} ${t('notify.resolved', { title: batch.resolved[0].title })}`;
}

/** @param {Batch} batch */
function batchText(batch) {
	if (batch.report) return batch.report.text;
	if (batch.test) return t('notify.test.text');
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
	// Un essai ou un bilan : la priorité la plus basse.
	const level = batch.test || batch.report ? 'resolved' : topLevel(batch);

	switch (destination.kind) {
		case 'discord': {
			/** @type {any[]} */
			const embeds =
				batch.test || batch.report
					? [
							{
								title,
								description: text.slice(0, MAX_DESCRIPTION),
								color: COLOR.resolved,
								url: link
							}
						]
					: [
							...batch.opened.map((item) => ({
								title: `${item.title}${openedNote(item)}`,
								description: item.meta || undefined,
								url: item.href || link,
								color: COLOR[item.severity]
							})),
							...batch.resolved.map((item) => ({
								title: t('notify.resolved', { title: item.title }),
								description: t('notify.after', { elapsed: elapsedLabel(item.durationMs) }),
								color: COLOR.resolved
							}))
						];
			const shown = embeds.slice(0, MAX_EMBEDS);
			if (embeds.length > MAX_EMBEDS) {
				shown[MAX_EMBEDS - 1] = {
					title: t('notify.more', { n: embeds.length - MAX_EMBEDS + 1 }),
					description: link ? t('notify.see', { link }) : undefined,
					color: COLOR[level]
				};
			}
			return { url: String(destination.url), init: json({ username: 'Preemdesk', embeds: shown }) };
		}
		case 'telegram': {
			// Telegram refuse un message de plus de 4 096 caractères.
			const body = `<b>${escapeHtml(title)}</b>\n${escapeHtml(text.slice(0, 3800))}${link ? `\n${escapeHtml(link)}` : ''}`;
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
		case 'pushover': {
			// Pushover plafonne le titre à 250 car. et le message à 1 024 car. ; priorité 2 (urgence) impose retry et expire.
			const priority = batch.test
				? 0
				: batch.report
					? -1
					: level === 'critical'
						? destination.emergency
							? 2
							: 1
						: level === 'warning'
							? 0
							: -1;
			const message = text.length > 1024 ? `${text.slice(0, 1023)}…` : text;
			return {
				url: 'https://api.pushover.net/1/messages.json',
				init: json({
					token: String(destination.token ?? ''),
					user: String(destination.user ?? ''),
					title: title.slice(0, 250),
					message,
					priority,
					...(priority === 2 ? { retry: 60, expire: 3600 } : {}),
					...(destination.device ? { device: destination.device } : {}),
					...(destination.sound ? { sound: destination.sound } : {}),
					...(link ? { url: link, url_title: 'Preemdesk' } : {})
				})
			};
		}
		case 'slack': {
			const color = { critical: '#e5484d', warning: '#f5a524', resolved: '#3fb950' }[level];
			return {
				url: String(destination.url),
				init: json({
					text: title,
					attachments: [
						{
							color,
							title,
							...(link ? { title_link: link } : {}),
							text,
							mrkdwn_in: ['text']
						}
					]
				})
			};
		}
		case 'matrix': {
			const base = String(destination.url).replace(/\/+$/, '');
			const room = encodeURIComponent(String(destination.room ?? ''));
			const txn = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
			const plain = `${title}\n${text}${link ? `\n${link}` : ''}`;
			const html = `<b>${escapeHtml(title)}</b><br/>${escapeHtml(text).replace(/\n/g, '<br/>')}${link ? `<br/><a href="${escapeHtml(link)}">${escapeHtml(link)}</a>` : ''}`;
			return {
				url: `${base}/_matrix/client/v3/rooms/${room}/send/m.room.message/${txn}`,
				init: {
					method: 'PUT',
					headers: {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${String(destination.token ?? '')}`
					},
					body: JSON.stringify({
						msgtype: 'm.text',
						body: plain,
						format: 'org.matrix.custom.html',
						formatted_body: html
					})
				}
			};
		}
		case 'apprise': {
			const raw = String(destination.url).replace(/\/+$/, '');
			const url = /\/notify(\/|$)/.test(raw) ? raw : `${raw}/notify`;
			const appriseType =
				batch.test || batch.report
					? 'info'
					: level === 'critical'
						? 'failure'
						: level === 'warning'
							? 'warning'
							: 'success';
			/** @type {Record<string, string>} */
			const headers = {};
			if (destination.token) headers.Authorization = `Bearer ${destination.token}`;
			return {
				url,
				init: json(
					{
						title,
						body: link ? `${text}\n${link}` : text,
						type: appriseType,
						format: 'text',
						...(destination.urls ? { urls: destination.urls } : {}),
						...(destination.tag ? { tag: destination.tag } : {})
					},
					headers
				)
			};
		}
		default:
			return {
				url: String(destination.url),
				init: json({
					source: 'preemdesk',
					test: !!batch.test,
					report: !!batch.report,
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
