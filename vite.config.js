import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

/**
 * En développement, le WebSocket du terminal passe par le serveur de Vite : SvelteKit n'en sert pas
 * (voir server.js pour la production). Les autres demandes, dont le rechargement à chaud, restent à Vite.
 * @type {import('vite').Plugin}
 */
const terminalSocket = {
	name: 'preemdesk-terminal-socket',
	configureServer(server) {
		server.httpServer?.on('upgrade', (request, socket, head) => {
			if (!request.url?.startsWith('/api/terminal/socket')) return;
			// Posée par le hook `init`, au premier chargement d'une page.
			const upgrade = /** @type {any} */ (globalThis).__preemdeskUpgrade;
			if (!upgrade?.(request, socket, head)) socket.destroy();
		});
	}
};

export default defineConfig({
	// Port dédié : un autre projet servi sur le même port laisserait son service worker répondre ici.
	server: { port: 5183, strictPort: true },
	plugins: [
		terminalSocket,
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Mode runes pour le projet, pas pour les bibliothèques.
				runes: ({ filename }) => (filename.includes('node_modules') ? undefined : true)
			},
			adapter: adapter()
		})
	]
});
