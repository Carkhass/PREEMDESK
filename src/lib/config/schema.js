import { LENSES, LINK_KINDS, NODE_KINDS } from '#lib/providers/graph.js';
import * as v from 'valibot';
import { CHOICES, RANGES } from '#lib/theme/appearance.js';
import { WIDGET_TYPES } from '#lib/widgets/types.js';

const range = (/** @type {string} */ key) =>
	v.pipe(v.number(), v.minValue(RANGES[key][0]), v.maxValue(RANGES[key][1]));
const choice = (/** @type {string} */ key) => v.picklist(CHOICES[key]);
const Severity = v.optional(v.picklist(['critique', 'alerte', 'info']));

const Appearance = v.partial(
	v.strictObject({
		theme: choice('theme'),
		background: choice('background'),
		horizon: choice('horizon'),
		cards: choice('cards'),
		cardOpacity: range('cardOpacity'),
		scanlines: range('scanlines'),
		scale: range('scale'),
		artifacts: range('artifacts'),
		logoGlitch: range('logoGlitch'),
		trafficRange: choice('trafficRange'),
		terminalHide: v.pipe(v.string(), v.regex(/^[\p{L},]*$/u)),
		center: choice('center'),
		serviceSort: choice('serviceSort'),
		metricStyle: choice('metricStyle'),
		gaugeStyle: choice('gaugeStyle'),
		effects: choice('effects'),
		animations: v.boolean(),
		servicesXl: v.boolean(),
		centerBlock: v.boolean(),
		counters: v.boolean(),
		terminal: v.boolean(),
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
	url: v.pipe(v.string(), v.url()),
	node: v.pipe(v.string(), v.nonEmpty()),
	token: v.pipe(v.string(), v.nonEmpty()),
	insecure: v.optional(v.boolean(), false),
	href: v.optional(v.pipe(v.string(), v.url())),
	// Volumes à afficher, tous par défaut.
	storages: v.optional(v.array(v.string())),
	severity: Severity
});

const Http = v.pipe(v.string(), v.url());
const Secret = v.pipe(v.string(), v.nonEmpty());
const KeyedService = v.object({ url: Http, key: Secret, severity: Severity });
const LoginService = v.object({ url: Http, login: Secret, severity: Severity });

const Service = v.object({
	name: v.pipe(v.string(), v.nonEmpty()),
	mono: v.optional(v.string()),
	href: v.pipe(v.string(), v.url()),
	meta: v.optional(v.string()),
	// `false` : pas de surveillance. Par défaut, c'est `href` qui est testé.
	ping: v.optional(v.union([v.pipe(v.string(), v.url()), v.literal(false)])),
	metric: v.optional(v.string()),
	severity: Severity
});

const Widget = v.object({
	type: v.picklist(WIDGET_TYPES),
	col: v.pipe(v.number(), v.integer(), v.minValue(1)),
	row: v.optional(v.literal('bottom')),
	// Largeur en colonnes : au-delà de 1, la carte passe en bas du tableau.
	span: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	// Part de hauteur d'une carte extensible.
	grow: v.optional(v.pipe(v.number(), v.minValue(1))),
	// Hauteur en cases de la grille d'édition ; sans elle, la carte suit son contenu.
	height: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	// À côté de la carte précédente, sur la même rangée.
	beside: v.optional(v.boolean()),
	// `false` : un type du bloc central devient une carte seule, sans onglets.
	center: v.optional(v.boolean()),
	refresh: v.optional(v.pipe(v.number(), v.minValue(1))),
	options: v.optional(v.record(v.string(), v.unknown()))
});

const StatusRef = v.pipe(
	v.string(),
	v.regex(/^(service|check|guest):.+/, 'attendu : service:Nom, check:Nom ou guest:ID')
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

const Layout = v.object({
	columns: v.pipe(v.array(v.string()), v.minLength(1)),
	widgets: v.array(Widget)
});

export const ConfigSchema = v.object({
	title: v.optional(v.string(), 'Preemdesk'),
	// Image à la place du logo : adresse, ou chemin d'un fichier de `static/`.
	logo: v.optional(v.pipe(v.string(), v.regex(/^(https?:\/\/|\/)/))),
	locale: v.optional(v.string(), 'fr-FR'),
	appearance: v.optional(Appearance, {}),
	providers: v.optional(
		v.looseObject({
			proxmox: v.optional(Proxmox),
			sensors: v.optional(v.object({ url: Http })),
			sonarr: v.optional(KeyedService),
			radarr: v.optional(KeyedService),
			overseerr: v.optional(KeyedService),
			audiobookshelf: v.optional(KeyedService),
			tautulli: v.optional(KeyedService),
			qbittorrent: v.optional(LoginService),
			adguard: v.optional(LoginService),
			cloudflare: v.optional(
				v.object({ account: Secret, tunnel: Secret, key: Secret, severity: Severity })
			),
			portainer: v.optional(
				v.object({
					url: Http,
					key: Secret,
					insecure: v.optional(v.boolean(), false),
					ignore: v.optional(v.array(v.string())),
					severity: Severity
				})
			),
			frigate: v.optional(v.object({ url: Http, href: v.optional(Http), severity: Severity })),
			// Point de métriques de Caddy, jamais son API d'administration.
			caddy: v.optional(v.object({ url: Http }))
		}),
		{}
	),
	services: v.optional(
		v.array(v.object({ group: v.pipe(v.string(), v.nonEmpty()), items: v.array(Service) })),
		[]
	),
	topology: v.optional(Topology),
	layouts: v.object({
		desktop: Layout,
		// Disposition à partir de 2400 px de large ; sans elle, celle de bureau s'applique.
		wide: v.optional(Layout),
		mobile: v.optional(v.object({ widgets: v.array(v.string()) }), { widgets: [] })
	})
});

const SeverityValue = v.picklist(['critique', 'alerte', 'info']);
const EditedLayout = v.object({
	columns: v.pipe(
		v.array(v.pipe(v.string(), v.regex(/^(1fr|\d+(\.\d+)?rem)$/))),
		v.minLength(1),
		v.maxLength(6)
	),
	widgets: v.pipe(
		v.array(
			v.object({
				type: v.picklist(WIDGET_TYPES),
				col: v.pipe(v.number(), v.integer(), v.minValue(1)),
				row: v.optional(v.literal('bottom')),
				span: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
				grow: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(10))),
				height: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100))),
				beside: v.optional(v.boolean()),
				center: v.optional(v.boolean())
			})
		),
		v.maxLength(40)
	)
});

/** Tout ce que l'interface peut demander d'écrire : aucune source, aucune clé. */
export const EditsSchema = v.object({
	revision: v.number(),
	layouts: v.optional(
		v.object({
			desktop: v.optional(EditedLayout),
			wide: v.optional(v.nullable(EditedLayout)),
			mobile: v.optional(v.pipe(v.array(v.picklist(WIDGET_TYPES)), v.maxLength(40)))
		})
	),
	appearance: v.optional(Appearance),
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
