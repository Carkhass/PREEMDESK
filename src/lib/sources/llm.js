import * as v from 'valibot';
import { Http, Secret, Severity } from './common.js';

/** `reasoning_effort` du format OpenAI : chaque modèle n'en accepte qu'une partie (TESTER le dit). */
const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high'];

/**
 * Le modèle que l'assistant de Preemdesk appelle lui-même, au format de l'API d'OpenAI (`/chat/completions`) :
 * OpenRouter, OpenAI, Gemini (son adresse compatible), Mistral, ou un modèle chez soi (Ollama, vLLM, llama.cpp,
 * LM Studio). L'assistant prend la première source de ce genre.
 * @type {import('./common.js').Source}
 */
export default {
	id: 'llm',
	name: 'Modèle IA (format OpenAI)',
	group: 'Outils',
	help: 'Le modèle de l’assistant : il lit Preemdesk par ses outils, en lecture seule, et répond dans la page, par Telegram ou par Discord. Ce qui part dépend de assistant.level.',
	fields: [
		{
			key: 'url',
			label: 'Adresse de l’API',
			kind: 'url',
			required: true,
			placeholder: 'https://openrouter.ai/api/v1',
			help: 'Celle qui précède /chat/completions. Gemini : https://generativelanguage.googleapis.com/v1beta/openai ; Ollama : http://ollama:11434/v1.'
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
			help: 'Son nom exact chez le fournisseur : google/gemini-2.5-flash chez OpenRouter, gemini-2.5-flash chez Gemini, sans préfixe. Il doit savoir appeler des outils (TESTER le vérifie).'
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
				['high', 'élevé']
			],
			help: 'Plus d’effort : des réponses plus sûres, plus lentes et plus chères en jetons. Chaque modèle n’accepte qu’une partie de ces valeurs (Gemini 3 Pro : faible ou élevé) : TESTER le dit.'
		}
	],
	schema: v.object({
		url: Http,
		key: v.optional(Secret),
		model: v.pipe(v.string(), v.nonEmpty()),
		effort: v.optional(v.picklist(EFFORTS)),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Le modèle de l’assistant, au format de l’API d’OpenAI (/chat/completions) : OpenRouter, OpenAI, Gemini, Mistral, Ollama, vLLM… L’assistant prend la première source de ce genre.',
		model: 'Le nom du modèle chez le fournisseur ; il doit savoir appeler des outils.',
		effort:
			'L’effort de réflexion du modèle (reasoning_effort) : none, minimal, low, medium ou high ; absent, celui du modèle. Plus haut : des réponses plus sûres, plus lentes, plus chères. Chaque modèle n’en accepte qu’une partie : TESTER le dit.'
	},
	// Un appel avec un outil : il prouve l'adresse, la clé, le nom du modèle, et qu'il sait appeler. Pas de
	// max_tokens : un modèle qui réfléchit d'abord y épuisait sa place, et ceux d'OpenAI qui raisonnent le refusent.
	probe: (values) => ({
		url: `${String(values.url).replace(/\/+$/, '')}/chat/completions`,
		method: 'POST',
		// Un modèle chez soi peut d'abord se charger en mémoire.
		timeoutMs: 60_000,
		headers: {
			'Content-Type': 'application/json',
			...(values.key ? { Authorization: `Bearer ${values.key}` } : {})
		},
		body: JSON.stringify({
			model: values.model,
			...(values.effort ? { reasoning_effort: values.effort } : {}),
			messages: [{ role: 'user', content: 'Appelle l’outil ping, sans rien écrire.' }],
			tools: [
				{
					type: 'function',
					function: {
						name: 'ping',
						description: 'Vérifie la connexion.',
						parameters: { type: 'object', properties: {} }
					}
				}
			]
		})
	}),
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
			const message = JSON.parse(body)?.choices?.[0]?.message;
			if (message?.tool_calls?.length) return null;
			return {
				ok: false,
				message: message
					? 'le modèle répond, mais n’appelle pas d’outils : choisis-en un qui sait le faire'
					: 'la réponse n’est pas celle d’une API au format OpenAI'
			};
		} catch {
			return { ok: false, message: 'la réponse n’est pas du JSON' };
		}
	}
};
