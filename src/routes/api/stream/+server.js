import { eventLines, subscribe } from '#lib/providers/events.server.js';
import { fetchWidget } from '#lib/providers/index.server.js';
import { screenLines } from '#lib/zones.server.js';

const HEARTBEAT_MS = 25000;

/**
 * Journal en direct (SSE) : les lignes passées, puis les nouvelles à mesure. De l'extérieur, sans les
 * lignes du terminal ni des caméras (`screenLines`).
 * @type {import('./$types').RequestHandler}
 */
export async function GET({ locals }) {
	// Démarre le relevé si aucun navigateur ne l'a encore fait.
	await fetchWidget('terminal');

	const encoder = new TextEncoder();
	/** @type {() => void} */
	let stop = () => {};

	const stream = new ReadableStream({
		start(controller) {
			/** @param {string} text */
			const write = (text) => controller.enqueue(encoder.encode(text));
			/** @param {{ reset?: boolean, lines: any[] }} payload */
			const send = (payload) => write(`data: ${JSON.stringify(payload)}\n\n`);

			// À chaque connexion, le journal entier : une reconnexion ne double aucune ligne.
			send({ reset: true, lines: screenLines(eventLines(), locals.zone) });
			const unsubscribe = subscribe((lines) => {
				const shown = screenLines(lines, locals.zone);
				if (shown.length) send({ lines: shown });
			});
			const heartbeat = setInterval(() => write(': ping\n\n'), HEARTBEAT_MS);
			stop = () => {
				unsubscribe();
				clearInterval(heartbeat);
			};
		},
		cancel() {
			stop();
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-store',
			Connection: 'keep-alive'
		}
	});
}
