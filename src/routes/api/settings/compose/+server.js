import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { readLimitedBody, requireSession } from '#lib/auth/guard.server.js';
import { composeImport } from '#lib/config/compose.js';
import { getConfig, importContext, saveHomepageImport } from '#lib/config/load.server.js';

const MAX_BODY_BYTES = 512 * 1024;

/**
 * Import depuis `docker-compose.yml`.
 * Sans `apply`, renvoie le plan détecté (services, sources prêtes sans secret, API nécessitant une clé).
 * Avec `apply`, n'écrit que les groupes/services et sources sélectionnés dans `preemdesk.yaml`.
 */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const bytes = await readLimitedBody(request, MAX_BODY_BYTES);
	if (!bytes) error(413, t('Fichier trop gros'));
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
	if (typeof body?.compose !== 'string' || !body.compose.trim()) {
		error(400, t('Colle ou charge un fichier docker-compose.yml'));
	}

	let plan;
	try {
		plan = composeImport(body.compose, importContext(), { hostBase: body.hostBase });
	} catch (problem) {
		const line = /** @type {any} */ (problem)?.linePos?.[0]?.line;
		error(
			400,
			line
				? t('{file} illisible (ligne {line})', { file: 'docker-compose.yml', line })
				: t('{file} illisible', { file: 'docker-compose.yml' })
		);
	}

	const summary = {
		services: plan.services,
		sources: plan.sources.map(({ id, kind, from, url: sourceUrl }) => ({
			id,
			kind,
			from,
			url: sourceUrl ?? null
		})),
		apiHints: plan.apiHints,
		notes: plan.notes
	};
	if (body.apply !== true) return json({ ok: true, plan: summary });

	const chosenServices = Array.isArray(body.selectedServices)
		? new Set(body.selectedServices.map((/** @type {any} */ s) => String(s)))
		: null;
	const chosenSources = Array.isArray(body.selectedSources)
		? new Set(body.selectedSources.map((/** @type {any} */ s) => String(s)))
		: null;

	const filtered = {
		services: plan.services
			.map((group) => ({
				group: group.group,
				items: chosenServices
					? group.items.filter((item) => chosenServices.has(String(item.name)))
					: group.items
			}))
			.filter((group) => group.items.length),
		sources: chosenSources
			? plan.sources.filter((source) => chosenSources.has(source.id))
			: plan.sources,
		bookmarks: [],
		notes: plan.notes
	};

	const { failed, revision } = saveHomepageImport(filtered);
	return json({ ok: !failed.length, plan: summary, failed, revision });
}
