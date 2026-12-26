import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { ANTHROPIC_VERSION } from '#lib/assistant/anthropic.js';
import { Http, Secret, Severity } from './common.js';

/**
 * `reasoning_effort` du format OpenAI (none à high), `output_config.effort` d'Anthropic (low à max) : chaque modèle
 * n'en accepte qu'une partie (TESTER le dit).
 */
const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

/**
 * Le modèle que l'assistant de Preemdesk appelle lui-même, au format de l'API d'OpenAI (`/chat/completions`) :
 * OpenRouter, OpenAI, Gemini (son adresse compatible), Mistral, ou un modèle chez soi (Ollama, vLLM, llama.cpp,
 * LM Studio) ; ou au format d'Anthropic (`/messages`, `format: anthropic`). L'assistant prend la première source de
 * ce genre.
 * @type {import('./common.js').Source}
 */
export default {
	id: 'llm',
	name: 'Modèle IA (OpenAI ou Anthropic)',
	group: 'Outils',
	help: 'Le modèle de l’assistant : il lit Preemdesk par ses outils, en lecture seule, et répond dans la page, par Telegram ou par Discord. Ce qui part dépend de assistant.level.',
	cards: ['ai'],
	fields: [
		{
			key: 'url',
			label: 'Adresse de l’API',
			kind: 'url',
			required: true,
			placeholder: 'https://openrouter.ai/api/v1',
			help: 'Celle qui précède /chat/completions (ou /messages). Gemini : https://generativelanguage.googleapis.com/v1beta/openai ; Ollama : http://ollama:11434/v1 ; llama.cpp : http://hote:8080/v1 ; Anthropic : https://api.anthropic.com/v1.'
		},
		{
			key: 'format',
			label: 'Format de l’API',
			kind: 'select',
			placeholder: 'OpenAI',
			choices: [
				['openai', 'OpenAI'],
				['anthropic', 'Anthropic']
			],
			help: 'OpenAI : /chat/completions, que parlent la plupart des fournisseurs et des modèles chez soi. Anthropic : /messages, celle de Claude.'
		},
		{
			key: 'key',
			label: "Clé d'API",
			kind: 'secret',
			env: 'LLM_KEY',
			help: 'Vide pour un modèle chez soi qui n’en demande pas.'
		},
		{
			key: 'model',
			label: 'Modèle',
			kind: 'text',
			required: true,
			placeholder: 'gemini-2.5-flash',
			help: 'Son nom exact chez le fournisseur : google/gemini-2.5-flash chez OpenRouter, gemini-2.5-flash chez Gemini, claude-sonnet-5-5 chez Anthropic, ou en local preemdesk-assistant-3b (GGUF : hf.co/Carkhass/preemdesk-assistant-3b-GGUF:Q4_K_M). Il doit savoir appeler des outils (TESTER le vérifie).'
		},
		{
			key: 'effort',
			label: 'Effort de réflexion',
			kind: 'select',
			placeholder: 'celui du modèle',
			choices: [
				['none', 'aucun'],
				['minimal', 'minimal'],
				['low', 'faible'],
				['medium', 'moyen'],
				['high', 'élevé'],
				['xhigh', 'très élevé'],
				['max', 'maximal']
			],
			help: 'Plus d’effort : des réponses plus sûres, plus lentes et plus chères en jetons. Chaque modèle n’accepte qu’une partie de ces valeurs (Gemini 3 Pro : faible ou élevé ; Anthropic : de faible à maximal) : TESTER le dit.'
		}
	],
	schema: v.object({
		url: Http,
		format: v.optional(v.picklist(['openai', 'anthropic'])),
		key: v.optional(Secret),
		model: v.pipe(v.string(), v.nonEmpty()),
		effort: v.optional(v.picklist(EFFORTS)),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Le modèle de l’assistant, au format de l’API d’OpenAI (/chat/completions : OpenRouter, OpenAI, Gemini, Mistral, Ollama, vLLM…) ou d’Anthropic (/messages). L’assistant prend la première source de ce genre.',
		format:
			'openai (défaut) : /chat/completions ; anthropic : /messages, l’API de Claude, adresse https://api.anthropic.com/v1.',
		model: 'Le nom du modèle chez le fournisseur ; il doit savoir appeler des outils.',
		effort:
			'L’effort de réflexion du modèle : none, minimal, low, medium ou high au format OpenAI (reasoning_effort) ; low, medium, high, xhigh ou max chez Anthropic (output_config.effort) ; absent, celui du modèle. Plus haut : des réponses plus sûres, plus lentes, plus chères. Chaque modèle n’en accepte qu’une partie : TESTER le dit.'
	},
	// Un appel avec un outil : il prouve l'adresse, la clé, le nom du modèle, et qu'il sait appeler. Pas de
	// max_tokens : un modèle qui réfléchit d'abord y épuisait sa place, et ceux d'OpenAI qui raisonnent le refusent.
	// Anthropic exige max_tokens, réflexion comprise, et refuse un outil imposé sur ses modèles récents : la consigne
	// suffit.
	probe: (values) => {
		const ask = [{ role: 'user', content: 'Appelle l’outil ping, sans rien écrire.' }];
		const ping = {
			name: 'ping',
			description: 'Vérifie la connexion.',
			parameters: { type: 'object', properties: {} }
		};
		const anthropic = values.format === 'anthropic';
		return {
			url: `${String(values.url).replace(/\/+$/, '')}/${anthropic ? 'messages' : 'chat/completions'}`,
			method: 'POST',
			// Un modèle chez soi peut d'abord se charger en mémoire.
			timeoutMs: 60_000,
			headers: {
				'Content-Type': 'application/json',
				...(anthropic
					? {
							'anthropic-version': ANTHROPIC_VERSION,
							...(values.key ? { 'x-api-key': values.key } : {})
						}
					: values.key
						? { Authorization: `Bearer ${values.key}` }
						: {})
			},
			body: JSON.stringify(
				anthropic
					? {
							model: values.model,
							max_tokens: 4096,
							...(values.effort ? { output_config: { effort: values.effort } } : {}),
							messages: ask,
							tools: [
								{ name: ping.name, description: ping.description, input_schema: ping.parameters }
							]
						}
					: {
							model: values.model,
							...(values.effort ? { reasoning_effort: values.effort } : {}),
							messages: ask,
							tools: [{ type: 'function', function: ping }]
						}
			)
		};
	},
	// Un nom de modèle inconnu répond 404, un effort refusé 400 : la raison du fournisseur, coupée, vaut mieux que
	// « ce service n'est pas à cette adresse ». Gemini enveloppe parfois l'erreur dans un tableau.
	refusal: (status, body) => {
		if (status === 401 || status === 403) return null;
		try {
			const data = JSON.parse(body);
			const said = (Array.isArray(data) ? data[0] : data)?.error?.message;
			return typeof said === 'string'
				? `le modèle refuse (${status}) : ${said.slice(0, 200)}`
				: null;
		} catch {
			return null;
		}
	},
	accept: (body) => {
		try {
			const data = JSON.parse(body);
			// OpenAI : choices[0].message.tool_calls ; Anthropic : un bloc tool_use dans content.
			const message = data?.choices?.[0]?.message;
			const blocks = Array.isArray(data?.content) ? data.content : null;
			if (
				message?.tool_calls?.length ||
				blocks?.some((/** @type {any} */ block) => block?.type === 'tool_use')
			)
				return null;
			return {
				ok: false,
				message:
					message || blocks
						? t('le modèle répond, mais n’appelle pas d’outils : choisis-en un qui sait le faire')
						: t('la réponse n’est pas celle d’une API au format OpenAI ou Anthropic')
			};
		} catch {
			return { ok: false, message: t('la réponse n’est pas du JSON') };
		}
	}
};
