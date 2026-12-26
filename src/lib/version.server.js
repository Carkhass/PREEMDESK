import { t } from '#lib/i18n/t.js';
import { readFileSync } from 'node:fs';

/** La version de `package.json`, lancé depuis le dossier de l'application (`/app` dans l'image). */
export function version() {
	try {
		return `v${JSON.parse(readFileSync('package.json', 'utf8')).version}`;
	} catch {
		return t('version inconnue');
	}
}
