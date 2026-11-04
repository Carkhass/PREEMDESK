import { error, json } from '@sveltejs/kit';
import { canEditConfig } from '#lib/config/load.server.js';
import { proposeTopology } from '#lib/providers/index.server.js';

/** Ce que la détection propose d'ajouter. Elle ne lit que les API déjà configurées, et n'écrit rien. */
export async function GET() {
	if (!canEditConfig()) error(403, 'Écriture de la configuration désactivée');
	return json(await proposeTopology());
}
