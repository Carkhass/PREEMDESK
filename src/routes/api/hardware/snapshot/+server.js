import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { hardwareCameraStream, hardwareSnapshot } from '#lib/providers/hardware.server.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ url, request }) {
	const kind = url.searchParams.get('kind');
	const source = url.searchParams.get('source');
	if ((kind !== 'printer3d' && kind !== 'kvm') || !source) {
		error(400, t('Paramètres invalides'));
	}
	if (url.searchParams.get('stream') === '1') {
		const stream = hardwareCameraStream(kind, source, request.signal);
		if (!stream) error(404, t('Aperçu indisponible'));
		return new Response(stream.body, {
			headers: { 'Content-Type': stream.contentType, 'Cache-Control': 'no-store' }
		});
	}
	const shot = await hardwareSnapshot(kind, source).catch(() => null);
	if (!shot) error(404, t('Aperçu indisponible'));
	return new Response(new Uint8Array(shot.bytes), {
		headers: { 'Content-Type': shot.contentType, 'Cache-Control': 'no-store' }
	});
}
