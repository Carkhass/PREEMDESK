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
	refresh: v.optional(v.pipe(v.number(), v.minValue(1))),
	options: v.optional(v.record(v.string(), v.unknown()))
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
			frigate: v.optional(v.object({ url: Http, href: v.optional(Http), severity: Severity }))
		}),
		{}
	),
	services: v.optional(
		v.array(v.object({ group: v.pipe(v.string(), v.nonEmpty()), items: v.array(Service) })),
		[]
	),
	layouts: v.object({
		desktop: v.object({
			columns: v.pipe(v.array(v.string()), v.minLength(1)),
			widgets: v.array(Widget)
		}),
		mobile: v.optional(v.object({ widgets: v.array(v.string()) }), { widgets: [] })
	})
});
