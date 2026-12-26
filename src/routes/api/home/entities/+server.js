import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { canEditConfig } from '#lib/config/load.server.js';
import { homeCatalog } from '#lib/providers/index.server.js';

/**
 * Toutes les entités Home Assistant, pour le menu ENTITÉS d'une carte Maison : identifiant, nom, domaine.
 * Seulement là où la carte peut écrire son choix, et jamais de l'extérieur (hooks.server.js).
 */
export async function GET({ url }) {
	if (!canEditConfig()) error(403, t('Écriture de la configuration désactivée'));
	const names = (url.searchParams.get('sources') ?? '').split(',').filter(Boolean);
	try {
		return json(await homeCatalog(names));
	} catch (problem) {
		error(502, problem instanceof Error ? problem.message : t('Home Assistant injoignable'));
	}
}
