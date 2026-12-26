import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { checkWriteRequest, readLimitedBody } from '#lib/auth/guard.server.js';
import { canEditConfig } from '#lib/config/load.server.js';
import { addWallpaper, listWallpapers } from '#lib/config/wallpapers.server.js';
import { MAX_WALLPAPER_BYTES } from '#lib/theme/wallpaper.js';

/** Les fonds rangés. Le choix, lui, reste dans le YAML (`appearance.wallpaper`). */
export function GET() {
	return json({ wallpapers: listWallpapers(), editable: canEditConfig() });
}

/**
 * Ajoute une image, envoyée telle quelle dans le corps. Son nom d'origine arrive dans `X-Filename`,
 * encodé : il ne sert qu'à en tirer un nom lisible.
 */
export async function POST({ request, url }) {
	checkWriteRequest(request, url, { accept: 'image', maxBytes: MAX_WALLPAPER_BYTES });
	const bytes = await readLimitedBody(request, MAX_WALLPAPER_BYTES);
	if (!bytes) error(413, t('Image trop lourde'));

	let original = '';
	try {
		original = decodeURIComponent(request.headers.get('x-filename') ?? '');
	} catch {
		// Nom illisible : l'image prendra un nom par défaut.
	}
	const result = addWallpaper(bytes, original);
	if (result.name === null)
		return json({ ok: false, message: result.error }, { status: result.status });
	return json({ ok: true, name: result.name, wallpapers: listWallpapers() });
}
