import { t } from '#lib/i18n/t.js';
import { UPS_RANGES } from '#lib/providers/nut.js';
import { MAX_DONE_COUNT, SOURCE_NAME } from '#lib/config/instances.js';
import { LENSES, LINK_KINDS, NODE_KINDS } from '#lib/providers/graph.js';
import { DEVICE_KINDS, macOf } from '#lib/providers/devices.js';
import * as v from 'valibot';
import { Http, Severity, SeverityWord } from '#lib/sources/common.js';
import { SOURCES } from '#lib/sources/index.js';
import { CHOICES, RANGES } from '#lib/theme/appearance.js';
import { MAX_AMBIANCES, PRESET_KEYS } from '#lib/theme/presets.js';
import { darkColorMessage, HEX_COLOR, isReadableColor } from '#lib/theme/color.js';
import { isWallpaperChoice } from '#lib/theme/wallpaper.js';
import { REPORT_KINDS } from '#lib/history/report.js';
import { FIRST_DESK_ID, TAB_TYPES, WIDGET_TYPES } from '#lib/widgets/types.js';
import { CARD_FIELDS } from '#lib/widgets/fields.js';
import { REFRESH_STEPS } from '#lib/widgets/refresh.js';
import { LOGOS } from '#lib/widgets/services/logos.js';
import { LABEL_GROUPS } from '#lib/widgets/types.js';
import { LEVELS } from '#lib/assistant/reads.js';
import { hoursRange } from '#lib/kiosk.js';
import { UPTIME_DAYS, parseWhen } from '#lib/history/uptime.js';
import { MACHINE_ID, MAX_MACHINES } from '#lib/widgets/traffic/machines.js';
import { INTERFACE_ID, MAX_INTERFACES } from '#lib/widgets/speed/interfaces.js';
import { ENTITY_ID, MAX_ENTITIES } from '#lib/providers/homeassistant.js';
import { API_FORMATS, API_OPS, API_PATH, API_VIEWS } from '#lib/providers/api.js';
import { STORAGE_VIEWS } from '#lib/widgets/storage/views.js';
import { GIT_VIEWS } from '#lib/widgets/git/views.js';
import { CAMERA_EVERY } from '#lib/providers/frigate.js';
import {
	PANEL_GAUGE_STYLES,
	PANEL_ID,
	PANEL_NODE_CPU_VIEWS,
	PANEL_NODE_RAM_VIEWS,
	PANEL_TILE_TYPES,
	PANEL_TILE_VIEWS
} from '#lib/panels.js';
import { OUTSIDE_EXTRAS, parseRange } from '#lib/zones.js';

const range = (/** @type {string} */ key) =>
	v.pipe(v.number(), v.minValue(RANGES[key][0]), v.maxValue(RANGES[key][1]));
const choice = (/** @type {string} */ key) => v.picklist(CHOICES[key]);

const Appearance = v.partial(
	v.strictObject({
		theme: choice('theme'),
		background: choice('background'),
		// Anciens réglages des fonds retirés (horizon ville ou baie, style du logo) : tolérés, sans effet.
		horizon: v.optional(v.string()),
		logoStyle: v.optional(v.string()),
		wallpaper: v.pipe(
			v.string(),
			v.check(
				(name) => name === '' || isWallpaperChoice(name),
				() => t('fond inconnu : un fond livré (circuit, synthetic, mesh, city-bokeh, cybercity-bokeh) ou un fichier en minuscules, chiffres et tirets, en .jpg, .png ou .webp')
			)
		),
		cards: choice('cards'),
		cardOpacity: range('cardOpacity'),
		cardEdge: range('cardEdge'),
		cardEdgeColor: choice('cardEdgeColor'),
		cardFrame: choice('cardFrame'),
		cardTitle: choice('cardTitle'),
		scanlines: range('scanlines'),
		glowLevel: range('glowLevel'),
		scale: range('scale'),
		artifacts: range('artifacts'),
		logoGlitch: range('logoGlitch'),
		titleSeconds: range('titleSeconds'),
		badgeSeconds: range('badgeSeconds'),
		decodeMs: range('decodeMs'),
		tickerSpeed: choice('tickerSpeed'),
		cometSpeed: choice('cometSpeed'),
		trafficRange: choice('trafficRange'),
		terminalHide: v.pipe(
			v.string(),
			v.regex(/^[\p{L},]*$/u, () => t('noms de sources séparés par des virgules, sans espace'))
		),
		serviceSort: choice('serviceSort'),
		serviceSize: choice('serviceSize'),
		refreshRate: choice('refreshRate'),
		metricStyle: choice('metricStyle'),
		cpuView: choice('cpuView'),
		ramView: choice('ramView'),
		gaugeStyle: choice('gaugeStyle'),
		dotSize: choice('dotSize'),
		effects: choice('effects'),
		ticker: v.boolean(),
		lightMode: v.boolean(),
		animations: v.boolean(),
		glitches: v.boolean(),
		glow: v.boolean(),
		servicesXl: v.boolean(),
		serviceGroupBy: v.boolean(),
		serviceCompactPods: v.boolean(),
		serviceUsage: v.boolean(),
		serviceUsageBar: v.boolean(),
		serviceLogos: v.boolean(),
		frameLinks: v.boolean(),
		smallCards: v.boolean(),
		nodeStacked: v.boolean(),
		headerWeather: v.boolean(),
		accent: v.pipe(
			v.string(),
			v.regex(HEX_COLOR, () => t('une couleur #rrggbb, ex. #ff9f1c')),
			v.check(isReadableColor, darkColorMessage)
		),
		second: v.pipe(
			v.string(),
			v.check((text) => text === '' || HEX_COLOR.test(text), () => t('une couleur #rrggbb, ou vide')),
			v.check((text) => text === '' || isReadableColor(text), darkColorMessage)
		),
		showRefresh: v.boolean(),
		greeting: v.boolean(),
		greetingName: v.pipe(v.string(), v.trim(), v.maxLength(24)),
		netrunner: v.pipe(v.string(), v.trim(), v.maxLength(24)),
		webSearch: choice('webSearch'),
		cameras: v.boolean(),
		alertEcg: v.boolean(),
		alertEdges: v.boolean(),
		alertBeacon: v.boolean(),
		alertBreach: v.boolean(),
		alertSlow: v.boolean(),
		alertSound: v.boolean(),
		uiSound: v.boolean()
	})
);

/** Les rythmes du bilan : `[]` n'en envoie aucun. */
const Reports = v.pipe(v.array(v.picklist(REPORT_KINDS)), v.maxLength(REPORT_KINDS.length));

