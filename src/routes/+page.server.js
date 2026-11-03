import { CONFIG } from '#lib/config/defaults.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { parseAppearance } from '#lib/theme/appearance.js';
import { resolveLayout } from '#lib/widgets/layout.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ url }) {
	const appearance = parseAppearance(url.searchParams);
	const layout = CONFIG.layouts.desktop;
	const columns = resolveLayout(layout, appearance);
	const types = columns.flatMap((c) => [...c.main, ...c.bottom].map((slot) => slot.type));
	const offline = new Set((url.searchParams.get('offline') ?? '').split(',').filter(Boolean));

	return {
		title: CONFIG.title,
		appearance,
		gridColumns: layout.columns.join(' '),
		columns,
		widgets: fetchMockWidgets([...types, 'node', 'ticker'], offline)
	};
}
