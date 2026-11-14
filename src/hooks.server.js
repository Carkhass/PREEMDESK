import { startHistory } from '#lib/providers/index.server.js';

/**
 * Au démarrage du serveur : le relevé de fond des historiques commence tout de suite, sans attendre
 * qu'un navigateur ouvre le tableau de bord. Une config illisible ne doit pas empêcher le démarrage.
 * @type {import('@sveltejs/kit/hooks').ServerInit}
 */
export async function init() {
	try {
		startHistory();
	} catch (error) {
		console.error(
			`[preemdesk] historique : ${error instanceof Error ? error.message : String(error)}`
		);
	}
}
