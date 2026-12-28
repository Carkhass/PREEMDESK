import { canEditConfig, getConfig } from '#lib/config/load.server.js';
import { parseDataKey, providerInstances, sourceChoices } from '#lib/config/instances.js';
import { PANEL_TILE_TYPES, panelDataKeys } from '#lib/panels.js';
import { fetchWidget } from '#lib/providers/index.server.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
import { screenWidget } from '#lib/zones.server.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ url, locals }) {
	const { config, revision } = getConfig();
	const appearance = parseAppearance(url.searchParams, {
		...DEFAULTS,
		...config.appearance
	});
	const panels = /** @type {any[]} */ (config.panels ?? []);
	const instances = providerInstances(config.providers);

	/** Sources disponibles par type d'instrument pour le sélecteur du Studio. @type {Record<string, string[]>} */
	const choices = Object.fromEntries(
		PANEL_TILE_TYPES.filter((type) => type !== 'clock').map((type) => [
			type,
			sourceChoices(type, instances).map((choice) => choice.name)
		])
	);

	// Charge les données live des instruments déjà utilisés (et des principaux) + les données de démo pour l'aperçu.
	const liveKeys = new Set([
		'node',
		'services',
		'switch',
		'router',
		'ups',
		'storage',
		'network',
		'weather',
		'plex-now',
		'alerts',
		...panels.flatMap((/** @type {any} */ panel) => panelDataKeys(panel))
	]);

	/** @type {Record<string, { data: any, status: string }>} */
	const liveWidgets = {};
	const results = await Promise.all(
		[...liveKeys].map(async (key) => {
			const { type } = parseDataKey(key);
			try {
				const res = await fetchWidget(key, new Set(), appearance.trafficRange);
				return [key, screenWidget(type, res, locals.zone)];
			} catch {
				return [key, { data: null, status: 'down' }];
			}
		})
	);
	for (const [key, res] of results)
		liveWidgets[/** @type {string} */ (key)] = /** @type {any} */ (res);

	const mockWidgets = fetchMockWidgets(PANEL_TILE_TYPES.filter((type) => type !== 'clock'));

	return {
		title: config.title,
		appearance,
		panels,
		choices,
		// Le nom et le service de chaque source, pour le panel de départ : jamais `config.providers`, qui porte les clés.
		providers: Object.fromEntries(instances.map(({ name, kind }) => [name, { kind }])),
		liveWidgets,
		mockWidgets,
		revision,
		canEdit: locals.zone === 'lan' && canEditConfig()
	};
}
