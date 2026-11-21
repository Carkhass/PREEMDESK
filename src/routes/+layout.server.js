import { statSync } from 'node:fs';
import { CUSTOM_CSS_PATH } from '#lib/config/load.server.js';

/** La date de `custom.css`, s'il existe : la page le charge à cette adresse, nouvelle à chaque version. */
export function load() {
	try {
		return { customCss: Math.round(statSync(CUSTOM_CSS_PATH).mtimeMs) };
	} catch {
		return { customCss: null };
	}
}
