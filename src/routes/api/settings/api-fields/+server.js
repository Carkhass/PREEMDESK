import { error, json } from '@sveltejs/kit';
import { hasSession } from '#lib/auth/guard.server.js';
import { apiFields } from '#lib/providers/index.server.js';

/**
 * L'arbre de la réponse d'une source `api`, pour choisir les champs d'une carte API. La réponse entière peut
 * contenir ce qu'on ne veut pas montrer : derrière le mot de passe admin, comme les réglages, et jamais de
 * l'extérieur (hooks.server.js ferme /api/settings).
 */
export async function GET({ url, cookies }) {
	if (!hasSession(cookies)) error(401, 'Session expirée');
	const name = url.searchParams.get('source') ?? '';
	if (!/^[\w-]{1,64}$/.test(name)) error(400, 'Source invalide');
	let tree;
	try {
		tree = await apiFields(name);
	} catch (problem) {
		error(502, problem instanceof Error ? problem.message : 'API injoignable');
	}
	if (!tree) error(404, 'Aucune source API à ce nom');
	return json(tree);
}
