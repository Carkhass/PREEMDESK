import { error } from '@sveltejs/kit';
import { cameraImage } from '#lib/providers/index.server.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params }) {
	const image = await cameraImage(params.id).catch(() => null);
	if (!image) error(404, 'Caméra indisponible');
	return new Response(new Uint8Array(image), {
		headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' }
	});
}
