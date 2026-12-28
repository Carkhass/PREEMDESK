import { locale, t } from '#lib/i18n/t.js';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { providerInstances } from '#lib/config/instances.js';
import { getConfig, isReadOnly } from '#lib/config/load.server.js';
import { request } from '#lib/providers/http.server.js';
import {
	DEFAULT_BUDGET,
	MAX_TOOL_CHARS,
	MAX_TURNS,
	addTokens,
	nextStep,
	personaPrompt,
	systemPrompt,
	tokenTotals,
	toolsFor,
	trimMessages
} from './chat.js';
import { HISTORY_DIR } from '#lib/history/recorder.server.js';
import { anthropicRequest, fromAnthropic } from './anthropic.js';
import { incidentOf } from '#lib/blackbox/blackbox.server.js';
import { captureIn, journalPrompt, recallFor, splitJournal } from './journal.js';
import { noteJournal, readJournal, withOutcomes } from './journal.server.js';
import { levelOf } from './reads.js';
import { ReadError, catalog, maskFor, runRead } from './reads.server.js';

/**
 * L'assistant de Preemdesk : il appelle lui-même le modèle de la première source `llm`, lui prête les lectures
 * du socle à son niveau (`assistant.level`), et tient chaque conversation en mémoire, avec son masque, jusqu'à
 * deux heures sans message. Rien ne s'exécute : le modèle ne fait que lire.
 */

const IDLE_MS = 2 * 3_600_000;
const MAX_CONVERSATIONS = 30;
const MODEL_TIMEOUT_MS = 120_000;

/** Une raison de ne pas répondre, dite telle quelle à l'utilisateur. */
export class AssistantError extends Error {}

/**
 * @typedef {{ level: string, format: string, persona: string, mask: ReturnType<typeof maskFor>, messages: any[], last: number, journal: string, incident: import('./journal.js').Incident | null }} Conversation
 */
const holder = /** @type {any} */ (globalThis);
/** @returns {Map<string, Conversation>} */
const conversations = () => (holder.__preemdeskChats ??= new Map());

/** Les jetons de l'assistant jour par jour, à côté de son journal : ils tiennent au redémarrage. */
const USAGE_PATH = join(HISTORY_DIR, 'assistant-usage.json');
/** @returns {Record<string, number>} */
const usage = () => (holder.__preemdeskLlmDays ??= readUsage());

function readUsage() {
	try {
		const days = JSON.parse(readFileSync(USAGE_PATH, 'utf8'));
		return days && typeof days === 'object' && !Array.isArray(days) ? days : {};
	} catch {
		return {};
	}
}

/** @param {number} now @param {number} tokens */
function spend(now, tokens) {
	const days = (holder.__preemdeskLlmDays = addTokens(usage(), now, tokens));
	try {
		mkdirSync(HISTORY_DIR, { recursive: true });
		writeFileSync(`${USAGE_PATH}.tmp`, JSON.stringify(days));
		renameSync(`${USAGE_PATH}.tmp`, USAGE_PATH);
	} catch (error) {
		console.error(
			t('[assistant] compteur de jetons : écriture impossible dans {HISTORY_DIR} ({error})', {
				HISTORY_DIR,
				error: error instanceof Error ? error.message : error
			})
		);
	}
}

/**
 * Ce que l'assistant peut faire maintenant : son modèle, son niveau, son plafond, ou pourquoi il se tait.
 * @param {number} [now]
 * @returns {{ ready: boolean, message: string, level: string, persona: string, personaPrompt: string, budget: number, used: number, week: number, month: number, year: number, name?: string, source?: any }}
 */
