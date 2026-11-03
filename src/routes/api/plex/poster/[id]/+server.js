import { error } from '@sveltejs/kit';
import { plexPoster } from '#lib/providers/index.server.js';

/** @type {import('./$types').RequestHandler} */
export async function GET({ params }) {
	const poster = await plexPoster(params.id).catch(() => null);
	if (!poster) error(404, 'Affiche indisponible');
	return new Response(new Uint8Array(poster.buffer), {
		headers: { 'Content-Type': poster.type, 'Cache-Control': 'private, max-age=300' }
	});
}
