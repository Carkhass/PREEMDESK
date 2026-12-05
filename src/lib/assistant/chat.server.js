import { randomUUID } from 'node:crypto';
import { providerInstances } from '#lib/config/instances.js';
import { getConfig, isReadOnly } from '#lib/config/load.server.js';
import { request } from '#lib/providers/http.server.js';
import {
	DEFAULT_BUDGET,
	MAX_TOOL_CHARS,
	MAX_TURNS,
	nextStep,
	systemPrompt,
	toolsFor,
	trimMessages
} from './chat.js';
import { anthropicRequest, fromAnthropic } from './anthropic.js';
import { journalPrompt, recallFor, splitJournal } from './journal.js';
import { noteJournal, readJournal } from './journal.server.js';
import { levelOf } from './reads.js';
import { ReadError, catalog, maskFor, runRead } from './reads.server.js';

/**
 * L'assistant de Preemdesk : il appelle lui-même le modèle de la première source `llm`, lui prête les lectures
 * du socle à son niveau (`assistant.level`), et tient chaque conversation en mémoire, avec son masque, jusqu'à
 * deux heures sans message. Rien ne s'exécute : le modèle ne fait que lire.
 */

const IDLE_MS = 2 * 3_600_000;
const MAX_CONVERSATIONS = 30;
const MODEL_TIMEOUT_MS = 60_000;

/** Une raison de ne pas répondre, dite telle quelle à l'utilisateur. */
export class AssistantError extends Error {}

/**
 * @typedef {{ level: string, format: string, mask: ReturnType<typeof maskFor>, messages: any[], last: number, journal: string }} Conversation
 */
const holder = /** @type {any} */ (globalThis);
/** @returns {Map<string, Conversation>} */
const conversations = () => (holder.__preemdeskChats ??= new Map());
/** shortcut: le compteur du jour vit en mémoire et repart de zéro au redémarrage ; à écrire dans /data s'il doit tenir. */
const usage = () => (holder.__preemdeskLlmUsage ??= { day: '', tokens: 0 });

/** @param {number} now */
const dayOf = (now) => new Date(now).toISOString().slice(0, 10);

/**
 * Ce que l'assistant peut faire maintenant : son modèle, son niveau, son plafond, ou pourquoi il se tait.
 * @param {number} [now]
 * @returns {{ ready: boolean, message: string, level: string, budget: number, used: number, name?: string, source?: any }}
 */
export function assistantState(now = Date.now()) {
	const { config } = getConfig();
	const source = providerInstances(config.providers).find((one) => one.kind === 'llm');
	const budget = Number(config.assistant?.budget ?? DEFAULT_BUDGET);
	const used = usage().day === dayOf(now) ? usage().tokens : 0;
	const base = { level: levelOf(config.assistant?.level), budget, used };
	if (isReadOnly())
		return {
			...base,
			ready: false,
			message: 'Lecture seule (PREEMDESK_READONLY) : l’assistant est coupé.'
		};
	if (!source)
		return {
			...base,
			ready: false,
			message: 'Aucun modèle : ajoute-en un dans Réglages › API (Modèle IA).'
		};
	return { ...base, ready: true, message: '', name: source.name, source: source.config };
}

/**
 * Un appel au modèle, à son format : le message de sa réponse (au format d'OpenAI) et les jetons dépensés.
 * @param {any} source
 * @param {any[]} messages
 * @param {any[]} tools
 * @param {boolean} last Le dernier tour : plus d'outils, une réponse.
 * @param {ReturnType<typeof maskFor>} mask
 * @returns {Promise<{ message: any, tokens: number }>}
 */
async function callModel(source, messages, tools, last, mask) {
	const anthropic = source.format === 'anthropic';
	const call = anthropic
		? anthropicRequest(source, messages, tools, last)
		: {
				url: `${String(source.url).replace(/\/+$/, '')}/chat/completions`,
				headers: {
					'Content-Type': 'application/json',
					...(source.key ? { Authorization: `Bearer ${source.key}` } : {})
				},
				body: {
					model: source.model,
					messages,
					tools,
					// Pas de max_tokens (voir la source llm) : le plafond est celui du jour, assistant.budget.
					...(last ? { tool_choice: 'none' } : {}),
					...(source.effort ? { reasoning_effort: source.effort } : {})
				}
			};
	let response;
	try {
		response = await request(call.url, {
			method: 'POST',
			headers: call.headers,
			body: JSON.stringify(call.body),
			timeoutMs: MODEL_TIMEOUT_MS
		});
	} catch (error) {
		throw new AssistantError(
			`Modèle injoignable : ${mask.text(error instanceof Error ? error.message : String(error))}`
		);
	}
	let data = null;
	try {
		data = JSON.parse(response.body);
	} catch {
		// Une page d'erreur d'un proxy, pas du JSON.
	}
	const read =
		response.status !== 200
			? null
			: anthropic
				? fromAnthropic(data)
				: data?.choices?.[0]?.message
					? {
							message: data.choices[0].message,
							tokens: Number(data.usage?.total_tokens),
							refused: null
						}
					: null;
	if (!read) {
		// Les deux formats disent pourquoi dans error.message.
		const detail =
			typeof data?.error?.message === 'string' ? ` : ${data.error.message.slice(0, 200)}` : '';
		throw new AssistantError(mask.text(`Le modèle répond ${response.status}${detail}`));
	}
	if (read.refused) throw new AssistantError(read.refused);
	return read;
}

