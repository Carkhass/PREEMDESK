import { statSync } from 'node:fs';
import { CUSTOM_CSS_PATH, getConfig } from '#lib/config/load.server.js';

/**
 * La date de `custom.css`, s'il existe : la page le charge à cette adresse, nouvelle à chaque version. Et la langue
 * de l'instance, que le navigateur pose avant d'afficher quoi que ce soit.
 */
export function load() {
	const locale = getConfig().config.locale;
	try {
		return { customCss: Math.round(statSync(CUSTOM_CSS_PATH).mtimeMs), locale };
	} catch {
		return { customCss: null, locale };
	}
}
