import { MAX_DONE_COUNT, SOURCE_NAME } from '#lib/config/instances.js';
import { LENSES, LINK_KINDS, NODE_KINDS } from '#lib/providers/graph.js';
import * as v from 'valibot';
import { CHOICES, RANGES } from '#lib/theme/appearance.js';
import { isWallpaperName } from '#lib/theme/wallpaper.js';
import { TAB_TYPES, WIDGET_TYPES } from '#lib/widgets/types.js';
import { MACHINE_ID, MAX_MACHINES } from '#lib/widgets/traffic/machines.js';
import { OUTSIDE_EXTRAS, parseRange } from '#lib/zones.js';

const range = (/** @type {string} */ key) =>
	v.pipe(v.number(), v.minValue(RANGES[key][0]), v.maxValue(RANGES[key][1]));
const choice = (/** @type {string} */ key) => v.picklist(CHOICES[key]);
const Severity = v.optional(v.picklist(['critique', 'alerte', 'info']));
// `v.url()` accepte « hote:8006 » (le schéma serait « hote: ») : on exige http ou https.
const Http = v.pipe(
	v.string(),
	v.url(),
	v.regex(/^https?:\/\//i, 'attendu une adresse qui commence par http:// ou https://')
);

const Appearance = v.partial(
	v.strictObject({
		theme: choice('theme'),
		background: choice('background'),
		horizon: choice('horizon'),
		// Ancien choix du fond logo (plein ou néon), retiré : toléré pour ne pas casser une config qui l'a gardé.
		logoStyle: v.optional(v.string()),
		wallpaper: v.pipe(
			v.string(),
			v.check(
				(name) => name === '' || isWallpaperName(name),
				'nom de fichier invalide : minuscules, chiffres et tirets, en .jpg, .png ou .webp'
			)
		),
		cards: choice('cards'),
		cardOpacity: range('cardOpacity'),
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
			v.regex(/^[\p{L},]*$/u, 'noms de sources séparés par des virgules, sans espace')
		),
		serviceSort: choice('serviceSort'),
		refreshRate: choice('refreshRate'),
		metricStyle: choice('metricStyle'),
		gaugeStyle: choice('gaugeStyle'),
		effects: choice('effects'),
		ticker: v.boolean(),
		lightMode: v.boolean(),
		animations: v.boolean(),
		glitches: v.boolean(),
		glow: v.boolean(),
		servicesXl: v.boolean(),
		frameLinks: v.boolean(),
		cameras: v.boolean(),
		alertEcg: v.boolean(),
		alertEdges: v.boolean(),
		alertBeacon: v.boolean(),
		alertBreach: v.boolean(),
		alertSlow: v.boolean(),
		alertSound: v.boolean()
	})
);

const Proxmox = v.object({
	url: Http,
	node: v.pipe(v.string(), v.nonEmpty()),
	token: v.pipe(v.string(), v.nonEmpty()),
	insecure: v.optional(v.boolean(), false),
	href: v.optional(Http),
	// Volumes à afficher, tous par défaut.
	storages: v.optional(v.array(v.string())),
	severity: Severity
});

const Secret = v.pipe(v.string(), v.nonEmpty());
/** Une adresse ou une plage, IPv4 ou IPv6 : `192.168.1.0/24`, `fd00::/8`, `192.168.1.42`. */
const AddressRange = v.pipe(
	v.string(),
	v.check((text) => parseRange(text) !== null, 'attendu une adresse ou une plage, ex. 192.168.1.0/24')
);
const KeyedService = v.object({ url: Http, key: Secret, href: v.optional(Http), severity: Severity });
const LoginService = v.object({
	url: Http,
	login: Secret,
	href: v.optional(Http),
	severity: Severity
});

const Service = v.object({
	name: v.pipe(v.string(), v.nonEmpty()),
	mono: v.optional(v.string()),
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
	v.regex(/^[a-z0-9-]{1,32}$/, 'minuscules, chiffres et tirets, 32 caractères au plus')
);
const DeskName = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(24));
const TabList = v.pipe(v.array(v.picklist(TAB_TYPES)), v.minLength(1));

