// Le serveur de Preemdesk en production : celui d'adapter-node, plus le WebSocket du terminal, que
// SvelteKit ne sert pas. `node server.js` remplace `node build`.

// Chemin dans une variable : la vérification des types n'a pas à suivre le code généré de build/.
const entry = './build/index.js';
/** @type {{ server: import('node:http').Server }} */
const { server } = await import(entry);

server.on('upgrade', (request, socket, head) => {
	// Posée au démarrage par le hook `init` (src/hooks.server.js).
	const upgrade = /** @type {any} */ (globalThis).__preemdeskUpgrade;
	if (!upgrade?.(request, socket, head)) socket.destroy();
});
