import { CONFIG } from '#lib/config/defaults.js';
import { canEditConfig, getConfig } from '#lib/config/load.server.js';
import { cardLink, providerInstances } from '#lib/config/instances.js';
import { refusedOrigins } from '#lib/frame.js';
import { severityOf } from '#lib/providers/alerts.js';
import { availableWidgets, fetchWidgets, refreshIntervals } from '#lib/providers/index.server.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
import { placedTypes, toDesks } from '#lib/widgets/layout.js';

/** @type {import('./$types').PageServerLoad} */
export async function load({ url }) {
	const { config, revision, errors } = getConfig();
	const appearanceDefaults = { ...DEFAULTS, ...config.appearance };
	const appearance = parseAppearance(url.searchParams, appearanceDefaults);
	const desks = toDesks(config.layouts);
	const types = placedTypes(desks, appearance);
	const instances = providerInstances(config.providers);
	const offline = new Set((url.searchParams.get('offline') ?? '').split(',').filter(Boolean));

	// Seuls des champs choisis partent au navigateur, jamais `config.providers`.
	return {
		title: config.title,
		brand: config.logo ?? null,
		appearance,
		appearanceDefaults,
		serviceOrder: config.serviceOrder ?? [],
		layouts: {
			desks,
			mobile: config.layouts.mobile?.widgets ?? [],
			header: config.layouts.header ?? null
		},
		// Écran dédié (`?kiosk=1`) : ni en-tête ni bandeau, le plateau prend tout l'écran.
		kiosk: url.searchParams.get('kiosk') === '1',
		// Desk demandé par l'adresse, pour l'afficher dès le premier rendu.
		deskId: url.searchParams.get('desk'),
		edit: {
			enabled: canEditConfig(),
			available: availableWidgets(),
			// Le nom et le service de chaque source, pour le menu de source des cartes : rien d'autre.
			sources: instances.map(({ name, kind }) => ({ name, kind })),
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
				'pihole',
				'qbittorrent',
				'frigate',
				'tautulli',
				'jellyfin'
			]
				.filter((id) => config.providers?.[id])
				.map((id) => ({ id, severity: severityOf(id, config.providers) }))
		},
		frameRefused: refusedOrigins(config),
		// Ce qu'ouvre le titre de chaque carte : l'adresse de son service, jamais sa clé.
		links: Object.fromEntries(
			[...new Set(types)].flatMap((key) => {
				const link = cardLink(key, instances);
				return link ? [[key, link]] : [];
			})
		),
		widgets: await fetchWidgets(
			[...types, 'node', 'alerts', ...(appearance.ticker ? ['ticker'] : [])],
			offline,
			appearance.trafficRange
		),
		refresh: refreshIntervals(appearance.refreshRate),
		configRevision: revision,
		configErrors: errors,
		configIsExample: config === CONFIG
	};
}
