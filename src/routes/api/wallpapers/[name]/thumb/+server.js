import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { checkWriteRequest, readLimitedBody } from '#lib/auth/guard.server.js';
import { readThumb, saveThumb } from '#lib/config/wallpapers.server.js';
import { MAX_THUMB_BYTES } from '#lib/theme/wallpaper.js';

/** La vignette d'un fond ajouté, pour la grille des réglages. Revalidée comme l'image elle-même. */
export function GET({ params }) {
	const thumb = readThumb(params.name);
	if (!thumb) error(404, t('Vignette introuvable'));
	return new Response(new Uint8Array(thumb.bytes), {
		headers: {
			'Content-Type': thumb.type,
			'Cache-Control': 'private, no-cache',
			'X-Content-Type-Options': 'nosniff',
			'Content-Security-Policy': "default-src 'none'"
		}
	});
}

/** Range la vignette que le navigateur a faite de l'image : petite, vérifiée avant d'être écrite. */
export async function PUT({ params, request, url }) {
	checkWriteRequest(request, url, { accept: 'image', maxBytes: MAX_THUMB_BYTES });
	const bytes = await readLimitedBody(request, MAX_THUMB_BYTES);
	if (!bytes) error(413, t('Vignette trop lourde'));
	const problem = saveThumb(params.name, bytes);
	if (problem) return json({ ok: false, message: problem }, { status: 415 });
	return json({ ok: true });
}
