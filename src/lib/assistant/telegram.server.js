import { getConfig, isReadOnly } from '#lib/config/load.server.js';
import { splitText } from './chat.js';
import { AssistantError, converse, forget } from './chat.server.js';

/**
 * Parler à l'assistant par le bot Telegram des notifications. Preemdesk lit les messages du bot (`getUpdates`,
 * en longue attente) : rien n'entre chez soi, aucun port à ouvrir. Seule la conversation privée du chat de la
 * destination est écoutée ; le reste est ignoré. Opt-in : `assistant: true` sur la destination.
 */

const WAIT_S = 25;
const IDLE_RETRY_MS = 30_000;
const ERROR_RETRY_MS = 60_000;
/** Un message plus vieux, reçu pendant que Preemdesk était arrêté, n'a plus de réponse. */
const STALE_S = 600;

const holder = /** @type {any} */ (globalThis);
/** @param {number} ms */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** shortcut: le premier bot qui le permet seulement ; à étendre si quelqu'un en déclare deux. */
const botOf = () =>
	/** @type {any[]} */ (getConfig().config.notify ?? []).find(
		(one) => one?.kind === 'telegram' && one.assistant === true && one.token
	);

/** @param {string} token @param {string} method @param {object} body */
const call = (token, method, body) =>
	fetch(`https://api.telegram.org/bot${token}/${method}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout((WAIT_S + 10) * 1000)
	});

/** @param {string} token @param {number} chat @param {string} text */
async function reply(token, chat, text) {
	for (const part of splitText(text))
		await call(token, 'sendMessage', { chat_id: chat, text: part, disable_web_page_preview: true });
}

/** @param {any} bot @param {any} message */
async function answer(bot, message) {
	const chat = message.chat.id;
	const key = `telegram:${chat}`;
	const text = String(message.text).trim();
	if (text === '/start' || text === '/new') {
		forget(key);
		return reply(bot.token, chat, 'Nouvelle conversation. Pose ta question sur le homelab.');
	}
	await call(bot.token, 'sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {});
	try {
		const result = await converse(key, text);
		await reply(bot.token, chat, result.reply);
	} catch (error) {
		if (!(error instanceof AssistantError)) console.error(`[assistant] Telegram : ${error}`);
		await reply(
			bot.token,
			chat,
			error instanceof AssistantError
				? error.message
				: 'L’assistant a eu un problème : voir le journal du conteneur.'
		);
	}
}

/**
 * Un passage : les messages arrivés depuis le dernier, lus une fois chacun.
 * @param {any} bot
 * @param {{ offset: number, warned: number, token: string }} state
 */
async function poll(bot, state) {
	const response = await call(bot.token, 'getUpdates', {
		offset: state.offset,
		timeout: WAIT_S,
		allowed_updates: ['message']
	});
	if (!response.ok) {
		// 409 : le bot a un webhook, ou un autre programme lit ses messages.
		if (state.warned !== response.status)
			console.warn(
				`[assistant] Telegram : getUpdates refusé (${response.status})${response.status === 409 ? ', un webhook ou un autre programme lit déjà ce bot' : ''}`
			);
		state.warned = response.status;
		return sleep(ERROR_RETRY_MS);
	}
	state.warned = 0;
	const data = await response.json();
	for (const update of data?.result ?? []) {
		state.offset = update.update_id + 1;
		const message = update.message;
		if (typeof message?.text !== 'string' || !message.chat) continue;
		// La conversation privée du chat de la destination, rien d'autre : ni un groupe, ni un inconnu.
		if (message.chat.type !== 'private' || String(message.chat.id) !== String(bot.chat)) continue;
		if (Date.now() / 1000 - Number(message.date) > STALE_S) continue;
		await answer(bot, message);
	}
}

/** Lancé une fois au démarrage (hooks.server.js) ; suit la config, relue à chaque passage. */
export function startTelegram() {
	if (holder.__preemdeskTelegram) return;
	const state = (holder.__preemdeskTelegram = { offset: 0, warned: 0, token: '' });
	(async () => {
		for (;;) {
			const bot = botOf();
			if (!bot || isReadOnly()) {
				await sleep(IDLE_RETRY_MS);
				continue;
			}
			// Un autre bot : ses messages se comptent à part.
			if (state.token !== bot.token) Object.assign(state, { token: bot.token, offset: 0 });
			try {
				await poll(bot, state);
			} catch {
				// Réseau coupé, délai dépassé : on réessaie plus tard.
				await sleep(ERROR_RETRY_MS);
			}
		}
	})();
}