/**
 * Une question, et la réponse du modèle une fois ses lectures faites.
 * @param {string | null} id La conversation, ou `null` pour en ouvrir une.
 * @param {string} text
 * @param {number} [now]
 * @returns {Promise<{ id: string, reply: string, used: number, budget: number }>}
 */
export async function converse(id, text, now = Date.now()) {
	const state = assistantState(now);
	if (!state.ready) throw new AssistantError(state.message);
	const count = usage();
	if (count.day !== dayOf(now)) Object.assign(count, { day: dayOf(now), tokens: 0 });

	for (const [key, old] of conversations())
		if (old.last < now - IDLE_MS) conversations().delete(key);
	let key = id ?? '';
	let conversation = conversations().get(key);
	const format = state.source.format ?? 'openai';
	// Le niveau ou le format a changé : la conversation repart, avec un masque à ce niveau.
	if (!conversation || conversation.level !== state.level || conversation.format !== format) {
		key = id ?? randomUUID();
		const mask = maskFor(state.level);
		// Le journal, rappelé par le masque de cette conversation : ses pseudonymes, jamais de secret.
		const recall = mask.text(journalPrompt(recallFor(readJournal(), text)));
		conversation = {
			level: state.level,
			format,
			mask,
			messages: [
				{
					role: 'system',
					content: [systemPrompt(new Date(now)), recall].filter(Boolean).join('\n\n')
				}
			],
			last: now,
			// Un pont garde sa clé d'une conversation à l'autre (/new) : le journal a la sienne.
			journal: randomUUID()
		};
		conversations().set(key, conversation);
		for (const old of [...conversations().keys()].slice(
			0,
			Math.max(0, conversations().size - MAX_CONVERSATIONS)
		))
			conversations().delete(old);
	}
	conversation.last = now;
	const { mask, level } = conversation;
	conversation.messages.push({ role: 'user', content: mask.text(text) });
	conversation.messages = trimMessages(conversation.messages);
	const tools = toolsFor(catalog(level));

	for (let turn = 0; turn < MAX_TURNS; turn++) {
		if (count.tokens >= state.budget)
			throw new AssistantError(
				`Plafond du jour atteint (${state.budget.toLocaleString('fr-FR')} jetons) : l’assistant reprend demain, ou monte assistant.budget.`
			);
		const last = turn === MAX_TURNS - 1;
		const { message, tokens } = await callModel(
			state.source,
			conversation.messages,
			tools,
			last,
			mask
		);
		count.tokens += Number.isFinite(tokens)
			? tokens
			: Math.ceil(JSON.stringify(conversation.messages).length / 4);
		const step = nextStep(message);
		if (!step.calls.length || last) {
			const { text: shown, line } = splitJournal(step.text);
			const reply = shown || 'Je n’ai pas trouvé de réponse : reformule ou précise la question.';
			// Sa ligne reste dans la conversation : il la réécrit au tour suivant.
			conversation.messages.push({ role: 'assistant', content: step.text || reply });
			if (line)
				noteJournal({
					id: conversation.journal,
					at: now,
					subject: mask.restore(line.subject),
					services: line.services.map(mask.restore),
					text: mask.restore(line.text)
				});
			return { id: key, reply: mask.restore(reply), used: count.tokens, budget: state.budget };
		}
		conversation.messages.push({
			role: 'assistant',
			content: message.content ?? null,
			tool_calls: message.tool_calls,
			// Anthropic : sa réflexion repart telle quelle avec les lectures.
			...(message.blocks ? { blocks: message.blocks } : {})
		});
		for (const call of step.calls) {
			let content;
			try {
				content = JSON.stringify(await runRead(call.name, call.args, level, mask));
			} catch (error) {
				const why = error instanceof Error ? error.message : String(error);
				content = `Erreur : ${error instanceof ReadError ? why : mask.text(why)}`;
			}
			conversation.messages.push({
				role: 'tool',
				tool_call_id: call.id,
				content: content.slice(0, MAX_TOOL_CHARS)
			});
		}
	}
	throw new AssistantError('Trop d’allers-retours : reformule la question.');
}

/** Oublie une conversation. @param {string} id */
export const forget = (id) => conversations().delete(id);

/**
 * La réponse à un message d'un pont (Telegram, Discord) : celle du modèle, ou la raison de son silence.
 * @param {string} key La conversation : le pont et son salon.
 * @param {string} text
 * @param {string} where Le pont, pour le journal.
 */
export async function answerFrom(key, text, where) {
	if (text === '/start' || text === '/new') {
		forget(key);
		return 'Nouvelle conversation. Pose ta question sur le homelab.';
	}
	try {
		return (await converse(key, text)).reply;
	} catch (error) {
		if (error instanceof AssistantError) return error.message;
		console.error(`[assistant] ${where} : ${error}`);
		return 'L’assistant a eu un problème : voir le journal du conteneur.';
	}
}