/** Les ambiances à soi du panneau : un nom, et les valeurs des clés qu'une ambiance règle. */
const Ambiances = v.pipe(
	v.array(
		v.object({
			name: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(16)),
			values: v.pick(Appearance, /** @type {any} */ (PRESET_KEYS))
		})
	),
	v.maxLength(MAX_AMBIANCES)
);

/** Une adresse ou une plage, IPv4 ou IPv6 : `192.168.1.0/24`, `fd00::/8`, `192.168.1.42`. */
const AddressRange = v.pipe(
	v.string(),
	v.check((text) => parseRange(text) !== null, () => t('attendu une adresse ou une plage, ex. 192.168.1.0/24'))
);
/** Une adresse http(s), après interpolation de `${VAR}`. */
const NotifyUrl = v.pipe(v.string(), v.regex(/^https?:\/\/\S+$/, () => t('une adresse http:// ou https://')));
const FeedName = v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(30));
const NotifyCommon = {
	min: v.optional(v.picklist(['warning', 'critical'])),
	name: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40))),
	// Rappel d'une alerte qui dure, en heures ; heures calmes, où seul le critique part.
	remind: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(168))),
	quiet: v.optional(
		v.pipe(
			v.string(),
			v.check((text) => hoursRange(text) !== null, () => t('une plage d’heures, ex. 23-7 ou 22:30-6:45'))
		)
	)
};
const NotifyDestination = v.variant('kind', [
	v.object({
		kind: v.literal('discord'),
		url: NotifyUrl,
		// Un bot à soi, pour parler à l'assistant dans le salon du webhook (src/lib/assistant/discord.server.js).
		bot: v.optional(v.pipe(v.string(), v.nonEmpty())),
		assistant: v.optional(v.boolean()),
		...NotifyCommon
	}),
	v.object({ kind: v.literal('webhook'), url: NotifyUrl, ...NotifyCommon }),
	v.object({
		kind: v.literal('ntfy'),
		url: NotifyUrl,
		token: v.optional(v.pipe(v.string(), v.nonEmpty())),
		...NotifyCommon
	}),
	v.object({
		kind: v.literal('gotify'),
		url: NotifyUrl,
		token: v.pipe(v.string(), v.nonEmpty()),
		...NotifyCommon
	}),
	v.object({
		kind: v.literal('pushover'),
		token: v.pipe(v.string(), v.nonEmpty()),
		user: v.pipe(v.string(), v.nonEmpty()),
		device: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40))),
		sound: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(30))),
		emergency: v.optional(v.boolean()),
		...NotifyCommon
	}),
	v.object({
		kind: v.literal('slack'),
		url: NotifyUrl,
		...NotifyCommon
	}),
	v.object({
		kind: v.literal('matrix'),
		url: NotifyUrl,
		room: v.pipe(
			v.string(),
			v.trim(),
			v.regex(/^![^:\s]+:[^\s]+$/, () => t('un identifiant de salon Matrix, ex. !abc123:matrix.org'))
		),
		token: v.pipe(v.string(), v.nonEmpty()),
		...NotifyCommon
	}),
	v.object({
		kind: v.literal('apprise'),
		url: NotifyUrl,
		urls: v.optional(v.pipe(v.string(), v.nonEmpty())),
		tag: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80))),
		token: v.optional(v.pipe(v.string(), v.nonEmpty())),
		...NotifyCommon
	}),
	v.object({
		kind: v.literal('telegram'),
		token: v.pipe(v.string(), v.regex(/^\d+:[\w-]+$/, () => t('un jeton de bot : 123456:ABC…'))),
		chat: v.union([v.pipe(v.string(), v.nonEmpty()), v.number()]),
		// On y parle aussi à l'assistant, en privé avec le bot (src/lib/assistant/telegram.server.js).
		assistant: v.optional(v.boolean()),
		...NotifyCommon
	})
]);

const MaintenanceWhen = v.pipe(
	v.string(),
	v.check((text) => parseWhen(text) !== null, () => t('une date et une heure : 2026-11-30 02:00'))
);
const Maintenance = v.pipe(
	v.object({
		name: v.optional(v.pipe(v.string(), v.nonEmpty(), v.maxLength(80))),
		services: v.optional(
			v.pipe(v.array(v.pipe(v.string(), v.nonEmpty(), v.maxLength(120))), v.maxLength(200))
		),
		from: v.optional(MaintenanceWhen),
		to: v.optional(MaintenanceWhen),
		days: v.optional(
			v.pipe(
				v.array(v.picklist(UPTIME_DAYS, () => t('un jour : mon, tue, wed, thu, fri, sat ou sun'))),
				v.maxLength(7)
			)
		),
		hours: v.optional(
			v.pipe(
				v.string(),
				v.check((text) => hoursRange(text) !== null, () => t('des heures : 3-5, 23:30-1'))
			)
		)
	}),
	v.check(
		(window) => !!(window.from || window.to || window.days || window.hours),
		() => t('une plage (from, to) ou un créneau (days, hours)')
	)
);

const Service = v.object({
	name: v.pipe(v.string(), v.nonEmpty()),
	mono: v.optional(v.string()),
	// Le logo, quand le nom et l'adresse ne suffisent pas à le trouver.
	icon: v.optional(v.picklist(Object.keys(LOGOS), () => t('un logo connu, ex. sonarr'))),
	href: Http,
	meta: v.optional(v.string()),
	// `false` : pas de surveillance. Par défaut, c'est `href` qui est testé.
	ping: v.optional(v.union([Http, v.literal(false)])),
	// `false` : ce service s'ouvre toujours dans un onglet, jamais dans la page.
	frame: v.optional(v.boolean()),
	metric: v.optional(v.string()),
	severity: Severity,
	// Ce qui fait tourner ce service, quand le nom et l'adresse ne suffisent pas à le trouver.
	container: v.optional(v.string()),
	guest: v.optional(v.union([v.string(), v.number()]))
});

const DeskId = v.pipe(
	v.string(),
	v.regex(/^[a-z0-9-]{1,32}$/, () => t('minuscules, chiffres et tirets, 32 caractères au plus'))
);
const DeskName = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(24));
const TabList = v.pipe(v.array(v.picklist(TAB_TYPES)), v.minLength(1));

/** Une position ou une taille sur le plateau, en cases. */
const Cell = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(400));
const Cells = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(400));

const Mac = v.pipe(
	v.string(),
	v.check((mac) => macOf(mac) !== null, () => t('une adresse MAC, comme aa:bb:cc:dd:ee:ff'))
);