/** Une position ou une taille sur le plateau, en cases. */
const Cell = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(400));
const Cells = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(400));

/** Le plateau d'une disposition : sa taille en cases quand elle a été réglée, et ses colonnes repères. */
const Plateau = v.object({
	cols: Cells,
	rows: Cells,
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

const Widget = v.object({
	type: v.picklist(WIDGET_TYPES),
	// Disposition en colonnes : la colonne de la carte, à partir de 1.
	col: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	// Disposition en plateau : le rectangle de cases de la carte.
	x: v.optional(Cell),
	y: v.optional(Cell),
	w: v.optional(Cells),
	h: v.optional(Cells),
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
			v.array(v.pipe(v.string(), v.regex(SOURCE_NAME, 'nom de source invalide'))),
			v.minLength(1)
		)
	),
	options: v.optional(v.record(v.string(), v.unknown()))
});

const StatusRef = v.pipe(
	v.string(),
	v.regex(
		/^(service|check|guest|container):.+/,
		'attendu : service:Nom, check:Nom, guest:ID ou container:Nom'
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
		const known = (id) => ids.has(id) || id === 'host' || /^\d+$/.test(id);
		return topology.links.every((link) => known(link.from) && known(link.to));
	}, "un lien vise un nœud inconnu : attendu un id de nœud, « host » ou le numéro d'un invité")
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
	if (screens?.length && !layout.plateau) return 'screens : seulement pour une disposition en plateau';
	for (const [i, screen] of (screens ?? []).entries()) {
		const loose = screen.widgets.findIndex(
			(w) => w.x === undefined || w.y === undefined || w.w === undefined || w.h === undefined
		);
		if (loose !== -1) return `écran ${i + 1}, carte ${loose + 1} : chaque carte demande x, y, w et h`;
	}
	if (layout.plateau) {
		const loose = layout.widgets.findIndex(
			(w) => w.x === undefined || w.y === undefined || w.w === undefined || w.h === undefined
		);
		return loose === -1 ? null : `carte ${loose + 1} : sur un plateau, chaque carte demande x, y, w et h`;
	}
	if (!layout.columns?.length) return 'columns ou plateau : la disposition doit en avoir un';
	const loose = layout.widgets.findIndex((w) => w.col === undefined);
	return loose === -1 ? null : `carte ${loose + 1} : en colonnes, chaque carte demande col`;
}

const LayoutFields = {
	columns: v.optional(v.pipe(v.array(v.string()), v.minLength(1))),
	plateau: v.optional(Plateau),
	widgets: v.array(Widget),
	// La même disposition pour d'autres tailles d'écran : chaque écran prend la plus proche de la sienne.
	screens: v.optional(
		v.pipe(v.array(v.object({ plateau: Plateau, widgets: v.array(Widget) })), v.maxLength(8))
	)
};
const checkLayout = v.check(
	(/** @type {any} */ layout) => layoutProblem(layout) === null,
	(issue) => layoutProblem(/** @type {any} */ (issue.input)) ?? 'disposition invalide'
);

const Layout = v.pipe(
	v.object({
		name: v.optional(DeskName),
		...LayoutFields
	}),
	checkLayout
);

/** Les services que Preemdesk sait lire, et ce que chacun demande. */
const DoneCount = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(1),
	v.maxValue(MAX_DONE_COUNT, `au plus ${MAX_DONE_COUNT}`)
);

