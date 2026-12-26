import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { hasSession, readLimitedBody, requireSession } from '#lib/auth/guard.server.js';
import {
	canEditConfig,
	checkRawConfig,
	getConfig,
	readRawConfig
} from '#lib/config/load.server.js';
import { MAX_RAW_BYTES } from '#lib/config/raw-edit.js';

/** Le texte part en JSON : ses retours à la ligne et guillemets s'échappent. */
const MAX_BODY_BYTES = MAX_RAW_BYTES * 2;

const RawEditSchema = v.strictObject({
	revision: v.number(),
	text: v.pipe(v.string(), v.maxLength(MAX_RAW_BYTES)),
	save: v.boolean(),
	restoredFrom: v.optional(v.pipe(v.string(), v.maxLength(300)))
});

/** Le fichier de config, pour l'éditeur. Une session est exigée, et rien ne se met en cache. */
export function GET({ cookies, setHeaders }) {
	setHeaders({ 'cache-control': 'no-store' });
	if (!canEditConfig()) error(403, t('Écriture de la configuration désactivée'));
	if (!hasSession(cookies)) error(401, t('Session expirée'));
	return json(readRawConfig());
}

/** Vérifie le texte de l'éditeur, et l'écrit si `save` est vrai et que tout est en ordre. */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies, { maxBytes: MAX_BODY_BYTES });
	const body = await readLimitedBody(request, MAX_BODY_BYTES);
	if (!body) error(413, t('Fichier trop lourd'));
	let input;
	try {
		input = JSON.parse(new TextDecoder().decode(body));
	} catch {
		error(400, t('JSON invalide'));
	}
	const parsed = v.safeParse(RawEditSchema, input);
	if (!parsed.success) error(400, t('Modification invalide'));
	const { revision, text, save, restoredFrom } = parsed.output;
	if (save && revision !== getConfig().revision) {
		error(409, t("La configuration a changé depuis son ouverture dans l'éditeur"));
	}
	const result = checkRawConfig(text, { save, restoredFrom });
	return json(
		{ ok: !result.errors.length, ...result },
		{ status: save && result.errors.length ? 422 : 200 }
	);
}
