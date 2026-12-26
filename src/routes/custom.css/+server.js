import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { readFileSync } from 'node:fs';
import { CUSTOM_CSS_PATH } from '#lib/config/load.server.js';

/** Les styles de l'utilisateur (`config/custom.css`), servis tels quels : seulement du CSS, d'ici. */
export function GET() {
	let text;
	try {
		text = readFileSync(CUSTOM_CSS_PATH, 'utf8');
	} catch {
		error(404, t('Pas de custom.css'));
	}
	// L'adresse porte la date du fichier (`?v=`) : une nouvelle version a une nouvelle adresse.
	return new Response(text, {
		headers: {
			'content-type': 'text/css; charset=utf-8',
			'cache-control': 'private, max-age=31536000'
		}
	});
}
