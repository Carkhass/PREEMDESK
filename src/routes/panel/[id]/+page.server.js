import { t } from '#lib/i18n/t.js';
import { error } from '@sveltejs/kit';
import { getConfig } from '#lib/config/load.server.js';
import { createStarterPanel, panelDataKeys } from '#lib/panels.js';
import { fetchWidget } from '#lib/providers/index.server.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
import { parseDataKey } from '#lib/config/instances.js';
import { screenWidget } from '#lib/zones.server.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ params, url, locals }) {
	const { config, revision } = getConfig();
	const demo = url.searchParams.get('demo') === '1';
	const panels = /** @type {any[]} */ (config.panels ?? []);
	const panel =
		panels.find((/** @type {any} */ item) => item.id === params.id) ??
		(demo ? createStarterPanel(params.id, config.providers) : null);
	if (!panel) error(404, t('Panel introuvable'));

	const appearance = parseAppearance(url.searchParams, {
		...DEFAULTS,
		...config.appearance,
		...(panel.theme ? { theme: panel.theme } : {})
	});

	const keys = panelDataKeys(panel);
	/** @type {Record<string, { data: any, status: string }>} */
	const widgets = {};
	if (demo) {
		const mock = fetchMockWidgets(keys.map((key) => parseDataKey(key).type));
		for (const key of keys) {
			const type = parseDataKey(key).type;
			widgets[key] = mock[type] ?? { data: null, status: 'down' };
		}
	} else {
		const results = await Promise.all(
			keys.map(async (key) => {
				const { type } = parseDataKey(key);
				const res = await fetchWidget(key, new Set(), appearance.trafficRange);
				return [key, screenWidget(type, res, locals.zone)];
			})
		);
		for (const [key, res] of results)
			widgets[/** @type {string} */ (key)] = /** @type {any} */ (res);
	}

	return {
		title: config.title,
		panel,
		appearance,
		widgets,
		keys,
		revision,
		demo
	};
}
