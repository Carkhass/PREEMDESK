import { redirect } from '@sveltejs/kit';
import { returnPath } from '#lib/auth/page-auth.js';
import { getConfig, readAuthPassword } from '#lib/config/load.server.js';
import { appliedAppearance, DEFAULTS } from '#lib/theme/appearance.js';

/**
 * L'écran de verrouillage. Déjà identifié (ou rien à demander), il renvoie là d'où l'on venait. Il ne
 * dit de la config que son titre et son apparence.
 */
export function load({ url, locals, setHeaders }) {
	setHeaders({ 'cache-control': 'no-store' });
	const to = returnPath(url.searchParams.get('to'));
	if (locals.auth.ok) redirect(303, to);
	const { config } = getConfig();
	return {
		to,
		title: config.title,
		appearance: appliedAppearance({ ...DEFAULTS, ...config.appearance }),
		// Sans mot de passe de page, seul le proxy d'authentification peut ouvrir : on le dit.
		password: !!readAuthPassword()
	};
}
