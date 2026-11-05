import { hasSession } from '#lib/auth/guard.server.js';
import { canEditConfig, getConfig, readPassword, readSettings } from '#lib/config/load.server.js';
import { appliedAppearance, DEFAULTS } from '#lib/theme/appearance.js';

/**
 * La page ne reçoit les sources qu'une session ouverte, et jamais la valeur d'un secret.
 */
export function load({ cookies, setHeaders }) {
	setHeaders({ 'cache-control': 'no-store' });
	const { config } = getConfig();
	const base = {
		title: config.title,
		appearance: appliedAppearance({ ...DEFAULTS, ...config.appearance })
	};
	if (!canEditConfig()) return { ...base, state: /** @type {const} */ ('readonly') };
	if (!readPassword()) return { ...base, state: /** @type {const} */ ('unset') };
	if (!hasSession(cookies)) return { ...base, state: /** @type {const} */ ('login') };
	return { ...base, state: /** @type {const} */ ('open'), ...readSettings() };
}
