import { t } from '#lib/i18n/t.js';

/**
 * Le second format de l'assistant : l'API Messages d'Anthropic (`/messages`). La conversation reste tenue au format
 * d'OpenAI ; ce module la traduit à l'aller, et traduit la réponse au retour, en gardant ses blocs (`blocks`).
 *
 * Réflexion : Anthropic lie chaque bloc de réflexion à tout ce qui le précède, et refuse un bloc dont l'historique a
 * changé. `trimMessages` coupe le début des longues conversations : seuls les blocs de la question en cours repartent,
 * ceux des questions passées sont retirés (en tête, ce que l'API permet).
 */

export const ANTHROPIC_VERSION = '2026-10-21';
/** Le format exige un plafond par réponse, réflexion comprise ; le plafond du jour reste `assistant.budget`. */
export const ANTHROPIC_MAX_TOKENS = 16_000;

/**
 * La requête d'un appel.
 * @param {{ url: string, key?: string, model: string, effort?: string }} source
 * @param {any[]} messages La conversation, au format d'OpenAI, le message système d'abord.
 * @param {{ function: { name: string, description: string, parameters: object } }[]} tools `toolsFor`.
 * @param {boolean} last Le dernier tour : plus d'outils, une réponse.
 */
export function anthropicRequest(source, messages, tools, last) {
	const question = messages.findLastIndex((message) => message.role === 'user');
	/** @type {any[]} */
	const sent = [];
	messages.slice(1).forEach((message, n) => {
		if (message.role === 'tool') {
			const result = {
				type: 'tool_result',
				tool_use_id: message.tool_call_id,
				content: message.content
			};
			// Toutes les lectures d'un tour dans le même message.
			const previous = sent.at(-1);
			if (previous?.role === 'user' && Array.isArray(previous.content))
				previous.content.push(result);
			else sent.push({ role: 'user', content: [result] });
		} else if (message.role === 'assistant') {
			const blocks =
				n + 1 > question && message.blocks
					? message.blocks
					: [
							...(message.content ? [{ type: 'text', text: message.content }] : []),
							...(message.tool_calls ?? []).map((/** @type {any} */ call) => ({
								type: 'tool_use',
								id: call.id,
								name: call.function.name,
								input: parseInput(call.function.arguments)
							}))
						];
			sent.push({ role: 'assistant', content: blocks });
		} else sent.push({ role: 'user', content: message.content });
	});
	return {
		url: `${String(source.url).replace(/\/+$/, '')}/messages`,
		headers: {
			'Content-Type': 'application/json',
			'anthropic-version': ANTHROPIC_VERSION,
			...(source.key ? { 'x-api-key': source.key } : {})
		},
		body: {
			model: source.model,
			max_tokens: ANTHROPIC_MAX_TOKENS,
			system: messages[0].content,
			messages: sent,
			// Sans outils (le bilan du mois), ni la liste ni le choix.
			...(tools.length
				? {
						tools: tools.map(({ function: tool }) => ({
							name: tool.name,
							description: tool.description,
							input_schema: tool.parameters
						})),
						...(last ? { tool_choice: { type: 'none' } } : {})
					}
				: {}),
			...(source.effort ? { output_config: { effort: source.effort } } : {})
		}
	};
}

/** @param {string} text */
function parseInput(text) {
	try {
		return JSON.parse(text || '{}');
	} catch {
		return {};
	}
}

/**
 * La réponse, au format d'un message d'OpenAI (ce que lit `nextStep`), ses blocs gardés pour le tour suivant.
 * @param {any} data
 * @returns {{ message: any, tokens: number, refused: string | null } | null} `null` : ce n'est pas une réponse.
 */
export function fromAnthropic(data) {
	if (!Array.isArray(data?.content)) return null;
	const text = data.content
		.filter((/** @type {any} */ block) => block.type === 'text')
		.map((/** @type {any} */ block) => block.text)
		.join('');
	const calls = data.content
		.filter((/** @type {any} */ block) => block.type === 'tool_use')
		.map((/** @type {any} */ block) => ({
			id: block.id,
			type: 'function',
			function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) }
		}));
	const usage = data.usage ?? {};
	const tokens = [
		'input_tokens',
		'output_tokens',
		'cache_creation_input_tokens',
		'cache_read_input_tokens'
	].reduce((sum, key) => sum + (Number(usage[key]) || 0), 0);
	return {
		message: {
			content: text,
			...(calls.length ? { tool_calls: calls } : {}),
			blocks: data.content
		},
		tokens,
		refused:
			data.stop_reason === 'refusal'
				? t('Le modèle refuse de répondre{category} : reformule la question.', {
						category: data.stop_details?.category ? ` (${data.stop_details.category})` : ''
					})
				: null
	};
}