/** Le plateau d'une disposition : sa taille en cases quand elle a été réglée. */
const Plateau = v.object({
	cols: Cells,
	rows: Cells,
	// Les anciennes colonnes repères : lues sans erreur, plus utilisées, retirées au prochain enregistrement.
	guides: v.optional(v.pipe(v.array(Cells), v.maxLength(4)))
});

/** Une place dans l'en-tête : la part de sa largeur où commence la chaîne, de 0 à 1. */
const HeaderPlace = v.pipe(v.number(), v.minValue(0), v.maxValue(1));
const HeaderPlaces = v.object({
	// Le bord de l'écran où se pose l'en-tête ; en haut par défaut.
	side: v.optional(v.picklist(['top', 'bottom'])),
	logo: v.optional(v.nullable(HeaderPlace)),
	desks: v.optional(v.nullable(HeaderPlace)),
	tools: v.optional(v.nullable(HeaderPlace)),
	clock: v.optional(v.nullable(HeaderPlace))
});

const Widget = v.pipe(
	v.object({
		type: v.picklist(WIDGET_TYPES),
		// Disposition en colonnes : la colonne de la carte, à partir de 1.
		col: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
		// Disposition en plateau : le rectangle de cases de la carte.
		x: v.optional(Cell),
		y: v.optional(Cell),
		w: v.optional(Cells),
		h: v.optional(Cells),
		// Verrouillée en mode édition : ni déplacée, ni redimensionnée, ni poussée par ses voisines.
		locked: v.optional(v.boolean()),
		row: v.optional(v.literal('bottom')),
		// Largeur en colonnes : au-delà de 1, la carte passe en bas du tableau.
		span: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
		// Part de hauteur d'une carte extensible.
		grow: v.optional(v.pipe(v.number(), v.minValue(1))),
		// Hauteur en cases de la grille d'édition ; sans elle, la carte suit son contenu.
		height: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
		// À côté de la carte précédente, sur la même rangée.
		beside: v.optional(v.boolean()),
		// Identité d'une carte qui peut se répéter, comme une carte à onglets.
		id: v.optional(DeskId),
		// Carte à onglets : les widgets qu'elle contient, dans l'ordre.
		tabs: v.optional(TabList),
		refresh: v.optional(v.pipe(v.number(), v.minValue(1))),
		// Les sources que lit la carte, par leur nom sous `providers` ; sans elle, celles par défaut.
		sources: v.optional(
			v.pipe(
				v.array(v.pipe(v.string(), v.regex(SOURCE_NAME, () => t('nom de source invalide')))),
				v.minLength(1)
			)
		),
		options: v.optional(v.record(v.string(), v.unknown()))
	}),
	v.check(
		(w) =>
			w.type !== 'git' ||
			w.options?.view === undefined ||
			(typeof w.options.view === 'string' &&
				/** @type {readonly string[]} */ (GIT_VIEWS).includes(w.options.view)),
		() => t('vue Git invalide : attendu auto, tiles, table ou detail')
	)
);

const StatusRef = v.pipe(
	v.string(),
	v.regex(
		/^(service|check|guest|container):.+/,
		() => t('attendu : service:Nom, check:Nom, guest:ID ou container:Nom')
	)
);
const TopologyId = v.pipe(v.union([v.string(), v.number()]), v.transform(String));
const TopologyNode = v.object({
	id: TopologyId,
	kind: v.picklist(NODE_KINDS),
	name: v.pipe(v.string(), v.nonEmpty()),
	label: v.optional(v.string()),
	status: v.optional(StatusRef),
	// Numéro de l'invité Proxmox que ce nœud représente : état, adresse et charge en viennent.
	guest: v.optional(TopologyId),
	// Pour une machine sans agent invité, ou hors de Proxmox.
	ip: v.optional(v.string()),
	metric: v.optional(v.string()),
	// Volume Proxmox dont l'occupation s'affiche.
	volume: v.optional(v.string())
});
const TopologyLink = v.object({
	from: TopologyId,
	to: TopologyId,
	kind: v.picklist(LINK_KINDS),
	label: v.optional(v.string()),
	// Mesure du débit de ce lien. Sans elle, le trait reste fin et sans chiffre.
	metric: v.optional(v.string()),
	views: v.optional(v.array(v.picklist(LENSES)))
});

const Topology = v.pipe(
	v.object({
		note: v.optional(v.string()),
		// Nœuds qu'on ne surveille plus : ni anomalie, ni trait rouge, et le scanner les laisse tranquilles.
		unwatched: v.optional(v.array(TopologyId), []),
		// Nœuds déclarés éteints : leur arrêt est voulu, ils passent en gris au lieu du rouge.
		switchedOff: v.optional(v.array(TopologyId), []),
		nodes: v.optional(v.array(TopologyNode), []),
		links: v.optional(v.array(TopologyLink), [])
	}),
	v.check((topology) => {
		const ids = new Set(topology.nodes.map((node) => node.id));
		/** @param {string} id */
		const known = (id) =>
			ids.has(id) || id === 'host' || /^\d+$/.test(id) || /^[a-z0-9][a-z0-9-]*\/(host|\d+)$/.test(id);
		return topology.links.every((link) => known(link.from) && known(link.to));
	}, () => t("un lien vise un nœud inconnu : attendu un id de nœud, « host », le numéro d'un invité, ou pour un autre Proxmox « source/host » et « source/numéro »"))
);

/**
 * Une disposition est en colonnes (`columns`, et `col` sur chaque carte) ou en plateau (`plateau`, et
 * `x`, `y`, `w`, `h` sur chaque carte).
 * @param {{ columns?: string[], plateau?: unknown, widgets: { col?: number, x?: number, y?: number, w?: number, h?: number }[] }} layout
 */
export function layoutProblem(layout) {
	const screens = /** @type {{ plateau?: unknown, widgets: any[] }[] | undefined} */ (
		/** @type {any} */ (layout).screens
	);
	if (screens?.length && !layout.plateau) return t('screens : seulement pour une disposition en plateau');
	for (const [i, screen] of (screens ?? []).entries()) {
		const loose = screen.widgets.findIndex(
			(w) => w.x === undefined || w.y === undefined || w.w === undefined || w.h === undefined
		);
		if (loose !== -1) return t('écran {i}, carte {loose} : chaque carte demande x, y, w et h', { i: i + 1, loose: loose + 1 });
	}
	if (layout.plateau) {
		const loose = layout.widgets.findIndex(
			(w) => w.x === undefined || w.y === undefined || w.w === undefined || w.h === undefined
		);
		return loose === -1 ? null : t('carte {loose} : sur un plateau, chaque carte demande x, y, w et h', { loose: loose + 1 });
	}
	if (!layout.columns?.length) return t('columns ou plateau : la disposition doit en avoir un');
	const loose = layout.widgets.findIndex((w) => w.col === undefined);
	return loose === -1 ? null : t('carte {loose} : en colonnes, chaque carte demande col', { loose: loose + 1 });
}

