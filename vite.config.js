import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

/**
 * En développement, les WebSockets du terminal et du direct des caméras passent par le serveur de Vite : SvelteKit n'en sert pas
 * (voir server.js pour la production). Les autres demandes, dont le rechargement à chaud, restent à Vite.
 * @type {import('vite').Plugin}
 */
const terminalSocket = {
	name: 'preemdesk-terminal-socket',
	configureServer(server) {
		server.httpServer?.on('upgrade', (request, socket, head) => {
			const url = request.url ?? '';
			if (!url.startsWith('/api/terminal/socket') && !/^\/api\/cameras\/[^/]+\/mse/.test(url))
				return;
			// Posée par le hook `init`, au premier chargement d'une page.
			const upgrade = /** @type {any} */ (globalThis).__preemdeskUpgrade;
			if (!upgrade?.(request, socket, head)) socket.destroy();
		});
	}
};

export default defineConfig(({ command }) => ({
	// Port dédié : un autre projet servi sur le même port laisserait son service worker répondre ici.
	server: { port: 5183, strictPort: true },
	// Preemdesk lit `.env` lui-même ; Vite, qui le surveillait, redémarrait et rechargeait la page à chaque écriture
	// (un jeton tout juste créé disparaissait avant d'être copié).
	envDir: false,
	plugins: [
		terminalSocket,
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Mode runes pour le projet, pas pour les bibliothèques.
				runes: ({ filename }) => (filename.includes('node_modules') ? undefined : true)
			},
			adapter: adapter(),
			// La CSP des pages (src/lib/csp.js la complète, PREEMDESK_CSP=off la retire). Un nonce pour les
			// scripts ; les styles en ligne restent permis : Svelte pose des style="--x:…" partout, et
			// 'unsafe-inline' n'a d'effet que sans nonce dans style-src, ce que SvelteKit respecte.
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					// Svelte rend `onerror="this.__e=event"` sur une image qui écoute ses erreurs (affiche de
					// Lecture), pour les rejouer à l'hydratation : ce seul attribut, par son empreinte.
					'script-src': [
						'self',
						'unsafe-hashes',
						'sha256-7dQwUgLau1NFCCGjfn9FsYptB6ZtWxJin6VohGIu20I='
					],
					// En dev, Vite guette le retour de son serveur depuis un worker `blob:` : sans lui, la page garde
					// l'ancien code après une coupure.
					...(command === 'serve' ? { 'worker-src': ['self', 'blob:'] } : {}),
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					'font-src': ['self', 'data:'],
					// Le vrai direct des caméras : une vidéo que le navigateur assemble lui-même (MediaSource).
					'media-src': ['self', 'blob:'],
					'connect-src': ['self'],
					// Le navigateur intégré ouvre n'importe quelle adresse tapée dans son champ.
					'frame-src': ['self', 'http:', 'https:'],
					'frame-ancestors': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self']
				}
			}
		})
	]
}));
