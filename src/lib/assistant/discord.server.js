import { t } from '#lib/i18n/t.js';
import { WebSocket } from 'ws';
import { getConfig, isReadOnly } from '#lib/config/load.server.js';
import { discordHeard, splitText } from './chat.js';
import { answerFrom, sendParts } from './chat.server.js';

/**
 * Parler à l'assistant sur Discord, dans le salon du webhook des notifications, par un bot à soi. Preemdesk se
 * connecte à la passerelle de Discord (un WebSocket sortant) : rien n'entre chez soi, aucun port à ouvrir. Seul le
 * propriétaire du serveur est écouté, et dans ce salon seulement. Opt-in : `bot` et `assistant: true` sur la
 * destination ; le salon se lit sur le webhook lui-même.
 */

const API = 'https://discord.com/api/v10';
const GATEWAY = 'wss://gateway.discord.gg/?v=10&encoding=json';
/** GUILDS (le propriétaire de chaque serveur), GUILD_MESSAGES, MESSAGE_CONTENT (à cocher dans le portail). */
const INTENTS = (1 << 0) | (1 << 9) | (1 << 15);
const IDLE_RETRY_MS = 30_000;
const CHECK_MS = 30_000;
/** Chaque connexion coûte un IDENTIFY, 1 000 par jour au plus (au-delà, Discord change le jeton) : on espace. */
const RETRY_MS = [5_000, 30_000, 120_000, 300_000];
/** Refus sans appel : nouvel essai dans 10 min (on a pu cocher l'intention), ou dès que la config change. */
const REFUSED_MS = 600_000;
/** @type {Record<number, string>} */
const FATAL = {
	4004: 'jeton du bot refusé',
	4013: 'intentions refusées',
	4014: 'l’intention Message Content n’est pas cochée (portail des développeurs › Bot › Privileged Gateway Intents)'
};
const MAX_CHARS = 2000;

const holder = /** @type {any} */ (globalThis);
/** @param {number} ms */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let lastWarning = '';
/** @param {string} text */
const warn = (text) => {
	if (text !== lastWarning) console.warn(`[assistant] Discord : ${text}`);
	lastWarning = text;
};

/** shortcut: le premier bot qui le permet seulement ; à étendre si quelqu'un en déclare deux. */
const botOf = () =>
	/** @type {any[]} */ (getConfig().config.notify ?? []).find(
		(one) => one?.kind === 'discord' && one.assistant === true && one.bot && one.url
	);

/** Le même bot, toujours permis. @param {any} bot */
const still = (bot) => {
	const now = botOf();
	return !isReadOnly() && now?.bot === bot.bot && now?.url === bot.url;
};

/** Attend, et s'arrête plus tôt si la config change. @param {any} bot @param {number} ms */
async function pause(bot, ms) {
	for (const end = Date.now() + ms; Date.now() < end && still(bot);)
		await sleep(Math.min(CHECK_MS, end - Date.now()));
}

/** @param {string} token @param {string} path @param {object} [body] */
const call = (token, path, body) =>
	fetch(`${API}${path}`, {
		method: 'POST',
		headers: {
			Authorization: `Bot ${token}`,
			'Content-Type': 'application/json',
			'User-Agent': 'DiscordBot (preemdesk, 1)'
		},
		body: JSON.stringify(body ?? {}),
		signal: AbortSignal.timeout(15_000)
	});

/** Le salon et le serveur du webhook : son adresse les donne, sans autre jeton. @param {string} url */
async function placeOf(url) {
	const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
	if (!response.ok) throw new Error(t('webhook illisible ({status})', { status: response.status }));
	const data = await response.json();
	return { channel: String(data.channel_id), guild: String(data.guild_id) };
}

/** @param {string} token @param {string} channel @param {string} text */
export const reply = (token, channel, text) =>
	sendParts('Discord', splitText(text, MAX_CHARS), (part) =>
		// Aucune mention : une réponse ne doit jamais sonner @everyone.
		call(token, `/channels/${channel}/messages`, {
			content: part,
			allowed_mentions: { parse: [] }
		})
	);

/** @param {string} token @param {string} channel @param {string} text */
async function answer(token, channel, text) {
	await call(token, `/channels/${channel}/typing`).catch(() => {});
	await reply(token, channel, await answerFrom(`discord:${channel}`, text, 'Discord'));
}