const LayoutFields = {
	columns: v.optional(v.pipe(v.array(v.string()), v.minLength(1))),
	plateau: v.optional(Plateau),
	widgets: v.array(Widget),
	// L'ordre des cartes de ce desk sur téléphone ; absent : l'ordre commun (`layouts.mobile`).
	mobile: v.optional(v.array(v.string())),
	// La même disposition pour d'autres tailles d'écran : chaque écran prend la plus proche de la sienne.
	screens: v.optional(
		v.pipe(v.array(v.object({ plateau: Plateau, widgets: v.array(Widget) })), v.maxLength(8))
	)
};
const checkLayout = v.check(
	(/** @type {any} */ layout) => layoutProblem(layout) === null,
	(issue) => layoutProblem(/** @type {any} */ (issue.input)) ?? t('disposition invalide')
);

/** Une liste de clés de cartes (`node`, `storage@nas`). */
const CardKeys = v.optional(
	v.pipe(v.array(v.pipe(v.string(), v.nonEmpty(), v.maxLength(120))), v.maxLength(40))
);
/**
 * La vue en étiquettes d'un desk : ses socles, les cartes qui s'ouvrent au chargement, les vues qu'on ne veut
 * pas en onglet (leur clé), son biomoniteur (`bio: false` le retire), son dock (`dock: false`).
 */
const DeskLabels = v.object({
	group: v.optional(v.picklist(LABEL_GROUPS)),
	pinned: CardKeys,
	hide: CardKeys,
	tabs: CardKeys,
	home: CardKeys,
	bio: v.optional(v.boolean()),
	dock: v.optional(v.boolean())
});

const Layout = v.pipe(
	v.object({
		name: v.optional(DeskName),
		...LayoutFields
	}),
	checkLayout
);

const DoneCount = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(1),
	v.maxValue(MAX_DONE_COUNT, `au plus ${MAX_DONE_COUNT}`)
);

/** La forme de chaque source, tirée de sa fiche (src/lib/sources). */
const PROVIDER_SCHEMAS = Object.fromEntries(SOURCES.map((source) => [source.id, source.schema]));

/** Sous un autre nom, `kind` dit de quel service il s'agit. */
const EXTRA_PROVIDER = v.variant(
	'kind',
	/** @type {any} */ (
		Object.entries(PROVIDER_SCHEMAS).map(([kind, schema]) =>
			v.object({ ...schema.entries, kind: v.literal(kind) })
		)
	)
);
/** Sous le nom d'un service, `kind` est facultatif ; s'il diffère (ex. un ancien `kind: api`), on accepte tout autre provider valide. */
const NAMED_PROVIDERS = Object.fromEntries(
	Object.entries(PROVIDER_SCHEMAS).map(([kind, schema]) => [
		kind,
		v.optional(
			v.union([
				v.object({ ...schema.entries, kind: v.optional(v.literal(kind)) }),
				EXTRA_PROVIDER
			])
		)
	])
);

const DeviceName = v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(64));

