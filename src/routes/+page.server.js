import { CONFIG } from '#lib/config/defaults.js';
import { canEditConfig, getConfig } from '#lib/config/load.server.js';
import { severityOf } from '#lib/providers/alerts.js';
import { availableWidgets, fetchWidgets, refreshIntervals } from '#lib/providers/index.server.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
import { resolveLayout, toLayout } from '#lib/widgets/layout.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ url, cookies }) {
	const { config, revision, errors } = getConfig();
	const appearanceDefaults = { ...DEFAULTS, ...config.appearance };
	const appearance = parseAppearance(url.searchParams, appearanceDefaults);
	const types = [false, true].flatMap((wide) =>
		resolveLayout(toLayout(config, wide), appearance).flatMap((c) =>
			[...c.main, ...c.bottom, ...(c.band ? [c.band] : [])].map((slot) => slot.type)
		)
	);
	const offline = new Set((url.searchParams.get('offline') ?? '').split(',').filter(Boolean));

	// Seuls des champs choisis partent au navigateur, jamais `config.providers`.
	return {
		title: config.title,
		brand: config.logo ?? null,
		appearance,
		appearanceDefaults,
		layouts: {
			desktop: config.layouts.desktop,
			wide: config.layouts.wide ?? null,
			mobile: config.layouts.mobile?.widgets ?? []
		},
		// Retenu d'une visite à l'autre : le grand écran n'a pas à clignoter au chargement.
		wideHint: cookies.get('preemdesk-wide') === '1',
		edit: {
			enabled: canEditConfig(),
			available: availableWidgets(),
			services: (config.services ?? []).flatMap((/** @type {any} */ group) =>
				group.items.map((/** @type {any} */ item) => ({
					name: item.name,
					severity: item.severity ?? 'alerte'
				}))
			),
			providers: [
				'proxmox',
				'portainer',
				'cloudflare',
				'adguard',
				'qbittorrent',
				'frigate',
				'tautulli'
			]
				.filter((id) => config.providers?.[id])
				.map((id) => ({ id, severity: severityOf(id, config.providers) }))
		},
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
