import Node from './node/Component.svelte';
import { meta as nodeMeta } from './node/meta.js';
import Guests from './guests/Component.svelte';
import { meta as guestsMeta } from './guests/meta.js';
import Storage from './storage/Component.svelte';
import { meta as storageMeta } from './storage/meta.js';
import Counters from './counters/Component.svelte';
import { meta as countersMeta } from './counters/meta.js';
import Services from './services/Component.svelte';
import { meta as servicesMeta } from './services/meta.js';
import Traffic from './traffic/Component.svelte';
import { meta as trafficMeta } from './traffic/meta.js';
import Flow from './flow/Component.svelte';
import { meta as flowMeta } from './flow/meta.js';
import Topology from './topology/Component.svelte';
import { meta as topologyMeta } from './topology/meta.js';
import Lan from './lan/Component.svelte';
import { meta as lanMeta } from './lan/meta.js';
import Tabs from './tabs/Component.svelte';
import { meta as tabsMeta } from './tabs/meta.js';
import PlexNow from './plex-now/Component.svelte';
import { meta as plexNowMeta } from './plex-now/meta.js';
import Cameras from './cameras/Component.svelte';
import { meta as camerasMeta } from './cameras/meta.js';
import Terminal from './terminal/Component.svelte';
import { meta as terminalMeta } from './terminal/meta.js';
import Alerts from './alerts/Component.svelte';
import { meta as alertsMeta } from './alerts/meta.js';
import Network from './network/Component.svelte';
import { meta as networkMeta } from './network/meta.js';
import Calendar from './calendar/Component.svelte';
import { meta as calendarMeta } from './calendar/meta.js';
import Requests from './requests/Component.svelte';
import Updates from './updates/Component.svelte';
import { meta as updatesMeta } from './updates/meta.js';
import Containers from './containers/Component.svelte';
import { meta as containersMeta } from './containers/meta.js';
import Backups from './backups/Component.svelte';
import { meta as backupsMeta } from './backups/meta.js';
import Indexers from './indexers/Component.svelte';
import { meta as indexersMeta } from './indexers/meta.js';
import Certificates from './certificates/Component.svelte';
import { meta as certificatesMeta } from './certificates/meta.js';
import Uptime from './uptime/Component.svelte';
import { meta as uptimeMeta } from './uptime/meta.js';
import Remote from './remote/Component.svelte';
import { meta as remoteMeta } from './remote/meta.js';
import Api from './api/Component.svelte';
import { meta as apiMeta } from './api/meta.js';
import { meta as requestsMeta } from './requests/meta.js';
import Ticker from './ticker/Component.svelte';
import { meta as tickerMeta } from './ticker/meta.js';
import Releases from './releases/Component.svelte';
import { meta as releasesMeta } from './releases/meta.js';
import Downloads from './downloads/Component.svelte';
import { meta as downloadsMeta } from './downloads/meta.js';
import Frame from './frame/Component.svelte';
import Security from './security/Component.svelte';
import Ai from './ai/Component.svelte';
import { meta as aiMeta } from './ai/meta.js';
import { meta as securityMeta } from './security/meta.js';
import { meta as frameMeta } from './frame/meta.js';
import Notes from './notes/Component.svelte';
import { meta as notesMeta } from './notes/meta.js';
import Ups from './ups/Component.svelte';
import { meta as upsMeta } from './ups/meta.js';
import Energy from './energy/Component.svelte';
import { meta as energyMeta } from './energy/meta.js';
import Speed from './speed/Component.svelte';
import { meta as speedMeta } from './speed/meta.js';
import Home from './home/Component.svelte';
import Router from './router/Component.svelte';
import { meta as routerMeta } from './router/meta.js';
import Switch from './switch/Component.svelte';
import { meta as switchMeta } from './switch/meta.js';
import { meta as homeMeta } from './home/meta.js';
import Facts from './facts/Component.svelte';
import { meta as factsMeta } from './facts/meta.js';
import Gallery from './gallery/Component.svelte';
import { meta as galleryMeta } from './gallery/meta.js';
import Weather from './weather/Component.svelte';
import { meta as weatherMeta } from './weather/meta.js';
import Links from './links/Component.svelte';
import { meta as linksMeta } from './links/meta.js';
import Printer3d from './printer3d/Component.svelte';
import { meta as printer3dMeta } from './printer3d/meta.js';
import Kvm from './kvm/Component.svelte';
import { meta as kvmMeta } from './kvm/meta.js';
import Sync from './sync/Component.svelte';
import { meta as syncMeta } from './sync/meta.js';
import Automations from './automations/Component.svelte';
import { meta as automationsMeta } from './automations/meta.js';
import Git from './git/Component.svelte';
import { meta as gitMeta } from './git/meta.js';

