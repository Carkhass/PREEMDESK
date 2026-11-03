import { CONFIG } from '#lib/config/defaults.js';
import { getConfig } from '#lib/config/load.server.js';
import { fetchWidgets, refreshIntervals } from '#lib/providers/index.server.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
import { gridColumns, resolveLayout, toLayout } from '#lib/widgets/layout.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ url }) {
	const { config, revision, errors } = getConfig();
	const appearanceDefaults = { ...DEFAULTS, ...config.appearance };
	const appearance = parseAppearance(url.searchParams, appearanceDefaults);
	const layout = toLayout(config);
	const columns = resolveLayout(layout, appearance);
	const types = columns.flatMap((c) => [...c.main, ...c.bottom].map((slot) => slot.type));
	const offline = new Set((url.searchParams.get('offline') ?? '').split(',').filter(Boolean));

	// Seuls des champs choisis partent au navigateur, jamais `config.providers`.
	return {
		title: config.title,
		brand: config.logo ?? null,
		appearance,
		appearanceDefaults,
		gridColumns: gridColumns(layout.columns),
		columns,
		widgets: await fetchWidgets(
			[...types, 'node', 'ticker', 'alerts'],
			offline,
			appearance.trafficRange
		),
		refresh: refreshIntervals(),
		configRevision: revision,
		configErrors: errors,
		configIsExample: config === CONFIG
	};
}