/**
 * Une connexion à la passerelle, jusqu'à sa fermeture.
 * shortcut: un IDENTIFY à chaque reconnexion, sans RESUME ; à faire si Discord demande souvent de se reconnecter.
 * @param {any} bot
 * @param {{ channel: string, guild: string }} place
 * @returns {Promise<{ code: number, ready: boolean, changed: boolean }>}
 */
function session(bot, place) {
	return new Promise((resolve) => {
		const socket = new WebSocket(GATEWAY);
		/** @type {Map<string, string>} */
		const owners = new Map();
		/** @type {number | null} */
		let seq = null;
		let acked = true;
		let ready = false;
		let changed = false;
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let beat;
		let queue = Promise.resolve();
		/** @param {number} op @param {any} d */
		const send = (op, d) => {
			if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op, d }));
		};
		// La config a changé (jeton, webhook, case décochée) ou lecture seule : on raccroche.
		const check = setInterval(() => {
			if (still(bot)) return;
			changed = true;
			socket.close(1000);
		}, CHECK_MS);

		socket.on('message', (raw) => {
			let packet;
			try {
				packet = JSON.parse(String(raw));
			} catch {
				return;
			}
			const { op, d, s, t: event } = packet;
			if (typeof s === 'number') seq = s;
			if (op === 10) {
				const every = Number(d.heartbeat_interval);
				const tick = () => {
					// Pas d'accusé depuis le dernier battement : la connexion est morte sans le dire.
					if (!acked) return socket.terminate();
					acked = false;
					send(1, seq);
					beat = setTimeout(tick, every);
				};
				beat = setTimeout(tick, every * Math.random());
				send(2, {
					token: bot.bot,
					intents: INTENTS,
					properties: { os: process.platform, browser: 'preemdesk', device: 'preemdesk' }
				});
			} else if (op === 11) acked = true;
			else if (op === 1) send(1, seq);
			// Reconnexion demandée, session invalide : on repart.
			else if (op === 7 || op === 9) socket.close(4000);
			else if (op !== 0) return;
			else if (event === 'READY') {
				ready = true;
				lastWarning = '';
				if (!d.guilds?.some((/** @type {any} */ one) => one.id === place.guild))
					warn(t('le bot n’est pas sur le serveur du webhook : invite-le (OAuth2 › bot)'));
				else
					console.log(
						t('[assistant] Discord : {username} écoute le salon', {
							username: d.user?.username ?? 'bot'
						})
					);
			} else if (event === 'GUILD_CREATE') owners.set(d.id, d.owner_id);
			else if (event === 'MESSAGE_CREATE') {
				const text = discordHeard(d, place.channel, owners);
				if (!text) return;
				// Une réponse après l'autre : deux messages rapides ne se croisent pas dans la conversation.
				queue = queue.then(() => answer(bot.bot, place.channel, text)).catch(() => {});
			}
		});
		// La fermeture suit toujours une erreur.
		socket.on('error', () => {});
		socket.on('close', (code) => {
			clearTimeout(beat);
			clearInterval(check);
			resolve({ code, ready, changed });
		});
	});
}

/** Lancé une fois au démarrage (hooks.server.js) ; suit la config. */
export function startDiscord() {
	if (holder.__preemdeskDiscord) return;
	holder.__preemdeskDiscord = true;
	(async () => {
		let failures = 0;
		for (;;) {
			const bot = botOf();
			if (!bot || isReadOnly()) {
				await sleep(IDLE_RETRY_MS);
				continue;
			}
			let result = { code: 0, ready: false, changed: false };
			try {
				result = await session(bot, await placeOf(bot.url));
			} catch (error) {
				warn(error instanceof Error ? error.message : String(error));
			}
			if (result.ready) failures = 0;
			// Raccroché pour une config changée : on relit tout de suite.
			if (result.changed) continue;
			const refused = FATAL[result.code] && t(FATAL[result.code]);
			if (refused)
				warn(
					t('{refused} ; nouvel essai dans 10 min, ou dès que la destination change', { refused })
				);
			await pause(bot, refused ? REFUSED_MS : RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]);
		}
	})();
}