export const ConfigSchema = v.object({
	title: v.optional(v.string(), 'Preemdesk'),
	// Image à la place du logo : adresse, ou chemin d'un fichier de `static/`.
	logo: v.optional(
		v.pipe(
			v.string(),
			v.regex(/^(https?:\/\/|\/)/, () => t('attendu une adresse http(s) ou un chemin qui commence par /'))
		)
	),
	locale: v.optional(v.string(), 'fr-FR'),
	appearance: v.optional(Appearance, {}),
	ambiances: v.optional(Ambiances),
	// Les bilans envoyés aux notifications : semaine, mois, trimestre, semestre, année.
	reports: v.optional(Reports),
	// Les notes : un dossier de fichiers Markdown, à côté de la config ou ailleurs (un coffre Obsidian).
	notes: v.optional(v.object({ dir: v.optional(v.pipe(v.string(), v.nonEmpty())) })),
	// Les cibles de latence de la carte Débit, sondées par Preemdesk (une connexion TCP chronométrée).
	latency: v.optional(
		v.pipe(
			v.array(
				v.object({
					name: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(30)),
					host: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(253)),
					port: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(65535)))
				})
			),
			v.maxLength(8)
		)
	),
	// Le test de débit de la carte Débit (protocole LibreSpeed), fait par Preemdesk : seulement s'il est là.
	speedtest: v.optional(
		v.object({
			every: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(168))),
			server: v.optional(
				v.union([
					v.pipe(v.number(), v.integer()),
					v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(200))
				])
			),
			seconds: v.optional(v.pipe(v.number(), v.minValue(3), v.maxValue(15)))
		})
	),
	// Les flux d'actualité du bandeau NET//FEED : RSS ou Atom, lus par le serveur.
	feeds: v.optional(
		v.pipe(
			v.array(
				v.union([
					v.object({ name: v.optional(FeedName), url: NotifyUrl }),
					// Des phrases maison, une par ligne, dans un fichier à côté de la config : glissées entre les infos.
					v.object({
						name: v.optional(FeedName),
						file: v.pipe(
							v.string(),
							v.regex(/^[\w-]+(\.[\w-]+)*\.txt$/, () => t('un nom de fichier .txt, sans dossier (choom.txt)'))
						),
						every: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50)))
					})
				])
			),
			v.maxLength(20)
		)
	),
	// Les liens de la carte LIENS : des groupes de favoris, sans statut ni ping.
	bookmarks: v.optional(
		v.pipe(
			v.array(
				v.object({
					group: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(40)),
					items: v.pipe(
						v.array(
							v.object({
								name: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(60)),
								href: NotifyUrl,
								abbr: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(3)))
							})
						),
						v.maxLength(100)
					)
				})
			),
			v.maxLength(30)
		)
	),
	// Les maintenances (src/lib/history/uptime.js) : une plage ou un créneau de la semaine, tout ou des services.
	maintenance: v.optional(v.pipe(v.array(Maintenance), v.maxLength(50))),
	// Énergie & coût électrique (src/lib/providers/energy.js) : tarif fixe ou HC/HP, entité HA prioritaire.
	energy: v.optional(
		v.object({
			currency: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(6))),
			pricePerKwh: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100))),
			offPeakPrice: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100))),
			offPeakHours: v.optional(
				v.pipe(
					v.string(),
					v.check((text) => hoursRange(text) !== null, () => t('une plage d’heures, ex. 22-6 ou 22:30-6:30'))
				)
			),
			tariffEntity: v.optional(v.pipe(v.string(), v.regex(ENTITY_ID))),
			includeUps: v.optional(v.boolean()),
			includeHosts: v.optional(v.boolean()),
			includeHomeAssistant: v.optional(v.boolean()),
			entities: v.optional(
				v.pipe(
					v.array(
						v.union([
							v.pipe(v.string(), v.regex(ENTITY_ID)),
							v.object({
								entity: v.pipe(v.string(), v.regex(ENTITY_ID)),
								name: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40)))
							})
						])
					),
					v.maxLength(30)
				)
			)
		})
	),
	// Domaines publics à surveiller par RDAP (échéance DNS dans la carte Certificats).
	domains: v.optional(
		v.pipe(
			v.array(
				v.pipe(
					v.string(),
					v.trim(),
					v.regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i, () => t('nom de domaine attendu (ex. monlab.fr)'))
				)
			),
			v.maxLength(30)
		)
	),
	// Où partent les alertes (src/lib/notify) : une destination par service, les secrets dans `.env`.
	notify: v.optional(v.pipe(v.array(NotifyDestination), v.maxLength(10))),
	// Seuils des alertes, communs à toutes les cartes. Les options d'une carte `alerts` restent lues en repli.
	alerts: v.optional(
		v.pipe(
			v.object({
				stalledTorrentDays: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(365))),
				backupDays: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(365))),
				diskPercent: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(100))),
				diskCriticalPercent: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(100))),
				cpuTemp: v.optional(v.pipe(v.number(), v.minValue(40), v.maxValue(120))),
				cpuTempMinutes: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(60))),
				cpuTempClear: v.optional(v.pipe(v.number(), v.minValue(20), v.maxValue(120)))
			}),
			v.check(
				({ diskPercent, diskCriticalPercent }) =>
					diskPercent === undefined ||
					diskCriticalPercent === undefined ||
					diskCriticalPercent > diskPercent,
				() => t('diskCriticalPercent doit dépasser diskPercent')
			),
			v.check(
				({ cpuTemp, cpuTempClear }) =>
					cpuTempClear === undefined || cpuTempClear < (cpuTemp ?? 85),
				() => t('cpuTempClear doit rester sous cpuTemp (85 par défaut)')
			)
		)
	),
	// D'où vient une visite : le réseau local, où tout est permis, ou l'extérieur, où Preemdesk n'est
	// qu'un affichage (src/lib/zones.js). Tout est facultatif : par défaut, les plages privées.
	zones: v.optional(
		v.object({
			lan: v.optional(v.array(AddressRange)),
			proxies: v.optional(v.array(AddressRange)),
			outside: v.optional(v.array(v.picklist(OUTSIDE_EXTRAS)))
		})
	),
	// L'assistant IA (src/lib/assistant) : ce que son modèle (source `llm`) et le MCP reçoivent, et le plafond du
	// jour. Le jeton du MCP et la clé du modèle vivent dans .env.
	assistant: v.optional(
		v.object({
			level: v.optional(v.picklist(LEVELS)),
			budget: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1000))),
			diagnose: v.optional(v.boolean()),
			persona: v.optional(v.picklist(['normal', 'netrunner', 'custom'])),
			personaPrompt: v.optional(v.pipe(v.string(), v.maxLength(500))),
			mcp: v.optional(v.object({ level: v.optional(v.picklist(LEVELS)) }))
		})
	),
	// Panels LCD / mini-écrans dédiés (1280×400 2U, 800×480, 480×480…), ouverts sur `/panel/<id>` et réglés dans `/panels`.
	panels: v.optional(
		v.pipe(
			v.array(
				v.object({
					id: v.pipe(v.string(), v.regex(PANEL_ID, () => t('minuscules, chiffres et tirets'))),
					name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(32)),
					width: v.optional(v.pipe(v.number(), v.integer(), v.minValue(240), v.maxValue(3840)), 1280),
					height: v.optional(v.pipe(v.number(), v.integer(), v.minValue(180), v.maxValue(3840)), 400),
					cols: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)), 5),
					rows: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(6)), 1),
					header: v.optional(v.boolean(), false),
					arrows: v.optional(v.boolean(), true),
					rotate: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(3600)), 0),
					alertFullscreen: v.optional(v.boolean(), true),
					shift: v.optional(v.boolean(), true),
					theme: v.optional(v.picklist(CHOICES.theme)),
					gaugeStyle: v.optional(v.picklist(PANEL_GAUGE_STYLES)),
					pages: v.pipe(
						v.array(
							v.object({
								name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(32)),
								tiles: v.pipe(
									v.array(
										v.object({
											type: v.picklist(PANEL_TILE_TYPES),
											sources: v.optional(
												v.pipe(v.array(v.pipe(v.string(), v.regex(SOURCE_NAME))), v.maxLength(8))
											),
											label: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(24))),
											colSpan: v.optional(
												v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)),
												1
											),
											rowSpan: v.optional(
												v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(6)),
												1
											),
											gaugeStyle: v.optional(v.picklist(PANEL_GAUGE_STYLES)),
											cpu: v.optional(v.picklist(PANEL_NODE_CPU_VIEWS)),
											ram: v.optional(v.picklist(PANEL_NODE_RAM_VIEWS)),
											stacked: v.optional(v.boolean()),
											view: v.optional(v.picklist(PANEL_TILE_VIEWS))
										})
									),
									v.minLength(1),
									v.maxLength(24)
								)
							})
						),
						v.minLength(1),
						v.maxLength(12)
					)
				})
			),
			v.maxLength(16),
			v.check((list) => new Set(list.map((p) => p.id)).size === list.length, () => t('Un panel en double'))
		)
	),
	// L'accès à la page (src/lib/auth/page-auth.js) : qui doit s'identifier, et l'en-tête d'un proxy
	// d'authentification. Le mot de passe, lui, vit dans PREEMDESK_AUTH_PASSWORD.
	auth: v.optional(
		v.object({
			zones: v.optional(v.picklist(['outside', 'all'])),
			edit: v.optional(v.picklist(['lan', 'admin'])),
			header: v.optional(
				v.pipe(v.string(), v.regex(/^[A-Za-z0-9-]{1,64}$/, () => t('un nom d’en-tête HTTP')))
			)
		})
	),
	// Une source par service sous son nom, ou plusieurs sous des noms choisis avec `kind` (voir instances.js).
	providers: v.optional(
		v.pipe(
			v.objectWithRest(NAMED_PROVIDERS, EXTRA_PROVIDER),
			v.check(
				(providers) => Object.keys(providers).every((name) => SOURCE_NAME.test(name)),
				() => t('nom de source invalide : minuscules, chiffres et tirets, 32 caractères au plus')
			)
		),
		{}
	),
	services: v.optional(
		v.array(v.object({ group: v.pipe(v.string(), v.nonEmpty()), items: v.array(Service) })),
		[]
	),
	// Ordre `custom` de la carte Services : des noms, l'ordre des sections reste celui du fichier.
	serviceOrder: v.optional(v.array(v.string()), []),
	topology: v.optional(Topology),
	// Les appareils du réseau local par adresse MAC : un nom, ou un nom et une classe (providers/devices.js).
	devices: v.optional(
		v.record(
			Mac,
			v.union([
				DeviceName,
				v.object({ name: v.optional(DeviceName), kind: v.optional(v.picklist(DEVICE_KINDS)) })
			])
		)
	),
	// Ce que le mode admin peut faire, avec PREEMDESK_ACTIONS=1 (actions/wake.server.js).
	actions: v.optional(
		v.strictObject({
			wake: v.optional(
				v.strictObject({
					devices: v.optional(v.pipe(v.array(Mac), v.maxLength(100)), []),
					address: v.optional(
						v.pipe(
							v.string(),
							v.trim(),
							v.nonEmpty(),
							v.maxLength(253),
							v.regex(/^[a-zA-Z0-9.-]+$/, () => t('adresse IPv4 ou nom d’hôte attendu'))
						)
					),
					port: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(65535)))
				})
			)
		})
	),
	layouts: v.object({
		desktop: Layout,
		// Disposition à partir de 2400 px de large ; sans elle, celle de bureau s'applique.
		wide: v.optional(Layout),
		mobile: v.optional(v.object({ widgets: v.array(v.string()) }), { widgets: [] }),
		// L'en-tête : son bord (`side`), et la place de ses blocs (logo, desks, recherche et réglages,
		// horloge), en part de sa largeur.
		header: v.optional(HeaderPlaces),
		// Les desks après le premier, qui reste `desktop` : on passe de l'un à l'autre en glissant.
		desks: v.optional(
			v.pipe(
				v.array(
					v.pipe(
						v.object({
							id: v.optional(DeskId),
							name: DeskName,
							...LayoutFields,
							// Un desk en étiquettes montre les cartes des autres ; à lui, celles réglées depuis la vue et qui
							// ne sont posées nulle part (un onglet, une carte ajoutée d'office).
							widgets: v.optional(v.array(Widget), []),
							labels: v.optional(DeskLabels),
							wide: v.optional(Layout)
						}),
						v.check(
							(/** @type {any} */ desk) => Boolean(desk.labels) || layoutProblem(desk) === null,
							(issue) => layoutProblem(/** @type {any} */ (issue.input)) ?? t('disposition invalide')
						)
					)
				),
				v.check(
					(desks) => new Set(desks.map((desk) => desk.id).filter(Boolean)).size === desks.filter((desk) => desk.id).length,
					() => t('deux desks portent le même id')
				)
			)
		)
	})
});