export function assistantState(now = Date.now()) {
	const { config } = getConfig();
	const source = providerInstances(config.providers).find((one) => one.kind === 'llm');
	const budget = Number(config.assistant?.budget ?? DEFAULT_BUDGET);
	const { day: used, week, month, year } = tokenTotals(usage(), now);
	const persona = config.assistant?.persona ?? 'normal';
	const customPrompt = config.assistant?.personaPrompt ?? '';
	const base = {
		level: levelOf(config.assistant?.level),
		persona,
		personaPrompt: customPrompt,
		budget,
		used,
		week,
		month,
		year
	};
	if (isReadOnly())
		return {
			...base,
			ready: false,
			message: t('Lecture seule (PREEMDESK_READONLY) : l’assistant est coupé.')
		};
	if (!source)
		return {
			...base,
			ready: false,
			message: t('Aucun modèle : ajoute-en un dans Réglages › API (Modèle IA).')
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
					// Pas de max_tokens (voir la source llm) : le plafond est celui du jour, assistant.budget.
					...(tools.length ? { tools, ...(last ? { tool_choice: 'none' } : {}) } : {}),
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
			t('Modèle injoignable : {error}', {
				error: mask.text(error instanceof Error ? error.message : String(error))
			})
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
		throw new AssistantError(
			mask.text(t('Le modèle répond {status}{detail}', { status: response.status, detail }))
		);
	}
	if (read.refused) throw new AssistantError(read.refused);
	return read;
}

/**
 * Un seul appel, sans outils ni conversation : le commentaire du bilan du mois. Les données partent par le masque
 * du niveau de l'assistant, et les jetons comptent dans son plafond.
 * @param {string} prompt La consigne.
 * @param {string} text Les données.
 * @param {number} [now]
 * @returns {Promise<string>}
 */