/**
 * @typedef {object} WidgetMeta
 * @property {string} type
 * @property {string} title
 * @property {string} [category] Sa rubrique dans la bibliothèque (`CARD_CATEGORIES`).
 * @property {string} [description] Une ligne sous son nom dans la bibliothèque.
 * @property {'probe' | 'live' | 'view' | 'home' | 'none'} family Sa place dans la vue en étiquettes : une sonde
 *   dans le dock (`probe`), dans le dock seulement s'il se passe quelque chose (`live`), un onglet au-dessus de la
 *   scène (`view`), à côté de Services dans l'accueil (`home`), ou absente (`none` : les alertes, le bandeau).
 * @property {{ min: { w: number, h: number }, default: { w: number, h: number } }} size Cases de grille.
 * @property {boolean} fill Occupe la hauteur restante de sa colonne.
 * @property {Record<string, unknown>} options Options et valeurs par défaut.
 */

/** @type {Record<string, { meta: WidgetMeta, Component: import('svelte').Component<any> }>} */
export const WIDGETS = {
	node: { meta: nodeMeta, Component: Node },
	guests: { meta: guestsMeta, Component: Guests },
	storage: { meta: storageMeta, Component: Storage },
	counters: { meta: countersMeta, Component: Counters },
	services: { meta: servicesMeta, Component: Services },
	traffic: { meta: trafficMeta, Component: Traffic },
	flow: { meta: flowMeta, Component: Flow },
	topology: { meta: topologyMeta, Component: Topology },
	lan: { meta: lanMeta, Component: Lan },
	tabs: { meta: tabsMeta, Component: Tabs },
	'plex-now': { meta: plexNowMeta, Component: PlexNow },
	cameras: { meta: camerasMeta, Component: Cameras },
	terminal: { meta: terminalMeta, Component: Terminal },
	alerts: { meta: alertsMeta, Component: Alerts },
	network: { meta: networkMeta, Component: Network },
	calendar: { meta: calendarMeta, Component: Calendar },
	releases: { meta: releasesMeta, Component: Releases },
	downloads: { meta: downloadsMeta, Component: Downloads },
	requests: { meta: requestsMeta, Component: Requests },
	updates: { meta: updatesMeta, Component: Updates },
	containers: { meta: containersMeta, Component: Containers },
	backups: { meta: backupsMeta, Component: Backups },
	indexers: { meta: indexersMeta, Component: Indexers },
	certificates: { meta: certificatesMeta, Component: Certificates },
	uptime: { meta: uptimeMeta, Component: Uptime },
	remote: { meta: remoteMeta, Component: Remote },
	security: { meta: securityMeta, Component: Security },
	ai: { meta: aiMeta, Component: Ai },
	api: { meta: apiMeta, Component: Api },
	frame: { meta: frameMeta, Component: Frame },
	notes: { meta: notesMeta, Component: Notes },
	ups: { meta: upsMeta, Component: Ups },
	energy: { meta: energyMeta, Component: Energy },
	ticker: { meta: tickerMeta, Component: Ticker },
	weather: { meta: weatherMeta, Component: Weather },
	facts: { meta: factsMeta, Component: Facts },
	gallery: { meta: galleryMeta, Component: Gallery },
	speed: { meta: speedMeta, Component: Speed },
	home: { meta: homeMeta, Component: Home },
	router: { meta: routerMeta, Component: Router },
	switch: { meta: switchMeta, Component: Switch },
	links: { meta: linksMeta, Component: Links },
	printer3d: { meta: printer3dMeta, Component: Printer3d },
	kvm: { meta: kvmMeta, Component: Kvm },
	sync: { meta: syncMeta, Component: Sync },
	automations: { meta: automationsMeta, Component: Automations },
	git: { meta: gitMeta, Component: Git }
};
