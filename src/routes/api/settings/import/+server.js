import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { parse } from 'yaml';
import { readLimitedBody, requireSession } from '#lib/auth/guard.server.js';
import { homepageImport } from '#lib/config/homepage.js';
import { getConfig, importContext, saveHomepageImport } from '#lib/config/load.server.js';

/** Les deux fichiers de Homepage collés ensemble : largement assez, pas de quoi saturer le serveur. */
const MAX_BODY_BYTES = 512 * 1024;

/**
 * @param {unknown} text
 * @param {string} file
 */
function readYaml(text, file) {
	if (typeof text !== 'string' || !text.trim()) return undefined;
	try {
		return parse(text);
	} catch (problem) {
		const line = /** @type {any} */ (problem)?.linePos?.[0]?.line;
		error(
			400,
			line ? t('{file} illisible (ligne {line})', { file, line }) : t('{file} illisible', { file })
		);
	}
}

/**
 * Import depuis Homepage. Sans `apply`, le plan seulement : ce qui serait ajouté, sans aucune clé.
 * Avec `apply`, il s'écrit, les clés dans `.env`.
 */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const bytes = await readLimitedBody(request, MAX_BODY_BYTES);
	if (!bytes) error(413, t('Fichiers trop gros'));
	/** @type {any} */
	let body;
	try {
		body = JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		error(400, t('Modification invalide'));
	}
	if (body?.revision !== getConfig().revision) {
		error(409, t('La configuration a changé depuis le chargement de la page'));
	}
	const plan = homepageImport(
		{
			services: readYaml(body.services, 'services.yaml'),
			bookmarks: readYaml(body.bookmarks, 'bookmarks.yaml')
		},
		importContext()
	);
	const summary = {
		services: plan.services,
		bookmarks: plan.bookmarks,
		// Le navigateur voit quelles sources viendront, jamais leurs clés.
		sources: plan.sources.map(({ id, kind, from, values }) => ({
			id,
			kind,
			from,
			url: values.url ?? null
		})),
		notes: plan.notes
	};
	if (body.apply !== true) return json({ ok: true, plan: summary });
	const { failed, revision } = saveHomepageImport(plan);
	return json({ ok: !failed.length, plan: summary, failed, revision });
}
