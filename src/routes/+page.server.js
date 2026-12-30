import { existsSync } from 'node:fs';
import { kioskOptions } from '#lib/kiosk.js';
import { ADMIN_COOKIE, adminState } from '#lib/auth/admin-mode.server.js';
import { hasSession } from '#lib/auth/guard.server.js';
import { CONFIG } from '#lib/config/defaults.js';
import {
	canEditConfig,
	configWriteProblem,
	getConfig,
	isReadOnly,
	readAdmin
} from '#lib/config/load.server.js';
import { cardLink, galleryChoices, providerInstances } from '#lib/config/instances.js';
import { frameOrigins, refusedOrigins } from '#lib/frame.js';
import { untrustedOrigins } from '#lib/frame.server.js';
import { severityChoices } from '#lib/providers/alerts.js';
import { switchedOff } from '#lib/providers/switched-off.js';
import { availableWidgets, fetchWidgets, refreshIntervals } from '#lib/providers/index.server.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
import { DEFAULT_REPORTS } from '#lib/history/report.js';
import { placedTypes, toDesks } from '#lib/widgets/layout.js';
import { allowedIn, screenWidget } from '#lib/zones.server.js';

/** Le premier rendu n'attend pas plus une carte : un service lent coûtait son délai entier à la page. */
const FIRST_RENDER_WAIT_MS = 1000;