const SeverityValue = SeverityWord;
const EditedWidgets = v.pipe(
	v.array(
		v.object({
			type: v.picklist(WIDGET_TYPES),
			col: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
			x: v.optional(Cell),
			y: v.optional(Cell),
			w: v.optional(Cells),
			h: v.optional(Cells),
			locked: v.optional(v.boolean()),
			row: v.optional(v.literal('bottom')),
			span: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
			grow: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(10))),
			height: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100))),
			beside: v.optional(v.boolean()),
			id: v.optional(DeskId),
			tabs: v.optional(TabList),
			// Reconnaît la carte dans le fichier ; écrit seulement pour une carte nouvelle (un deuxième hyperviseur).
			sources: v.optional(
				v.pipe(v.array(v.pipe(v.string(), v.regex(SOURCE_NAME))), v.maxLength(20))
			)
		})
	),
	v.maxLength(40)
);

const EditedLayout = v.object({
	name: v.optional(DeskName),
	columns: v.optional(
		v.pipe(
			v.array(v.pipe(v.string(), v.regex(/^(1fr|\d+(\.\d+)?rem)$/))),
			v.minLength(1),
			v.maxLength(6)
		)
	),
	plateau: v.optional(Plateau),
	widgets: EditedWidgets,
	screens: v.optional(
		v.pipe(v.array(v.object({ plateau: Plateau, widgets: EditedWidgets })), v.maxLength(8))
	)
});

const FormText = v.pipe(v.string(), v.maxLength(2048));
/** Les champs que le catalogue connaît, tous services réunis : toute autre clé est refusée. */
const SourceFieldKey = v.picklist([
	...new Set(SOURCES.flatMap((source) => source.fields.map((field) => field.key)))
]);

/** Le formulaire d'une source : le contenu de chaque champ est vérifié par le schéma de la config. */
export const SourceEditSchema = v.object({
	revision: v.number(),
	// Le nom de la source sous `providers` ; son service, s'il n'est pas ce nom.
	id: v.pipe(v.string(), v.regex(SOURCE_NAME)),
	kind: v.optional(v.pipe(v.string(), v.regex(SOURCE_NAME))),
	remove: v.optional(v.boolean()),
	values: v.optional(
		v.record(
			SourceFieldKey,
			v.union([FormText, v.boolean(), v.pipe(v.array(FormText), v.maxLength(100))])
		),
		{}
	)
});

export const SourceTestSchema = v.object({
	id: SourceEditSchema.entries.id,
	kind: SourceEditSchema.entries.kind,
	values: SourceEditSchema.entries.values
});

export const ServicesEditSchema = v.object({
	revision: v.number(),
	groups: v.pipe(
		v.array(
			v.object({
				group: v.pipe(FormText, v.trim(), v.minLength(1), v.maxLength(40)),
				items: v.pipe(
					v.array(
						v.object({
							was: v.optional(FormText),
							name: v.pipe(FormText, v.trim(), v.minLength(1), v.maxLength(40)),
							href: FormText,
							mono: v.optional(v.pipe(FormText, v.maxLength(4))),
							meta: v.optional(FormText),
							ping: v.optional(v.union([FormText, v.literal(false)])),
							metric: v.optional(FormText),
							container: v.optional(FormText),
							guest: v.optional(v.union([FormText, v.number()]))
						})
					),
					v.maxLength(500)
				)
			})
		),
		v.maxLength(50)
	)
});

