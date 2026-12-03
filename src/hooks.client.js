import { version } from '$app/env';
import {
	CLIENT_ERROR_PATH,
	clientReport,
	isNoise,
	MAX_REPORTS_PER_PAGE
} from '#lib/client-error.js';

let sent = 0;

/** Envoie l'erreur au journal du conteneur ; un échec ne fait rien de plus. @param {unknown} error */
function report(error) {
	if (sent >= MAX_REPORTS_PER_PAGE || isNoise(error)) return;
	sent += 1;
	fetch(CLIENT_ERROR_PATH, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(clientReport(error, version, location)),
		keepalive: true
	}).catch(() => {});
}

/**
 * Ce que SvelteKit attrape : la page « 500 Internal Error » d'un changement de desk.
 * @param {{ kind: string, error: unknown }} caught
 */
export function handleError({ kind, error }) {
	// `unknown` : une erreur de notre code. Une 404 ou un `error()` voulu n'ont rien à apprendre au journal.
	if (kind === 'unknown') report(error);
}

// Le reste : une erreur dans un effet, une promesse rejetée sans personne pour l'attraper. Les scripts
// d'autres origines (une page ouverte dans le navigateur intégré) ne comptent pas.
addEventListener('error', (event) => {
	if (!event.filename || event.filename.startsWith(location.origin)) {
		report(event.error ?? event.message);
	}
});
addEventListener('unhandledrejection', (event) => report(event.reason));
