import { hasSession } from '#lib/auth/guard.server.js';
import { announceSetup } from '#lib/auth/setup.server.js';
import { canEditConfig, getConfig, readAdmin, readSettings } from '#lib/config/load.server.js';
import { destinationLabel } from '#lib/notify/notify.js';
import { appliedAppearance, DEFAULTS } from '#lib/theme/appearance.js';

/**
 * La page ne reçoit les sources qu'une session ouverte, et jamais la valeur d'un secret.
 */
export function load({ cookies, setHeaders, locals }) {
	setHeaders({ 'cache-control': 'no-store' });
	const { config } = getConfig();
	const base = {
		title: config.title,
		appearance: appliedAppearance({ ...DEFAULTS, ...config.appearance }),
		// Comment la visite a été jugée : son adresse est celle du visiteur, rien d'autre ne sort.
		visit: locals.visit
	};
	// De l'extérieur, la page des clés reste fermée, mot de passe ou pas.
	if (locals.zone === 'outside') return { ...base, state: /** @type {const} */ ('outside') };
	if (!canEditConfig()) return { ...base, state: /** @type {const} */ ('readonly') };
	const admin = readAdmin();
	// Premier lancement : le code part au journal (s'il n'y est pas déjà), la page le demande.
	if (!admin) {
		announceSetup();
		return { ...base, state: /** @type {const} */ ('unset') };
	}
	if (!hasSession(cookies)) return { ...base, state: /** @type {const} */ ('login') };
	return {
		...base,
		state: /** @type {const} */ ('open'),
		// Posé par le conteneur : la page ne peut pas le changer, elle dit où le faire.
		adminFixed: admin.fixed,
		...readSettings(),
		// Les destinations des notifications : leur nom, leur service et leur gravité, jamais leur adresse.
		notify: (config.notify ?? []).map(
			(/** @type {any} */ destination, /** @type {number} */ index) => ({
				index,
				label: destinationLabel(destination, index),
				kind: String(destination.kind),
				min: destination.min === 'critical' ? 'critical' : 'warning'
			})
		)
	};
}