/** Un ordre mobile : un type, ou un type suivi de sa source (`node@unraid`) quand le desk en a deux. */
const MobileOrder = v.pipe(
	v.array(
		v.pipe(
			v.string(),
			v.check(
				(key) =>
					WIDGET_TYPES.includes(key.split('@')[0]) &&
					(key.split('@')[1] ?? '').split('+').every((name) => name === '' || SOURCE_NAME.test(name)),
				() => t('carte inconnue')
			)
		)
	),
	// L'ordre commun réunit les cartes de tous les desks (12 de 40), et garde celles qui n'y sont plus.
	v.maxLength(1000)
);

/** Tout ce que l'interface peut demander d'écrire : aucune source, aucune clé. */
export const EditsSchema = v.object({
	revision: v.number(),
	layouts: v.optional(
		v.object({
			desktop: v.optional(EditedLayout),
			wide: v.optional(v.nullable(EditedLayout)),
			mobile: v.optional(MobileOrder),
			header: v.optional(v.nullable(HeaderPlaces)),
			desks: v.optional(
				v.pipe(
					v.array(
						v.object({
							...EditedLayout.entries,
							id: DeskId,
							name: DeskName,
							wide: v.optional(EditedLayout)
						})
					),
					v.maxLength(12)
				)
			)
		})
	),
	// La vue en étiquettes d'un desk : ses socles et ses cartes gardées, depuis la vue elle-même.
	deskLabels: v.optional(v.object({ desk: DeskId, ...DeskLabels.entries })),
	// Une carte donnée à un desk en étiquettes, pour qu'un réglage de la même écriture ait où se poser.
	labelCard: v.optional(
		v.object({
			desk: DeskId,
			type: v.picklist(WIDGET_TYPES),
			sources: v.optional(
				v.pipe(v.array(v.pipe(v.string(), v.regex(SOURCE_NAME))), v.maxLength(20))
			),
			// Carte d'origine sur un autre desk : copie ses options et son rythme avant d'écrire la modification.
			from: v.optional(
				v.object({
					desk: DeskId,
					index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40))
				})
			)
		})
	),
	appearance: v.optional(Appearance),
	// Les ambiances à soi, la liste entière à chaque écriture.
	ambiances: v.optional(Ambiances),
	// Les rythmes du bilan, la liste entière à chaque écriture.
	reports: v.optional(Reports),
	// La langue de l'instance, choisie dans le panneau des réglages.
	locale: v.optional(v.picklist(['fr-FR', 'en-GB'])),
	// Le diagnostic automatique de l'assistant (assistant.diagnose).
	diagnose: v.optional(v.boolean()),
	// La source d'une carte, choisie depuis son étiquette : la carte est désignée par sa place.
	cardSources: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			type: v.picklist(WIDGET_TYPES),
			sources: v.pipe(v.array(v.pipe(v.string(), v.regex(SOURCE_NAME))), v.maxLength(20)),
			// La disposition d'un autre écran (`screens`), à partir de 1 ; absent : la principale.
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Les caméras d'une carte Caméras, choisies depuis la carte : la carte est désignée par sa place.
	cardCams: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			cams: v.pipe(
				v.array(v.pipe(v.string(), v.nonEmpty(), v.maxLength(64))),
				v.maxLength(50)
			),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// La cadence des images d'une carte Caméras, choisie dans sa roue crantée : 0 pour le direct, null
	// pour la cadence de la carte (son rafraîchissement).
	cardEvery: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			every: v.nullable(v.picklist(CAMERA_EVERY)),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Le rythme d'une carte, choisi dans sa roue crantée ; null revient à celui de son type.
	cardRefresh: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			type: v.picklist(WIDGET_TYPES),
			refresh: v.nullable(v.picklist(REFRESH_STEPS)),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// La durée de la courbe d'une carte Onduleur ou Énergie, choisie dans son menu ; null revient au défaut.
	cardRange: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			type: v.optional(v.picklist(['ups', 'energy'])),
			range: v.nullable(v.picklist(UPS_RANGES)),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Tarif électrique et entité Home Assistant de la carte Énergie.
	energy: v.optional(
		v.object({
			currency: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(6)))),
			pricePerKwh: v.optional(v.nullable(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100)))),
			offPeakPrice: v.optional(v.nullable(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100)))),
			offPeakHours: v.optional(
				v.nullable(
					v.pipe(
						v.string(),
						v.check((text) => hoursRange(text) !== null, () => t('une plage d’heures, ex. 22-6'))
					)
				)
			),
			tariffEntity: v.optional(v.nullable(v.pipe(v.string(), v.regex(ENTITY_ID))))
		})
	),
	// Les machines d'une carte Ressources, choisies depuis la carte : le nœud d'une source ou un de ses invités.
	cardMachines: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			machines: v.pipe(
				v.array(v.pipe(v.string(), v.regex(MACHINE_ID))),
				v.maxLength(MAX_MACHINES),
				v.check((list) => new Set(list).size === list.length, () => t('Une machine en double'))
			),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Les interfaces d'une carte Débit, choisies depuis son menu INTERFACES, dans leur ordre.
	cardInterfaces: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			interfaces: v.pipe(
				v.array(v.pipe(v.string(), v.regex(INTERFACE_ID))),
				v.maxLength(MAX_INTERFACES),
				v.check((list) => new Set(list).size === list.length, () => t('Une interface en double'))
			),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Les entités d'une carte Maison, choisies depuis son menu ENTITÉS, dans leur ordre.
	cardEntities: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			entities: v.pipe(
				v.array(v.pipe(v.string(), v.regex(ENTITY_ID))),
				v.maxLength(MAX_ENTITIES),
				v.check((list) => new Set(list).size === list.length, () => t('Une entité en double'))
			),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Les alertes des entités d'une carte Maison, réglées depuis la colonne ALARME de son menu ENTITÉS : une règle, false
	// (aucune, pas même un détecteur de danger) ou null (le défaut).
	cardAlerts: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			alerts: v.pipe(
				v.record(
					v.pipe(v.string(), v.regex(ENTITY_ID)),
					v.nullable(
						v.union([
							v.literal(false),
							v.strictObject({
								above: v.optional(v.pipe(v.number(), v.finite())),
								below: v.optional(v.pipe(v.number(), v.finite())),
								open: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10080))),
								severity: v.optional(v.picklist(['critical', 'warning']))
							})
						])
					)
				),
				v.check((alerts) => Object.keys(alerts).length <= MAX_ENTITIES, () => t('Trop d’entités'))
			),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Les vues d'une carte Hyperviseur, choisies depuis sa roue crantée : seules celles données changent.
	cardViews: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			views: v.strictObject({
				cpu: v.optional(choice('cpuView')),
				ram: v.optional(choice('ramView')),
				stacked: v.optional(v.boolean()),
				metrics: v.optional(choice('metricStyle')),
				order: v.optional(
					v.pipe(v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(64))), v.maxLength(40))
				)
			}),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Les options d'affichage d'une carte Services (taille, socles, conteneurs compacts, ordre), par carte.
	cardServices: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			options: v.strictObject({
				size: v.optional(choice('serviceSize')),
				groupBy: v.optional(v.boolean()),
				compactPods: v.optional(v.boolean()),
				usage: v.optional(v.boolean()),
				usageBar: v.optional(v.boolean()),
				sort: v.optional(choice('serviceSort'))
			}),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Les champs d'une carte API, choisis dans son arbre (CHAMPS) : chiffres ou liste, chaque champ avec son libellé
	// et son format. Une liste vide efface le choix.
	cardApi: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			view: v.picklist(API_VIEWS),
			// Le titre d'un modèle, posé seulement si la carte n'en a pas.
			title: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40))),
			list: v.optional(v.pipe(v.string(), v.regex(API_PATH))),
			fields: v.pipe(
				v.array(
					v.strictObject({
						path: v.pipe(v.string(), v.regex(API_PATH)),
						label: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(40))),
						format: v.optional(v.picklist(API_FORMATS))
					})
				),
				v.maxLength(24),
				v.check(
					(list) => new Set(list.map((field) => field.path)).size === list.length,
					() => t('Un champ en double')
				)
			),
			// La condition qui met la carte en défaut et lève une alerte : un champ de la réponse, une comparaison.
			alert: v.optional(
				v.strictObject({
					path: v.pipe(v.string(), v.regex(API_PATH)),
					op: v.picklist(API_OPS),
					value: v.union([
						v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(100)),
						v.number(),
						v.boolean()
					]),
					message: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(120)))
				})
			),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// L'adresse et le titre d'une carte Page, choisis dans sa roue crantée ; null les retire.
	cardFrame: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			url: v.nullable(v.pipe(v.string(), v.maxLength(2000), Http)),
			title: v.nullable(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40))),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Le réglage d'affichage de la carte Switch (façade RJ45 ou vue condensée).
	cardSwitch: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			compact: v.boolean(),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// La vue d'une carte Stockage (barres, anneau, baies, colonnes), choisie dans sa roue crantée.
	cardStorage: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			view: v.picklist(STORAGE_VIEWS),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// La vue d'une carte Git (auto, tiles, table, detail), choisie dans sa roue crantée.
	cardGit: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			view: v.picklist(GIT_VIEWS),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
	// Ce qu'une carte masque, choisi dans sa roue crantée : des blocs qu'elle connaît (`CARD_FIELDS`), sans doublon.
	cardHide: v.optional(
		v.pipe(
			v.object({
				desk: DeskId,
				layout: v.picklist(['desktop', 'wide']),
				index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
				type: v.picklist(Object.keys(CARD_FIELDS)),
				hide: v.pipe(v.array(v.string()), v.maxLength(20)),
				screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
			}),
			v.check(
				({ type, hide }) =>
					new Set(hide).size === hide.length &&
					hide.every((key) => CARD_FIELDS[type].some(([known]) => known === key)),
				() => t('Un bloc inconnu de cette carte')
			)
		)
	),
	// Les desks depuis le + de leur barre : leurs noms, leur ordre ; un desk absent est supprimé. Le premier
	// reste le premier, et aucun desk ne naît ici (le mode édition s'en charge).
	deskList: v.optional(
		v.pipe(
			v.array(v.object({ id: DeskId, name: DeskName })),
			v.minLength(1),
			v.maxLength(12),
			v.check((list) => list[0].id === FIRST_DESK_ID, () => t('Le premier desk reste le premier')),
			v.check((list) => new Set(list.map(({ id }) => id)).size === list.length, () => t('Un desk en double'))
		)
	),
	// L'ordre des cartes d'un desk sur téléphone ; `null` le rend à l'ordre commun.
	deskMobile: v.optional(v.object({ desk: DeskId, order: v.nullable(MobileOrder) })),
	// Le réglage des derniers terminés de la carte Téléchargements : catégories écartées, nombre.
	downloadsDone: v.optional(
		v.object({
			source: v.pipe(v.string(), v.regex(SOURCE_NAME)),
			categories: v.optional(
				v.pipe(v.array(v.pipe(v.string(), v.maxLength(120))), v.maxLength(200))
			),
			count: v.optional(DoneCount)
		})
	),
	// Les ports surveillés d'une source SNMP, cochés depuis la carte Switch.
	switchWatch: v.optional(
		v.object({
			source: v.pipe(v.string(), v.regex(SOURCE_NAME)),
			watch: v.pipe(v.array(v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(80))), v.maxLength(128))
		})
	),
	// Les panels LCD, enregistrés depuis le Studio `/panels`.
	panels: ConfigSchema.entries.panels,
	unwatched: v.optional(v.pipe(v.array(v.pipe(v.string(), v.nonEmpty(), v.maxLength(120))), v.maxLength(200))),
	switchedOff: v.optional(v.pipe(v.array(v.pipe(v.string(), v.nonEmpty(), v.maxLength(120))), v.maxLength(200))),
	assistantPersona: v.optional(
		v.object({
			persona: v.picklist(['normal', 'netrunner', 'custom']),
			personaPrompt: v.optional(v.pipe(v.string(), v.maxLength(500)))
		})
	),
	title: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(60))),
	serviceOrder: v.optional(
		v.pipe(v.array(v.pipe(v.string(), v.nonEmpty(), v.maxLength(120))), v.maxLength(500))
	),
	// La détection ne fait qu'ajouter : retirer un nœud se fait dans le fichier.
	topology: v.optional(
		v.object({
			nodes: v.pipe(v.array(TopologyNode), v.maxLength(60)),
			links: v.pipe(v.array(TopologyLink), v.maxLength(120))
		})
	),
	severities: v.optional(
		v.object({
			services: v.optional(v.record(v.string(), SeverityValue)),
			providers: v.optional(v.record(v.string(), SeverityValue))
		})
	)
});