const PROVIDER_SCHEMAS = {
	proxmox: Proxmox,
	// Unraid 7.2 et plus : son API GraphQL, avec une clé au rôle Viewer.
	unraid: v.object({
		url: Http,
		key: Secret,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	sensors: v.object({ url: Http }),
	sonarr: KeyedService,
	radarr: KeyedService,
	overseerr: KeyedService,
	audiobookshelf: KeyedService,
	tautulli: KeyedService,
	jellyfin: KeyedService,
	qbittorrent: v.object({
		...LoginService.entries,
		// Catégories écartées de la liste des terminés (les doublons de cross-seed, par exemple).
		hideCategories: v.optional(v.array(v.string())),
		// Combien de derniers terminés montre la carte.
		doneCount: v.optional(DoneCount)
	}),
	adguard: LoginService,
	// `key` : le mot de passe d'application de Pi-hole.
	pihole: KeyedService,
	cloudflare: v.object({
		account: Secret,
		tunnel: Secret,
		key: Secret,
		href: v.optional(Http),
		severity: Severity
	}),
	portainer: v.object({
		url: Http,
		key: Secret,
		insecure: v.optional(v.boolean(), false),
		ignore: v.optional(v.array(v.string())),
		href: v.optional(Http),
		severity: Severity
	}),
	frigate: v.object({ url: Http, href: v.optional(Http), severity: Severity }),
	// Point de métriques de Caddy, jamais son API d'administration.
	caddy: v.object({ url: Http }),
	// Un serveur NUT (onduleurs) : `hote` ou `hote:port`, 3493 par défaut. Lire ne demande aucun identifiant.
	nut: v.object({
		host: v.pipe(
			v.string(),
			v.regex(/^(\[[^\]]+\]|[^:\s/]+)(:\d{1,5})?$/, 'attendu un hôte, ou hôte:port, sans http://')
		),
		ups: v.optional(v.pipe(v.string(), v.nonEmpty())),
		href: v.optional(Http),
		severity: Severity
	}),
	// Une machine du terminal, par SSH : une clé privée (un chemin) ou un mot de passe, et l'empreinte
	// de la machine, validée depuis les réglages. Sans elle, aucun shell ne s'ouvre.
	ssh: v.object({
			host: v.pipe(
				v.string(),
				v.regex(
					/^(\[[^\]]+\]|[^:\s/[\]]+)(:\d{1,5})?$/,
					'attendu un hôte, ou hôte:port (22 par défaut), sans ssh://'
				)
			),
			user: v.pipe(v.string(), v.nonEmpty('attendu un utilisateur')),
			keyFile: v.optional(v.pipe(v.string(), v.nonEmpty())),
			passphrase: v.optional(Secret),
			password: v.optional(Secret),
			fingerprint: v.optional(
				v.pipe(
					v.string(),
					v.regex(/^SHA256:[A-Za-z0-9+/]{43}$/, 'attendu une empreinte SHA256:…, donnée par TESTER')
				)
			)
		})
};

/**
 * Les sources SSH sans identifiant : une clé privée ou un mot de passe est attendu (vérifié ici, les
 * schémas de `PROVIDER_SCHEMAS` restant de simples objets).
 * @param {Record<string, any>} providers
 */
const sshWithoutLogin = (providers) =>
	Object.entries(providers).filter(
		([name, config]) => (config?.kind ?? name) === 'ssh' && !config.keyFile && !config.password
	);
/** Sous le nom d'un service, `kind` est facultatif et ne peut être que lui. */
const NAMED_PROVIDERS = Object.fromEntries(
	Object.entries(PROVIDER_SCHEMAS).map(([kind, schema]) => [
		kind,
		v.optional(v.object({ ...schema.entries, kind: v.optional(v.literal(kind)) }))
	])
);
/** Sous un autre nom, `kind` dit de quel service il s'agit. */
const EXTRA_PROVIDER = v.variant(
	'kind',
	/** @type {any} */ (
		Object.entries(PROVIDER_SCHEMAS).map(([kind, schema]) =>
			v.object({ ...schema.entries, kind: v.literal(kind) })
		)
	)
);

