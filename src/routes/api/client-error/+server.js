import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { version } from '$app/env';
import { checkOrigin, readLimitedBody } from '#lib/auth/guard.server.js';
import { clientErrorLine, MAX_REPORT_BYTES } from '#lib/client-error.js';

/** Au plus tant d'erreurs par minute dans le journal, tous navigateurs confondus. */
const PER_MINUTE = 20;
let windowStart = 0;
let count = 0;

/** Une erreur du navigateur, écrite au journal du conteneur (`docker logs`). */
export async function POST({ request, url }) {
	checkOrigin(request, url);
	if (Number(request.headers.get('content-length') ?? 0) > MAX_REPORT_BYTES) {
		error(413, t('Rapport trop lourd'));
	}
	const body = await readLimitedBody(request, MAX_REPORT_BYTES);
	if (body === null) error(413, t('Rapport trop lourd'));
	const now = Date.now();
	if (now - windowStart > 60_000) {
		windowStart = now;
		count = 0;
	}
	if (++count > PER_MINUTE) return new Response(null, { status: 204 });
	let report;
	try {
		report = JSON.parse(new TextDecoder().decode(body));
	} catch {
		error(400, t('JSON attendu'));
	}
	const line = clientErrorLine(report, version);
	if (line) console.error(line);
	return new Response(null, { status: 204 });
}
