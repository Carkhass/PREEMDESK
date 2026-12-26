import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { hasSession, readLimitedBody, requireSession } from '#lib/auth/guard.server.js';
import { MAX_NAME_LENGTH } from '#lib/config/backups.js';
import {
	deleteBackup,
	listBackups,
	readBackup,
	saveNamedBackup
} from '#lib/config/backups.server.js';
import { canEditConfig, readRawConfig } from '#lib/config/load.server.js';
import { plainSecrets } from '#lib/config/raw-edit.js';

/**
 * Les sauvegardes du YAML, derrière la session des réglages.
 * GET : la liste ; `?file=…` le texte d'une sauvegarde (`current` : la version en place) ;
 * `&download=1` en fichier à enregistrer. Un fichier où traîne une clé en clair ne sort pas.
 */
export function GET({ url, cookies, setHeaders }) {
	setHeaders({ 'cache-control': 'no-store' });
	if (!canEditConfig()) error(403, t('Écriture de la configuration désactivée'));
	if (!hasSession(cookies)) error(401, t('Session expirée'));
	const file = url.searchParams.get('file');
	if (!file) return json({ backups: listBackups() });

	const text = file === 'current' ? readRawConfig().text || null : readBackup(file);
	if (text === null) error(404, t('Sauvegarde introuvable'));
	if (plainSecrets(text).length) error(403, t('Une clé y est écrite en clair : elle ne sort pas'));
	if (url.searchParams.get('download') !== '1') return json({ text });
	const name = file === 'current' ? 'preemdesk.yaml' : `preemdesk-${file}`;
	return new Response(text, {
		headers: {
			'content-type': 'application/yaml; charset=utf-8',
			'content-disposition': `attachment; filename="${name}"`,
			'cache-control': 'no-store'
		}
	});
}

const ActionSchema = v.variant('action', [
	v.strictObject({
		action: v.literal('name'),
		name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(MAX_NAME_LENGTH))
	}),
	v.strictObject({ action: v.literal('delete'), file: v.pipe(v.string(), v.maxLength(300)) })
]);

/** Une copie nommée de la version en place, ou la suppression d'une sauvegarde. */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies, { maxBytes: 2048 });
	if (!canEditConfig()) error(403, t('Écriture de la configuration désactivée'));
	const body = await readLimitedBody(request, 2048);
	if (!body) error(413, t('Requête trop lourde'));
	let input;
	try {
		input = JSON.parse(new TextDecoder().decode(body));
	} catch {
		error(400, t('JSON invalide'));
	}
	const parsed = v.safeParse(ActionSchema, input);
	if (!parsed.success) error(400, t('Demande invalide'));
	const action = parsed.output;
	if (action.action === 'name') saveNamedBackup(action.name);
	else if (!deleteBackup(action.file)) error(404, t('Sauvegarde introuvable'));
	return json({ backups: listBackups() });
}
