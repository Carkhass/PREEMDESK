import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { checkWriteRequest } from '#lib/auth/guard.server.js';
import {
	listWallpapers,
	readWallpaper,
	removeWallpaper,
	wallpaperBytes
} from '#lib/config/wallpapers.server.js';

/** L'image d'un fond. Revalidée à chaque chargement : un nom libéré peut resservir pour une autre. */
export function GET({ params, request }) {
	const file = readWallpaper(params.name);
	if (!file) error(404, t('Fond introuvable'));
	const headers = {
		'Cache-Control': 'private, no-cache',
		ETag: file.tag,
		'X-Content-Type-Options': 'nosniff',
		'Content-Security-Policy': "default-src 'none'"
	};
	if (request.headers.get('if-none-match') === file.tag) {
		return new Response(null, { status: 304, headers });
	}
	return new Response(new Uint8Array(wallpaperBytes(file.path)), {
		headers: { ...headers, 'Content-Type': file.type }
	});
}

/** Retire un fond ; si le YAML le désignait, il l'oublie, et la page reçoit la nouvelle révision. */
export function DELETE({ params, request, url }) {
	checkWriteRequest(request, url);
	const { removed, revision } = removeWallpaper(params.name);
	if (!removed) error(404, t('Fond introuvable'));
	return json({ ok: true, revision, wallpapers: listWallpapers() });
}