/** @type {import('./$types').PageServerLoad} */
export async function load({ url, locals, cookies }) {
	const { config, revision, errors } = getConfig();
	const { zone } = locals;
	const appearanceDefaults = { ...DEFAULTS, ...config.appearance };
	const appearance = parseAppearance(url.searchParams, appearanceDefaults);
	// De l'extérieur, les images des caméras restent chez soi, sauf si `zones.outside` les nomme.
	if (!allowedIn('cameras', zone)) appearance.cameras = false;
	const instances = providerInstances(config.providers);
	// Aucune source ni aucun service configuré : afficher l'accueil d'initialisation (sauf ?demo=1).
	const emptyInstance = instances.length === 0 && (config.services ?? []).length === 0;
	const demoMode = url.searchParams.get('demo') === '1' && emptyInstance;
	// En mode démo interactive (?demo=1), on charge la disposition complète de démonstration (`CONFIG`)
	// sans toucher au `preemdesk.yaml` vierge sur disque.
	const activeLayouts = demoMode ? CONFIG.layouts : config.layouts;
	const activeBookmarks = demoMode ? CONFIG.bookmarks : config.bookmarks;
	const desks = toDesks(activeLayouts, instances, activeBookmarks);

	const types = placedTypes(desks, appearance);
	const available = availableWidgets();
	const hasReal = (/** @type {string} */ type) =>
		demoMode || config === CONFIG || available.includes(type);
	// La météo de l'en-tête : seulement d'une vraie source, ou de la démo, jamais une météo factice
	// glissée au milieu de vraies données.
	const weatherAvailable = available.includes('weather') || demoMode || config === CONFIG;
	const headerWeather = appearance.headerWeather && weatherAvailable;
	const offline = new Set((url.searchParams.get('offline') ?? '').split(',').filter(Boolean));

	// Les certificats des services, vérifiés pendant que les cartes se remplissent : ceux qu'un
	// navigateur refuserait s'ouvriront dans un onglet, pas dans la page.
	const [widgets, untrusted] = await Promise.all([
		fetchWidgets(
			[
				...types,
				...(hasReal('node') ? ['node'] : []),
				...(hasReal('alerts') ? ['alerts'] : []),
				...(appearance.ticker && hasReal('ticker') ? ['ticker'] : []),
				...(headerWeather ? ['weather'] : [])
			],
			offline,
			appearance.trafficRange,
			FIRST_RENDER_WAIT_MS,
			zone
		),
		untrustedOrigins(frameOrigins(config))
	]);

	// Seuls des champs choisis partent au navigateur, jamais `config.providers`.
	return {
		// D'où vient la visite : de l'extérieur, la page n'est qu'un affichage (src/lib/zones.js).
		zone,
		// Le bouton de l'assistant : un modèle déclaré, une visite locale ; le mot de passe admin ouvre le chat.
		assistant: zone === 'lan' && !isReadOnly() && instances.some((one) => one.kind === 'llm'),
		// Le mode admin de ce navigateur ; de l'extérieur, il n'existe pas.
		admin: zone === 'lan' ? adminState(cookies.get(ADMIN_COOKIE)) : null,
		title: config.title,
		brand: config.logo ?? null,
		appearance,
		appearanceDefaults,
		ambiances: config.ambiances ?? [],
		reports: config.reports ?? DEFAULT_REPORTS,
		diagnose: !!config.assistant?.diagnose,
		serviceOrder: config.serviceOrder ?? [],
		switchedOff: config.topology?.switchedOff ?? [],
		// Les sources éteintes exprès, ou avec leur tuile : leurs cartes ne sont pas en panne (vue en étiquettes).
		offSources: switchedOff(
			config.topology?.switchedOff ?? [],
			instances,
			(config.services ?? []).flatMap((/** @type {any} */ group) => group.items ?? [])
		).sources,
		layouts: {
			desks,
			mobile: activeLayouts.mobile?.widgets ?? [],
			header: activeLayouts.header ?? null
		},
		// Écran dédié (`?kiosk=1`) : ni en-tête ni bandeau, le plateau prend tout l'écran.
		kiosk: url.searchParams.get('kiosk') === '1',
		// Rotation des desks, décalage contre le marquage, veille : par l'adresse de chaque écran.
		screenOptions: kioskOptions(url.searchParams),
		// Desk demandé par l'adresse, pour l'afficher dès le premier rendu.
		deskId: url.searchParams.get('desk'),
		edit: {
			enabled:
				canEditConfig() && zone === 'lan' && (config.auth?.edit !== 'admin' || hasSession(cookies)),
			available: availableWidgets(),
			// Le nom et le service de chaque source, pour le menu de source des cartes : rien d'autre.
			sources: instances.map(({ name, kind }) => ({ name, kind })),
			galleries: galleryChoices(config.providers),
			services: (config.services ?? []).flatMap((/** @type {any} */ group) =>
				group.items.map((/** @type {any} */ item) => ({
					name: item.name,
					severity: item.severity ?? 'warning'
				}))
			),
			providers: severityChoices(config.providers)
		},
		frameRefused: [...new Set([...refusedOrigins(config), ...untrusted])],
		// Comment cette visite est identifiée : pour « connecté : … » et la déconnexion, rien d'autre.
		auth: { via: locals.auth.via, user: locals.auth.user },
		// Ce qu'ouvre le titre de chaque carte : l'adresse de son service, jamais sa clé.
		links: Object.fromEntries(
			[...new Set(types)].flatMap((key) => {
				const link = cardLink(key, instances);
				return link ? [[key, link]] : [];
			})
		),
		widgets: Object.fromEntries(
			Object.entries(widgets).map(([key, result]) => [
				key,
				screenWidget(key.split('@')[0], result, zone)
			])
		),
		refresh: refreshIntervals(appearance.refreshRate, appearance.lightMode),
		configRevision: revision,
		configErrors: errors,
		configIsExample: config === CONFIG,
		// Aucune source ni aucun service configuré : afficher l'accueil d'initialisation (sauf ?demo=1).
		emptyInstance,
		demoMode,
		storageError: zone === 'lan' && configWriteProblem() === 'permission',
		// Premier lancement sur le LAN : pas encore de mot de passe admin, config modifiable.
		firstLaunch: zone === 'lan' && canEditConfig() && !readAdmin(),
		headerWeather,
		weatherAvailable,
		// Infos d'instance pour la section À propos : ni secret, ni adresse ; hors LAN, rien sur le serveur.
		about: {
			node: zone === 'lan' ? process.version : null,
			platform: zone === 'lan' ? `${process.platform}/${process.arch}` : null,
			docker: zone === 'lan' ? existsSync('/.dockerenv') : null,
			readOnly: isReadOnly(),
			demo: demoMode,
			uptime: zone === 'lan' ? Math.floor(process.uptime()) : null,
			sources: instances.length,
			services: (config.services ?? []).reduce(
				(/** @type {number} */ sum, /** @type {any} */ group) => sum + (group.items?.length ?? 0),
				0
			),
			desks: desks.length
		}
	};
}
