import { startHistory } from '#lib/providers/index.server.js';
import { handleUpgrade } from '#lib/terminal/socket.server.js';

/**
 * Au démarrage du serveur : le relevé de fond des historiques commence tout de suite, sans attendre
 * qu'un navigateur ouvre le tableau de bord. Une config illisible ne doit pas empêcher le démarrage.
 *
 * Le terminal parle par WebSocket, que SvelteKit ne sert pas : le serveur HTTP (`server.js`, ou le
 * plugin de `vite.config.js` en développement) trouve sa porte d'entrée sur `globalThis`.
 * @type {import('@sveltejs/kit/hooks').ServerInit}
 */
export async function init() {
	/** @type {any} */ (globalThis).__preemdeskUpgrade = handleUpgrade;
	try {
		startHistory();
	} catch (error) {
		console.error(
			`[preemdesk] historique : ${error instanceof Error ? error.message : String(error)}`
		);
	}
}
