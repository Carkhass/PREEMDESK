/**
 * La CSP des pages. SvelteKit l'écrit (`csp` dans vite.config.js), avec un nonce pour ses scripts ;
 * chaque réponse y ajoute ce que la config et la requête seules connaissent.
 */

/** Ce qui reste sans CSP complète : la page ne s'affiche que dans son propre cadre. */
export const FRAME_ONLY = "frame-ancestors 'self'";

/**
 * Ajoute des sources à une directive d'une CSP, si elle y est.
 * @param {string} policy
 * @param {string} name
 * @param {string[]} sources
 */
function extend(policy, name, sources) {
	if (!sources.length) return policy;
	return policy
		.split(';')
		.map((part) => {
			const [directive] = part.trim().split(/\s+/);
			return directive === name ? `${part.trimEnd()} ${sources.join(' ')}` : part;
		})
		.join(';');
}

/**
 * La CSP d'une page, complétée :
 * - le WebSocket du terminal, nommé en clair (`'self'` ne couvre pas `wss:` sur les Safari d'avant 15.4) ;
 * - l'origine de `logo`, seule image que la config peut chercher ailleurs.
 * @param {string} policy
 * @param {{ host: string, logo?: string | null }} page
 */
export function completeCsp(policy, { host, logo }) {
	let result = extend(policy, 'connect-src', host ? [`ws://${host}`, `wss://${host}`] : []);
	if (logo && /^https?:\/\//i.test(logo)) {
		try {
			result = extend(result, 'img-src', [new URL(logo).origin]);
		} catch {
			// Une adresse illisible ne s'affichera pas, avec ou sans CSP.
		}
	}
	return result;
}
