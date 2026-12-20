import { json } from '@sveltejs/kit';
import { version } from '$app/env';
import { getConfig } from '#lib/config/load.server.js';

/**
 * Révision de la config : le navigateur recharge ses données quand elle change. Version du build : une page
 * restée ouverte sur un autre build (image mise à jour) se recharge entière, sans quoi elle garde l'ancien code.
 * Cette adresse est ouverte sans connexion : comme pour `/api/health`, la version ne va qu'au réseau local et
 * à une visite identifiée (session de page ou proxy d'authentification), pas à un inconnu de l'extérieur.
 */
export function GET({ locals }) {
	const known = locals.zone === 'lan' || locals.auth?.via != null;
	return json({ revision: getConfig().revision, ...(known && { version }) });
}