export const ConfigSchema = v.object({
	title: v.optional(v.string(), 'Preemdesk'),
	// Image à la place du logo : adresse, ou chemin d'un fichier de `static/`.
	logo: v.optional(
		v.pipe(
			v.string(),
			v.regex(/^(https?:\/\/|\/)/, 'attendu une adresse http(s) ou un chemin qui commence par /')
		)
	),
	locale: v.optional(v.string(), 'fr-FR'),
	appearance: v.optional(Appearance, {}),
	// Les notes : un dossier de fichiers Markdown, à côté de la config ou ailleurs (un coffre Obsidian).
	notes: v.optional(v.object({ dir: v.optional(v.pipe(v.string(), v.nonEmpty())) })),
	// D'où vient une visite : le réseau local, où tout est permis, ou l'extérieur, où Preemdesk n'est
	// qu'un affichage (src/lib/zones.js). Tout est facultatif : par défaut, les plages privées.
	zones: v.optional(
		v.object({
			lan: v.optional(v.array(AddressRange)),
			proxies: v.optional(v.array(AddressRange)),
			outside: v.optional(v.array(v.picklist(OUTSIDE_EXTRAS)))
		})
	),
	// Une source par service sous son nom, ou plusieurs sous des noms choisis avec `kind` (voir instances.js).
	providers: v.optional(
		v.pipe(
			v.objectWithRest(NAMED_PROVIDERS, EXTRA_PROVIDER),
			v.check(
				(providers) => Object.keys(providers).every((name) => SOURCE_NAME.test(name)),
				'nom de source invalide : minuscules, chiffres et tirets, 32 caractères au plus'
			),
			v.check(
				(providers) => sshWithoutLogin(providers).length === 0,
				(issue) =>
					`source ${sshWithoutLogin(/** @type {any} */ (issue.input))[0]?.[0]} : attendu une clé privée (keyFile) ou un mot de passe (password)`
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
							wide: v.optional(Layout)
						}),
						checkLayout
					)
				),
				v.check(
					(desks) => new Set(desks.map((desk) => desk.id).filter(Boolean)).size === desks.filter((desk) => desk.id).length,
					'deux desks portent le même id'
				)
			)
		)
	})
});

const SeverityValue = v.picklist(['critique', 'alerte', 'info']);
const EditedWidgets = v.pipe(
	v.array(
		v.object({
			type: v.picklist(WIDGET_TYPES),
			col: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
			x: v.optional(Cell),
			y: v.optional(Cell),
			w: v.optional(Cells),
			h: v.optional(Cells),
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

/** Le formulaire d'une source : le contenu de chaque champ est vérifié par le schéma de la config. */
export const SourceEditSchema = v.object({
	revision: v.number(),
	// Le nom de la source sous `providers` ; son service, s'il n'est pas ce nom.
	id: v.pipe(v.string(), v.regex(SOURCE_NAME)),
	kind: v.optional(v.pipe(v.string(), v.regex(/^[a-z]{1,32}$/))),
	remove: v.optional(v.boolean()),
	values: v.optional(
		v.record(
			// Le nom d'un champ, en camelCase comme dans le YAML (`keyFile`).
			v.pipe(v.string(), v.regex(/^[a-z][a-zA-Z]{0,31}$/)),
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

/** Tout ce que l'interface peut demander d'écrire : aucune source, aucune clé. */
export const EditsSchema = v.object({
	revision: v.number(),
	layouts: v.optional(
		v.object({
			desktop: v.optional(EditedLayout),
			wide: v.optional(v.nullable(EditedLayout)),
			// Un type, ou un type suivi de sa source (`node@unraid`) quand le desk en a deux.
			mobile: v.optional(
				v.pipe(
					v.array(
						v.pipe(
							v.string(),
							v.check(
								(key) =>
									WIDGET_TYPES.includes(key.split('@')[0]) &&
									(key.split('@')[1] ?? '').split('+').every((name) => name === '' || SOURCE_NAME.test(name)),
								'carte inconnue'
							)
						)
					),
					v.maxLength(40)
				)
			),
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
	appearance: v.optional(Appearance),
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
	// Les machines d'une carte Ressources, choisies depuis la carte : le nœud d'une source ou un de ses invités.
	cardMachines: v.optional(
		v.object({
			desk: DeskId,
			layout: v.picklist(['desktop', 'wide']),
			index: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(40)),
			machines: v.pipe(
				v.array(v.pipe(v.string(), v.regex(MACHINE_ID))),
				v.maxLength(MAX_MACHINES),
				v.check((list) => new Set(list).size === list.length, 'Une machine en double')
			),
			screen: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)))
		})
	),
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
	unwatched: v.optional(v.pipe(v.array(v.pipe(v.string(), v.nonEmpty(), v.maxLength(120))), v.maxLength(200))),
	switchedOff: v.optional(v.pipe(v.array(v.pipe(v.string(), v.nonEmpty(), v.maxLength(120))), v.maxLength(200))),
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