export async function askOnce(prompt, text, now = Date.now()) {
	const state = assistantState(now);
	if (!state.ready) throw new AssistantError(state.message);
	if (state.used >= state.budget) throw new AssistantError(t('Plafond du jour atteint.'));
	const mask = maskFor(state.level);
	const tone = personaPrompt(state.persona, state.personaPrompt);
	const system = tone ? `${prompt}\n${tone}` : prompt;
	const { message, tokens } = await callModel(
		state.source,
		[
			{ role: 'system', content: system },
			{ role: 'user', content: mask.text(text) }
		],
		[],
		true,
		mask
	);
	spend(now, Number.isFinite(tokens) ? tokens : Math.ceil(text.length / 4));
	return mask.restore(nextStep(message).text).trim();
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
	let used = state.used;

	for (const [key, old] of conversations())
		if (old.last < now - IDLE_MS) conversations().delete(key);
	let key = id ?? '';
	let conversation = conversations().get(key);
	const format = state.source.format ?? 'openai';
	const personaKey = `${state.persona}:${state.personaPrompt}`;
	// Le niveau, le format ou le caractère a changé : la conversation repart avec la nouvelle consigne.
	if (
		!conversation ||
		conversation.level !== state.level ||
		conversation.format !== format ||
		conversation.persona !== personaKey
	) {
		key = id ?? randomUUID();
		const mask = maskFor(state.level);
		const box = captureIn(text);
		const incident = box ? incidentOf(box) : null;
		// Le journal, rappelé par le masque de cette conversation : ses pseudonymes, jamais de secret.
		const recall = mask.text(
			journalPrompt(withOutcomes(recallFor(readJournal(), text, incident?.key)))
		);
		conversation = {
			level: state.level,
			format,
			persona: personaKey,
			mask,
			messages: [
				{
					role: 'system',
					content: [systemPrompt(new Date(now), state.persona, state.personaPrompt), recall]
						.filter(Boolean)
						.join('\n\n')
				}
			],
			last: now,
			// Un pont garde sa clé d'une conversation à l'autre (/new) : le journal a la sienne.
			journal: randomUUID(),
			// La panne dont elle parle : sa ligne du journal dira ensuite si elle a cessé, puis si elle est revenue.
			incident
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
	const named = conversation.incident ? null : captureIn(text);
	if (named) conversation.incident = incidentOf(named);
	conversation.messages.push({ role: 'user', content: mask.text(text) });
	conversation.messages = trimMessages(conversation.messages);
	const tools = toolsFor(catalog(level));

	for (let turn = 0; turn < MAX_TURNS; turn++) {
		if (used >= state.budget)
			throw new AssistantError(
				t(
					'Plafond du jour atteint ({tokens} jetons) : l’assistant reprend demain, ou monte assistant.budget.',
					{ tokens: state.budget.toLocaleString(locale()) }
				)
			);
		const last = turn === MAX_TURNS - 1;
		const { message, tokens } = await callModel(
			state.source,
			conversation.messages,
			tools,
			last,
			mask
		);
		const spent = Number.isFinite(tokens)
			? tokens
			: Math.ceil(JSON.stringify(conversation.messages).length / 4);
		used += spent;
		spend(now, spent);
		const step = nextStep(message);
		if (!step.calls.length || last) {
			const { text: shown, line } = splitJournal(step.text);
			const reply = shown || t('Je n’ai pas trouvé de réponse : reformule ou précise la question.');
			// Sa ligne reste dans la conversation : il la réécrit au tour suivant.
			conversation.messages.push({ role: 'assistant', content: step.text || reply });
			if (line)
				noteJournal({
					id: conversation.journal,
					at: now,
					subject: mask.restore(line.subject),
					services: line.services.map(mask.restore),
					text: mask.restore(line.text),
					...(conversation.incident ? { incident: conversation.incident } : {})
				});
			return { id: key, reply: mask.restore(reply), used, budget: state.budget };
		}
		conversation.messages.push({
			role: 'assistant',
			content: message.content ?? null,
			tool_calls: message.tool_calls,
			// Anthropic : sa réflexion repart telle quelle avec les lectures.
			...(message.blocks ? { blocks: message.blocks } : {})
		});
		for (const call of step.calls) {
			// Une capture lue par le modèle rattache aussi la conversation à sa panne.
			if (call.name === 'incident' && !conversation.incident && typeof call.args.id === 'string')
				conversation.incident = incidentOf(call.args.id);
			let content;
			try {
				content = JSON.stringify(await runRead(call.name, call.args, level, mask));
			} catch (error) {
				const why = error instanceof Error ? error.message : String(error);
				content = t('Erreur : {error}', {
					error: error instanceof ReadError ? why : mask.text(why)
				});
			}
			conversation.messages.push({
				role: 'tool',
				tool_call_id: call.id,
				content: content.slice(0, MAX_TOOL_CHARS)
			});
		}
	}
	throw new AssistantError(t('Trop d’allers-retours : reformule la question.'));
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
		return t('Nouvelle conversation. Pose ta question sur le homelab.');
	}
	try {
		return (await converse(key, text)).reply;
	} catch (error) {
		if (error instanceof AssistantError) return error.message;
		console.error(`[assistant] ${where} : ${error}`);
		return t('L’assistant a eu un problème : voir le journal du conteneur.');
	}
}

/** Au-delà, une réponse retenue par le service n'attend plus : elle se note comme refusée. */
const MAX_HOLD_S = 60;

/**
 * Envoie une réponse, part après part, sur Telegram ou Discord. Un 429 attend ce que le service demande, une fois.
 * Un refus arrête l'envoi et se note au journal du serveur, sans jeton, ni adresse, ni contenu.
 * @param {string} service
 * @param {string[]} parts
 * @param {(part: string) => Promise<Response>} send
 */
export async function sendParts(service, parts, send) {
	for (const part of parts) {
		const attempt = () => send(part).catch(() => null);
		let response = await attempt();
		if (response?.status === 429) {
			const body = await response.json().catch(() => null);
			// Telegram, puis Discord.
			const wait = Number(body?.parameters?.retry_after ?? body?.retry_after);
			if (wait >= 0 && wait <= MAX_HOLD_S) {
				await new Promise((resolve) => setTimeout(resolve, wait * 1000));
				response = await attempt();
			}
		}
		if (response?.ok) continue;
		console.warn(
			t('[assistant] {service} : réponse non remise ({reason})', {
				service,
				reason: response ? `HTTP ${response.status}` : t('pas de réponse du serveur')
			})
		);
		return;
	}
}
