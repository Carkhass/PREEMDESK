import { PTZ_MOVES } from './frigate.js';
import { sendPtz } from './frigate-ptz.server.js';
import { muteAlerts } from './mute.js';
import { maintainAlerts } from '#lib/history/uptime.js';
import { currentMutes } from './mute.server.js';
import {
	configWidgets,
	openAddress,
	parseDataKey,
	cardInstances,
	cardSource,
	providerInstances,
	providersView,
	typeOfKey,
	sourcesProblem
} from '#lib/config/instances.js';
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
	CONFIG_DIR,
	canEditConfig,
	getConfig,
	readEventsHash,
	secretValues
} from '#lib/config/load.server.js';
import { activeWebhookAlerts, hasWebhookAlerts } from '#lib/events/webhook.server.js';
import { isErrorLine, maskSecrets } from '#lib/blackbox/logs.js';
import { noteFilesOf } from '#lib/notes.js';
import { promptHost } from '#lib/terminal/machines.js';
import { notesDir, readNotes } from './notes.server.js';
import { emptyEntry, readEntry, within } from './widget-cache.js';
import {
	applyAlertsToServices,
	buildAlerts,
	containersAlert,
	createAlertTracker,
	severityOf,
	stuckTorrentsAlert,
	tileOf
} from './alerts.js';
import { caddyRoutes, createCaddy } from './caddy.js';
import { eventLines, lastSnapshot, startEvents } from './events.server.js';
import { tickerItems } from './events.js';
import { language, locale, t } from '#lib/i18n/t.js';
import { createFeeds, parsePhrases } from './feeds.js';
import { builtinPhrases } from '#lib/widgets/ticker/choom.js';
import { SPEED_ID, SPEED_MEASURES, speedState } from './speedtest.server.js';
import { createSpeedSource } from './speedsources.js';
import { LATENCY_MEASURES, latencyId, latencyTargetsOf, measureLatency } from './latency.js';
import { createFrigate } from './frigate.js';
import { request } from './http.server.js';
import { applyMetrics, createPing } from './http-ping.js';
import { jsonClient } from './json.js';
import { createMedia } from './media.js';
import { fetchMockWidgets } from './mock.js';
import { createNetwork, tunnelRoutes } from './network.js';
import {
	containerRows,
	createContainerTraffic,
	createContainerUsage,
	createContainerReader,
	createDocker,
	createDockerTraffic,
	createDockerUsage,
	createPortainer,
	planContainers,
	tunnelClients,
	watchedContainers,
	withLabelled
} from './portainer.js';
import { createProxmox } from './proxmox.js';
import { parseMachine, trafficMachinesOf } from '#lib/widgets/traffic/machines.js';
import {
	INTERFACE_MEASURES,
	interfaceHistoryId,
	parseInterface,
	speedInterfacesOf
} from '#lib/widgets/speed/interfaces.js';
import { createUnraid } from './unraid.js';
import { createNodeExporter } from './node-exporter.js';
import { createGlances, glancesFill } from './glances.js';
import { createTrueNAS } from './truenas.js';
import { truenasLink } from './truenas-rpc.server.js';
import { createSynology } from './synology.js';
import { createSeerr } from './seerr.js';
import { createUpdates } from './updates.js';
import { createPbs, joinBackups } from './backups.js';
import { createProwlarr, indexersAlert } from './prowlarr.js';
import { createUptimeKuma, uptimeKumaAlert } from './uptimekuma.js';
import { createGatus } from './gatus.js';
import { createIcal } from './ical.js';
import { createBeszel } from './beszel.js';
import { createCrowdsec } from './crowdsec.js';
import { createScrutiny } from './scrutiny.js';
import { createRemote } from './remote.js';
import { createReader } from './reader.js';
import { apiAlert, apiCardsOf, apiTree, createApi, pickApi } from './api.js';
import { siteOrigins, mapCertificates } from './certificates.js';
import { createNpm, createTraefik } from './proxies.js';
import { certificatesOf } from '#lib/frame.server.js';
import { frameOrigins } from '#lib/frame.js';
import { heatRule, judgeHeat } from './heat.js';
import { wudHeaders } from '#lib/sources/wud.js';
import { keepLoads } from '#lib/history/loads.server.js';
import { archiveOf, startRecorder } from '#lib/history/recorder.server.js';
import { recordedTraffic } from '#lib/history/archive.js';
import { rangeOf } from '#lib/widgets/traffic/time.js';
import { firstOptions } from '#lib/widgets/layout.js';
import { createQbittorrent } from './qbittorrent.js';
import { createDownloader } from './downloaders.js';
import { createNut } from './nut.server.js';
import { readApcupsd } from './apcupsd.server.js';
import { createShelly } from './shelly.js';
import { buildEnergyData, extractHaPowerItems, resolveTariff, tariffSettings } from './energy.js';
import { readEnergyTotals, recordEnergySample } from './energy.server.js';
import { createWeather } from './weather.js';
import { createFacts } from './facts.js';
import { createGallery } from './gallery.server.js';
import {
	createHomeAssistant,
	createHomeCatalog,
	entitySpecs,
	wantedEntities
} from './homeassistant.js';
import { createHmac, randomBytes } from 'node:crypto';
import { createFreebox, createFreeboxPorts, freeboxClient } from './freebox.server.js';
import { createRouter } from './routers.js';
import { nameDevices, routerCard } from './devices.js';
import { lanScene } from './lan.js';
import { createSnmp } from './snmp.server.js';
import { parseHostPort, switchCard } from './snmp.js';
import { createZabbix, zabbixAlerts } from './zabbix.js';
import { refreshTable } from '#lib/widgets/refresh.js';
import { groupByManager } from './managers.js';
import { switchedOff } from './switched-off.js';
import { createRates } from './rates.js';
import { findCluster, guestsByHost } from './cluster.js';
import { knownCluster, rememberCluster } from './cluster.server.js';
import { machineRows } from './zoom.js';
import { MERGERS } from './merge.js';
import { createSensors } from './sensors.js';
import {
	buildGraph,
	diffGraph,
	discoverGraph,
	ipOfUrl,
	joinGuests,
	otherHost,
	renameTwins
} from './graph.js';
import { containerOfUrl, dockerHostIp, hostOfUrl, placeResolver } from './places.js';
import { assistantState } from '#lib/assistant/chat.server.js';
import { areActionsOn } from '#lib/actions/wake.server.js';
import { readKvmInstance, readPrinterInstance } from './hardware.server.js';
import { mergeKvms } from './kvm.js';
import { mergePrinters } from './printer3d.js';
import { mergeBackupCards } from './backups-ext.js';
import { readExternalBackup } from './backups-ext.server.js';
import { mergeSync } from './sync.js';
import { readSyncInstance } from './sync.server.js';
import { mergeAutomations } from './automations.js';
import { readAutomationInstance } from './automations.server.js';
import { mergeOllama } from './ollama.js';
import { readOllamaInstance } from './ollama.server.js';
import { createIncus, createXcpng } from './incus-xcpng.server.js';
import { createGitHub } from './github.server.js';
import { gitViewOf } from '#lib/widgets/git/views.js';
import { hiddenOf } from '#lib/widgets/fields.js';
import { wgeasyHeaders } from '#lib/sources/wgeasy.server.js';
import { domainsOf } from './certificates.server.js';

/** Une alerte critique en cours, d'après la carte Alertes et son cache (données réelles seulement). */
async function criticalAlert() {
	try {
		const result = await fetchWidget('alerts');
		return (
			result?.source === 'live' &&
			(result.data?.alerts ?? []).some((/** @type {any} */ alert) => alert.severity === 'critical')
		);
	} catch {
		return false;
	}
}

/** Les fichiers de phrases lus, gardés tant qu'ils ne changent pas. @type {Map<string, { stamp: string, lines: string[] }>} */
const phraseFiles = new Map();
/** Au-delà, un fichier de phrases est ignoré : 256 Ko, des milliers de lignes. */
const MAX_PHRASE_BYTES = 256 * 1024;

/**
 * Les phrases d'un fichier à côté de la config, relu seulement s'il a changé.
 * Absent : repli sur le pack intégré (`choom.txt`, `choom.fr.txt`, `choom.en.txt`) dans la langue active.
 * @param {string} file Un nom sans dossier, vérifié par le schéma.
 * @param {string} [locale]
 */
function phrasesIn(file, locale) {
	const full = join(CONFIG_DIR, file);
	try {
		const { mtimeMs, size } = statSync(full);
		if (size > MAX_PHRASE_BYTES) return [];
		const stamp = `${mtimeMs}:${size}`;
		const hit = phraseFiles.get(full);
		if (hit?.stamp === stamp) return hit.lines;
		const lines = parsePhrases(readFileSync(full, 'utf8'));
		phraseFiles.set(full, { stamp, lines });
		return lines;
	} catch {
		return builtinPhrases(file, locale) ?? [];
	}
}
/** Secondes entre deux rafraîchissements, sauf `refresh` dans la config. */
/** Mode léger : une image de caméra toutes les 30 s au lieu de 10 (15 à 30 Ko chacune, par caméra). */
const LIGHT_CAMERA_FACTOR = 3;

const DEFAULT_STALLED_DAYS = 30;
/** Les services qui peuvent tenir les cartes Nœud, Invités et Stockage. */
/** Le nom d'une box ou d'un routeur dans ses alertes. */
const ROUTER_NAMES = {
	freebox: 'Freebox',
	opnsense: 'OPNsense',
	unifi: 'UniFi',
	openwrt: 'OpenWrt',
	pfsense: 'pfSense',
	mikrotik: 'MikroTik'
};
const HYPERVISORS = [
	'proxmox',
	'unraid',
	'node-exporter',
	'glances',
	'truenas',
	'synology',
	'beszel',
	'incus',
	'xcpng'
];
/** Les machines dont Preemdesk tient lui-même l'historique de Ressources, et leur nom sur la carte. */
const RECORDED = /** @type {const} */ ({
	unraid: 'Unraid',
	'node-exporter': 'Linux',
	glances: 'Glances',
	truenas: 'TrueNAS',
	synology: 'Synology'
});
/** @param {string} kind @returns {kind is keyof typeof RECORDED} */
const isRecorded = (kind) => kind in RECORDED;
/** Ce que Preemdesk garde de chacune : Node Exporter donne aussi l'attente disque. */
const MEASURES_OF = {
	unraid: undefined,
	'node-exporter': ['cpu', 'ram', 'io'],
	glances: ['cpu', 'ram', 'io'],
	truenas: undefined,
	synology: undefined
};
const SHARED_TTL_MS = 15000;
const COUNTERS_TTL_MS = 120000;
const GRAPH_TTL_MS = 8000;
const DISCOVERY_TTL_MS = 300000;
/** Sans nouvelle demande, une machine ouverte dans Flux cesse d'être relevée en détail. */
const ZOOM_MS = 60000;

/**
 * Ajoute aux données d'une carte le nom de la source qui les donne : Hyperviseur, Stockage et Invités le
 * montrent dans leur titre, puisqu'ils peuvent venir de Proxmox comme d'Unraid.
 * @param {() => Promise<any>} load
 * @param {string} name
 */
const withSource = (load, name) => async () => ({ ...(await load()), source: name });

/** La charge par cœur, ou le total seul, comme les crêtes la tracent. @param {any} reading */
const loadsOf = (reading) => (reading?.cores?.length ? reading.cores : [reading?.cpu]);

/**
 * Garde la charge que la carte Hyperviseur vient de lire et lui rend les derniers relevés de sa machine :
 * ses crêtes en repartent au chargement de la page.
 * @param {() => Promise<any>} load
 */
const withLoads = (load) => async () => {
	const data = await load();
	return data?.source ? { ...data, loadHistory: keepLoads(data.source, loadsOf(data)) } : data;
};

/**
 * Invités dont l'arrêt ne doit pas se voir comme une panne : déclarés éteints ou non surveillés.
 * Un nœud peut les nommer par son identifiant ou par le numéro de l'invité qu'il représente.
 * @param {any} topology
 * @returns {string[]}
 */
function quietGuests(topology) {
	const ids = [...(topology?.switchedOff ?? []), ...(topology?.unwatched ?? [])];
	const nodes = topology?.nodes ?? [];
	return ids.flatMap((id) => {
		const node = nodes.find((/** @type {any} */ item) => item.id === id);
		const extra = [node?.guest, node?.status].filter(Boolean);
		return [id, ...extra];
	});
}

/**
 * Où tourne chaque service et à quel nom il répond, d'après la section `services` de la config.
 * @param {any[] | undefined} groups
 * @param {(url: unknown) => string} [resolve] L'IP derrière une adresse, nom de conteneur compris.
 * @returns {{ name: string, severity?: string, host?: string, ip?: string }[]}
 */
function hostedServices(groups, resolve = (url) => ipOfUrl(/** @type {any} */ (url))) {
	/** @param {unknown} url */
	const hostOf = (url) => {
		try {
			return new URL(String(url)).hostname;
		} catch {
			return undefined;
		}
	};
	return (groups ?? []).flatMap((group) =>
		group.items.map((/** @type {any} */ item) => ({
			name: item.name,
			severity: item.severity,
			host: hostOf(item.href),
			ip: resolve(typeof item.ping === 'string' ? item.ping : item.href)
		}))
	);
}

/**
 * @typedef {{
 *   revision: number,
 *   sources: Record<string, (range?: string) => Promise<any>>,
 *   frigate: ReturnType<typeof createFrigate> | null,
 *   media: ReturnType<typeof createMedia>,
 *   proposal: (() => Promise<any>) | null,
 *   lanDevices: (() => Promise<any>) | null,
 *   zoom: ((ip: string) => Promise<{ rows: import('./zoom.js').ZoomRow[], more: number }>) | null,
 *   homeCatalog: (() => Promise<{ id: string, name: string, domain: string }[]>) | null,
 *   apiTree: (() => Promise<ReturnType<typeof apiTree>>) | null,
 *   recheck: () => void,
 *   blackbox: {
 *     chain: () => import('./impact.js').Link[],
 *     handles: () => Promise<{ name: string, id: string, environment: number, imageId?: string, label: string }[]>,
 *     reader: ReturnType<typeof createContainerReader> | null
 *   },
 *   places: () => Promise<{ dockerIp: string, resolve: (url: unknown) => string }>,
 *   proxmox: ReturnType<typeof createProxmox> | null,
 *   unraid: ReturnType<typeof createUnraid> | null,
 *   'node-exporter': ReturnType<typeof createNodeExporter> | null,
 *   glances: ReturnType<typeof createGlances> | null,
 *   truenas: ReturnType<typeof createTrueNAS> | null,
 *   synology: ReturnType<typeof createSynology> | null,
 *   cache: Map<string, import('./widget-cache.js').CacheEntry>,
 *   instances: import('#lib/config/instances.js').Instance[],
 *   views: Map<string, Omit<Sources, 'instances' | 'views' | 'key'>>,
 *   key: string
 * }} Sources
 */

/** @type {Sources | undefined} */
let current;

/** Sur `globalThis` : les « vu » survivent à un rechargement de la config. */
const holder = /** @type {any} */ (globalThis);
holder.__preemdeskAlerts ??= createAlertTracker();
const tracker = /** @type {ReturnType<typeof createAlertTracker>} */ (holder.__preemdeskAlerts);

/**
 * Évite d'interroger deux fois un service pour deux widgets voisins.
 * @template T
 * @param {() => Promise<T>} load
 * @param {number} [ttl]
 * @returns {(() => Promise<T>) & { forget: () => void }}
 */
function shared(load, ttl = SHARED_TTL_MS) {
	/** @type {{ at: number, value: Promise<T> } | undefined} */
	let hit;
	const read = () => {
		if (hit && Date.now() - hit.at < ttl) return hit.value;
		const value = load();
		hit = { at: Date.now(), value };
		value.catch(() => (hit = undefined));
		return value;
	};
	// Oublie le dernier relevé : le prochain appel relève pour de vrai (bouton ↻ de Services).
	return Object.assign(read, { forget: () => (hit = undefined) });
}

/**
 * La lecture d'une source `api`, une par source et par révision de la config : la carte de chaque source et
 * les alertes, qui les lisent toutes, partagent la même réponse.
 * @type {Map<string, () => Promise<any>>}
 */
const API_READERS = new Map();
/**
 * @param {number} revision @param {string} name @param {any} config
 * @param {(url: string, options?: any) => Promise<any>} json
 */
function apiReader(revision, name, config, json) {
	const key = `${revision}:${name}`;
	let read = API_READERS.get(key);
	if (!read) {
		for (const old of API_READERS.keys())
			if (!old.startsWith(`${revision}:`)) API_READERS.delete(old);
		read = shared(createApi(config, json, name), 20000);
		API_READERS.set(key, read);
	}
	return read;
}

/**
 * Une galerie par source, tant que ses réglages ne changent pas : enregistrer autre chose ne refait pas le tirage du
 * jour. La carte en donne la liste, la route des images les y cherche.
 * @type {Map<string, { settings: string, gallery: ReturnType<typeof createGallery> }>}
 */
const GALLERIES = new Map();
/** @param {string} name @param {any} config */
function galleryOf(name, { sourceName: _name, kind: _kind, ...config }) {
	const settings = JSON.stringify(config);
	let kept = GALLERIES.get(name);
	if (kept?.settings !== settings) {
		kept = { settings, gallery: createGallery(config, request, jsonClient(request)) };
		GALLERIES.set(name, kept);
	}
	return kept.gallery;
}

/**
 * La lecture d'une source `snmp`, une par source et par révision de la config : la carte Switch,
 * les tuiles Services et les alertes partagent le même relevé et le même historique de compteurs.
 * @type {Map<string, () => Promise<any>>}
 */
const SNMP_READERS = new Map();
/**
 * @param {number} revision @param {string} name @param {any} config
 */
function snmpReader(revision, name, config) {
	const key = `${revision}:${name}`;
	let read = SNMP_READERS.get(key);
	if (!read) {
		for (const old of SNMP_READERS.keys())
			if (!old.startsWith(`${revision}:`)) SNMP_READERS.delete(old);
		read = shared(createSnmp(config, name), 5000);
		SNMP_READERS.set(key, read);
	}
	return read;
}

/**
 * L'identifiant d'un appareil dans la scène du réseau : stable tant que le serveur tourne, sans rien dire de son
 * adresse MAC, qui reste ici.
 */
const LAN_KEY = randomBytes(16);
/** @param {string} mac */
export const lanId = (mac) =>
	createHmac('sha256', LAN_KEY).update(mac).digest('base64url').slice(0, 12);

/**
 * La lecture d'une source `zabbix`, une par instance et par révision de la config : la carte Alertes
 * et les tuiles Services partagent la même réponse.
 * @type {Map<string, () => Promise<any>>}
 */
const ZABBIX_READERS = new Map();
/**
 * @param {number} revision @param {string} name @param {any} config
 * @param {(url: string, options?: any) => Promise<any>} json
 */
function zabbixReader(revision, name, config, json) {
	const key = `${revision}:${name}`;
	let read = ZABBIX_READERS.get(key);
	if (!read) {
		for (const old of ZABBIX_READERS.keys())
			if (!old.startsWith(`${revision}:`)) ZABBIX_READERS.delete(old);
		read = shared(createZabbix(config, json, name).read, 20000);
		ZABBIX_READERS.set(key, read);
	}
	return read;
}

/**
 * Un lecteur GitHub par instance et par révision : cache serveur, ETag 304 et pause quota partagés entre la carte
 * Git et les alertes.
 * @type {Map<string, ReturnType<typeof createGitHub>>}
 */
const GITHUB_READERS = new Map();
/**
 * @param {number} revision
 * @param {string} name
 * @param {any} config
 */
function githubReader(revision, name, config) {
	const key = `${revision}:${name}`;
	let reader = GITHUB_READERS.get(key);
	if (!reader) {
		for (const old of GITHUB_READERS.keys())
			if (!old.startsWith(`${revision}:`)) GITHUB_READERS.delete(old);
		reader = createGitHub({ ...config, sourceName: name });
		GITHUB_READERS.set(key, reader);
	}
	return reader;
}

/**
 * Une source en panne ne doit pas empêcher les autres d'alimenter alertes et journal.
 * @template T
 * @param {(() => Promise<T>) | undefined} load
 * @returns {Promise<T | null>}
 */
async function optional(load) {
	if (!load) return null;
	try {
		return await load();
	} catch {
		return null;
	}
}

/** Le dernier stockage lu de chaque genre de source, et son adresse. @type {Map<string, { url: unknown, read: any }>} */
const STORAGE_READS = new Map();

/**
 * Ce que les alertes savent des disques d'une source : sa lecture, sinon la précédente. Un relevé manqué n'est pas
 * une guérison. Pour les alertes seulement : la carte Stockage, elle, dit que la source ne répond pas.
 * @param {string} kind
 * @param {{ url?: unknown } | undefined} config Sans config (source retirée ou éteinte exprès), rien ne se garde.
 * @param {any} read `null` : elle n'a pas répondu.
 */
function lastStorage(kind, config, read) {
	if (read && config) STORAGE_READS.set(kind, { url: config.url, read });
	else if (!config || STORAGE_READS.get(kind)?.url !== config.url) STORAGE_READS.delete(kind);
	return read ?? STORAGE_READS.get(kind)?.read ?? null;
}

/**
 * Empreinte des parties de la config qui influencent réellement les données relevées par les sources.
 * Les options d'affichage (apparence, ordre des services, taille/tri/socles de Services, vue Stockage,
 * vue CPU/RAM, positions de cartes, noms/labels de desks) ne changent aucune donnée : les modifier
 * préserve tout le cache serveur au lieu de relancer tous les relevés.
 * @param {any} config
 */
export function sourcesCacheKey(config) {
	const widgets = configWidgets(config);
	const layoutData = config.layouts
		? {
				alerts: firstOptions(config.layouts, 'alerts'),
				api: widgets
					.filter((/** @type {any} */ w) => w.type === 'api')
					.map((/** @type {any} */ w) => ({ sources: w.sources, options: w.options })),
				home: entitySpecs(widgets),
				traffic: trafficMachinesOf(config),
				speed: speedInterfacesOf(config)
			}
		: config.layouts;
	return JSON.stringify({
		...config,
		appearance: null,
		serviceOrder: null,
		layouts: layoutData
	});
}

/**
 * Les sources par défaut : la première de chaque service. Reconstruites à chaque révision de la config.
 * @returns {Sources}
 */
function sources() {
	const { config, revision } = getConfig();
	if (current?.revision === revision) return current;
	const key = sourcesCacheKey(config);
	if (current?.key === key) {
		current.revision = revision;
		return current;
	}
	const instances = cardInstances(config.providers);
	current = {
		...build(config, revision, providersView(instances), new Set()),
		instances,
		views: new Map(),
		key
	};
	return current;
}

/** Les noms des sources d'un service (`proxmox`…), dans l'ordre du YAML. @param {string} kind */
export const sourceNames = (kind) =>
	sources()
		.instances.filter((item) => item.kind === kind)
		.map((item) => item.name);

/**
 * Le cluster d'une source Proxmox, d'après la dernière lecture réussie de chacune.
 * @param {string} source
 */
export const clusterOf = (source) =>
	findCluster(
		source,
		sources()
			.instances.filter((item) => item.kind === 'proxmox')
			.map(({ name, config }) => ({ source: name, node: config.node, url: config.url })),
		knownCluster
	);

/**
 * Les sources d'une carte qui choisit les siennes (`sources: [pve-garage]`), construites à la demande.
 * @param {string[]} names
 * @returns {Omit<Sources, 'instances' | 'views' | 'key'>}
 */
function sourcesFor(names) {
	const base = sources();
	const id = names.join('+');
	let built = base.views.get(id);
	if (!built) {
		const { config, revision } = getConfig();
		const named = new Set(
			names.map((name) => base.instances.find((item) => item.name === name)?.kind ?? '')
		);
		built = build(config, revision, providersView(base.instances, names), named, names);
		base.views.set(id, built);
	}
	return built;
}

/**
 * @typedef {{
 *   main: string,
 *   proxmox?: { name: string, client: ReturnType<typeof createProxmox> },
 *   unraid?: { name: string, client: ReturnType<typeof createUnraid> },
 *   'node-exporter'?: { name: string, client: ReturnType<typeof createNodeExporter> },
 *   glances?: { name: string, client: ReturnType<typeof createGlances> },
 *   truenas?: { name: string, client: ReturnType<typeof createTrueNAS> },
 *   synology?: { name: string, client: ReturnType<typeof createSynology> }
 * }} TrafficOwn
 * Les sources d'une vue que la carte Ressources lit d'abord, leurs clients déjà construits, et sa
 * première machine.
 */

/**
 * Le client d'une source par son nom, s'il est de ce service : celui de la vue en cours quand c'est la
 * sienne, sinon celui de sa propre vue.
 * @template {'proxmox' | 'unraid' | 'node-exporter' | 'glances' | 'truenas' | 'synology'} K
 * @param {K} kind
 * @param {string} name
 * @param {TrafficOwn} own
 * @returns {NonNullable<TrafficOwn[K]>['client'] | null}
 */
function clientNamed(kind, name, own) {
	const mine = own[kind];
	if (mine?.name === name) return mine.client;
	const instance = sources().instances.find((item) => item.name === name);
	return instance?.kind === kind ? /** @type {any} */ (sourcesFor([name])[kind]) : null;
}

/**
 * Les machines que Preemdesk relève lui-même pour la carte Ressources : chaque source Unraid ou Node
 * Exporter déclarée, puisqu'aucune ne garde d'historique (`#lib/history`).
 * @returns {import('#lib/history/recorder.server.js').Target[]}
 */
function historyTargets() {
	const machines = sources().instances.flatMap(({ name, kind }) => {
		if (!isRecorded(kind)) return [];
		const client = sourcesFor([name])[kind];
		if (!client) return [];
		/** @type {() => Promise<any>} */
		const sample = async () => {
			const values = await client.sample();
			// Page fermée, les crêtes de la carte continuent de se remplir.
			keepLoads(name, loadsOf(values), { fill: true });
			return values;
		};
		return [{ id: name, measures: MEASURES_OF[kind], sample }];
	});
	// La latence de chaque cible, deux fois par minute : la dernière mesure sert aussi au chiffre du moment.
	const latency = latencyTargetsOf(getConfig().config).map((target) => ({
		id: latencyId(target.name),
		measures: LATENCY_MEASURES,
		sample: () => measureLatency(target)
	}));
	// Le débit de chaque interface qu'une carte Débit nomme, deux fois par minute.
	const interfaces = speedInterfacesOf(getConfig().config).map((id) => ({
		id: interfaceHistoryId(id),
		measures: INTERFACE_MEASURES,
		sample: () => interfaceRate(id)
	}));
	// Chaque onduleur, page fermée aussi : sa lecture tient elle-même son historique, rien à ajouter ici.
	const upses = sources()
		.instances.filter((item) => item.kind === 'nut' || item.kind === 'apcupsd')
		.map(({ name }) => ({
			id: `nut-${name}`,
			sample: async () => {
				await sourcesFor([name]).sources.ups?.();
				return null;
			}
		}));
	const hasEnergy = Boolean(sources().sources.energy);
	const energy = hasEnergy
		? [
				{
					id: 'energy-total',
					measures: ['watts'],
					sample: async () => {
						const data = await sources().sources.energy?.();
						return data ? { watts: data.totalWatts } : null;
					}
				}
			]
		: [];
	return [...machines, ...latency, ...interfaces, ...upses, ...energy];
}

/**
 * Le débit du moment d'une interface, en octets par seconde : une interface d'une machine Node Exporter, la
 * sortie d'un nœud Proxmox (son rrd) ou la ligne d'une Freebox. `null` pour une interface inconnue.
 * @param {string} id
 * @returns {Promise<{ down: number | null, up: number | null } | null>}
 */
async function interfaceRate(id) {
	const parsed = parseInterface(id);
	const instance = parsed && sources().instances.find((item) => item.name === parsed.source);
	if (!parsed || !instance) return null;
	const view = sourcesFor([instance.name]);
	if ((instance.kind === 'node-exporter' || instance.kind === 'glances') && parsed.device) {
		const links = await view[instance.kind]?.links();
		const link = links?.find((item) => item.device === parsed.device);
		return link ? { down: link.down, up: link.up } : null;
	}
	if (instance.kind === 'proxmox' && !parsed.device) return (await view.proxmox?.link()) ?? null;
	if (instance.kind === 'freebox' && !parsed.device) {
		const router = await view.sources.router?.();
		return router ? { down: router.down ?? null, up: router.up ?? null } : null;
	}
	return null;
}

/**
 * Ce que le bloc INTERFACES propose à cocher : chaque interface de chaque machine Node Exporter, la sortie de
 * chaque nœud Proxmox, la ligne de chaque Freebox.
 */
async function interfaceChoices() {
	const lists = await Promise.all(
		sources().instances.map(async ({ name, kind }) => {
			const view = sourcesFor([name]);
			if (kind === 'node-exporter' || kind === 'glances') {
				const client = view[kind];
				if (!client) return [];
				const [links, about] = await Promise.all([optional(client.links), optional(client.about)]);
				return (links ?? []).map((link) => ({
					id: `${name}:${link.device}`,
					name: link.device,
					note: about?.name ?? name
				}));
			}
			if (kind === 'proxmox') return [{ id: name, name, note: t('sortie du nœud Proxmox') }];
			if (kind === 'freebox') return [{ id: name, name: 'Freebox', note: t('ligne') }];
			return [];
		})
	);
	return lists.flat();
}

/**
 * Le bloc INTERFACES : chaque interface que les cartes Débit nomment, son débit du moment et ses courbes, et
 * ce qu'on peut cocher.
 * @param {any} config
 * @param {number} hours
 * @param {number} now En secondes.
 */
async function speedInterfaces(config, hours, now) {
	const named = speedInterfacesOf(config);
	const choices = await interfaceChoices();
	const list = await Promise.all(
		named.map(async (id) => {
			const archive = archiveOf(interfaceHistoryId(id), INTERFACE_MEASURES);
			const { down, up } = archive.series(hours, now);
			const choice = choices.find((item) => item.id === id);
			return {
				id,
				name: choice?.name ?? id,
				note: choice?.note ?? 'introuvable',
				now: await optional(() => interfaceRate(id)),
				down,
				up
			};
		})
	);
	return { list, choices };
}

/**
 * Le chiffre du moment d'une cible : sa dernière minute mesurée, tirée de l'historique (il survit à tout).
 * @param {import('#lib/history/archive.js').Archive} archive
 * @param {number} now
 */
function latestLatency(archive, now) {
	const { ms, jitter, loss } = archive.series(1, now);
	for (let i = loss.length - 1; i >= 0; i--) {
		if (loss[i] !== null) return { ms: ms[i], jitter: jitter[i], loss: loss[i] };
	}
	return null;
}

/**
 * La carte Débit : chaque cible de latence, son chiffre du moment et ses courbes sur 24 h ; le débit, du test de
 * Preemdesk (`speedtest:`), sinon d'un outil de test déclaré comme source.
 * @param {any} config
 * @param {(() => Promise<any>) | null} [source] Speedtest Tracker ou MySpeed.
 */
async function speedData(config, source = null) {
	startHistory();
	const now = Math.floor(Date.now() / 1000);
	const targets = latencyTargetsOf(config).map((target) => ({
		target,
		archive: archiveOf(latencyId(target.name), LATENCY_MEASURES)
	}));
	// Un historique jeune s'affiche sur la durée qu'il couvre : 1 h, puis 6 h, puis 24 h, jamais une courbe vide.
	const oldest = Math.min(now, ...targets.map(({ archive }) => archive.since() ?? now));
	const age = (now - oldest) / 3600;
	const hours = age < 1 ? 1 : age < 6 ? 6 : 24;
	const tests = archiveOf(SPEED_ID, SPEED_MEASURES);
	const interfaces = await speedInterfaces(config, hours, now);
	// Le débit des 30 derniers jours, test après test : la tendance de la ligne.
	const month = tests.series(24 * 30, now);
	return {
		hours,
		speedtest: config.speedtest
			? {
					...speedState(),
					every: config.speedtest.every ?? 24,
					down: month.down,
					up: month.up
				}
			: source
				? await source().catch((error) => ({
						last: null,
						down: [],
						up: [],
						running: false,
						every: null,
						error: error instanceof Error ? error.message : t('injoignable')
					}))
				: null,
		targets: targets.map(({ target, archive }) => {
			const { times, ms, loss } = archive.series(hours, now);
			return {
				name: target.name,
				host: `${target.host}:${target.port}`,
				now: latestLatency(archive, now),
				times,
				ms,
				loss,
				since: archive.since()
			};
		}),
		interfaces: interfaces.list,
		interfaceChoices: interfaces.choices
	};
}

/** Lance le relevé de fond des historiques que Preemdesk tient lui-même. */
export function startHistory() {
	startRecorder(historyTargets);
}

/**
 * Les courbes d'une machine que Preemdesk relève (Unraid, Node Exporter). Son nom et sa description se
 * gardent avec l'historique : ils restent quand la machine ne répond plus.
 * @param {string} name
 * @param {{ about: () => Promise<{ name: string, note: string }> }} client
 * @param {keyof typeof RECORDED} kind
 * @param {string} range
 */
async function recordedMachineTraffic(name, client, kind, range) {
	startHistory();
	const archive = archiveOf(name, MEASURES_OF[kind]);
	const about = await optional(client.about);
	if (about) archive.describe(about);
	return recordedTraffic(
		archive,
		rangeOf(range),
		{ name, kind: RECORDED[kind] },
		Math.floor(Date.now() / 1000)
	);
}

/**
 * Les courbes d'une machine par son identifiant : le nœud ou un invité d'une source Proxmox, ou une
 * source Unraid. `null` pour une machine inconnue.
 * @param {string} id
 * @param {TrafficOwn} own
 * @param {string} range
 */
async function machineTraffic(id, own, range) {
	const machine = parseMachine(id);
	if (!machine) return null;
	const proxmox = clientNamed('proxmox', machine.source, own);
	if (proxmox) {
		if (!machine.vmid) return proxmox.traffic(range);
		try {
			return await proxmox.guestTraffic(machine.vmid, range);
		} catch (error) {
			// Sa source est en panne : un autre nœud du même cluster lit le même invité.
			for (const { source } of clusterOf(machine.source)?.members ?? []) {
				if (source === machine.source || !clusterOf(source)?.sure) continue;
				const twin = clientNamed('proxmox', source, own);
				const read = await optional(async () => twin?.guestTraffic(machine.vmid, range));
				if (read) return read;
			}
			throw error;
		}
	}
	if (machine.vmid) return null;
	for (const kind of Object.keys(RECORDED)) {
		const client = clientNamed(/** @type {keyof typeof RECORDED} */ (kind), machine.source, own);
		if (client) {
			return recordedMachineTraffic(
				machine.source,
				client,
				/** @type {keyof typeof RECORDED} */ (kind),
				range
			);
		}
	}
	return null;
}

/**
 * Ce que la carte Ressources propose à cocher : le nœud et les invités de chaque source Proxmox, et
 * chaque source Unraid. Un invité de cluster se propose une fois, sous le nœud qui le porte ; `twins` garde ses
 * autres identifiants, qu'une carte a pu écrire.
 * @param {TrafficOwn} own
 */
async function trafficChoices(own) {
	const lists = await Promise.all(
		sources().instances.map(async ({ name, kind }) => {
			if (isRecorded(kind)) {
				const client = clientNamed(kind, name, own);
				if (!client) return [];
				const about = await optional(client.about);
				const label =
					about?.name ?? archiveOf(name, MEASURES_OF[kind]).meta.name ?? name.toUpperCase();
				return [{ id: name, name: label, kind: RECORDED[kind], running: true, source: name }];
			}
			if (kind !== 'proxmox') return [];
			return (await optional(clientNamed('proxmox', name, own)?.machines)) ?? [];
		})
	);
	const reads = sources().instances.map(({ name: source, kind }, i) => ({
		source,
		// Après toutes les lectures : la dernière lue peut dire à qui sont les invités de la première.
		cluster: kind === 'proxmox' ? clusterOf(source) : null,
		own: lists[i].flatMap((item) =>
			kind !== 'proxmox' ? [item] : item.id ? [] : [{ ...item, id: source, source }]
		),
		guests: kind === 'proxmox' && lists[i].length ? lists[i].filter((item) => item.id) : undefined
	}));
	// Les invités d'un nœud qui ne répond pas : aucun autre ne lit leurs courbes, ils ne se proposent pas.
	const hosted = guestsByHost(reads).map((list, i) =>
		list.filter(({ home }) => !home || home === reads[i].source)
	);
	return reads.flatMap(({ source, own: machines }, i) => [
		...machines,
		...hosted[i].map(({ guest: { node, ...guest }, read, first, sure }) => {
			const owner = sure ? first : read.source;
			const twins = (read.cluster?.members ?? [])
				.filter((member) => member.source !== owner)
				.map((member) => `${member.source}/${guest.id}`);
			return {
				...guest,
				id: `${owner}/${guest.id}`,
				source,
				...(twins.length && { twins })
			};
		})
	]);
}

/**
 * Les sauvegardes d'une source Proxmox, celles des autres nœuds déclarés de son cluster comprises.
 * @param {ReturnType<typeof createProxmox>} client
 * @param {string} source
 * @param {number} [maxDays]
 */
async function proxmoxBackups(client, source, maxDays) {
	// D'abord les siennes : cette lecture dit aussi de quel cluster elle est.
	const card = await client.backups(maxDays);
	const members = (clusterOf(source)?.members ?? []).filter((item) => item.source !== source);
	if (!members.length) return card;
	const reads = await Promise.all(
		members.map(async ({ source: name }) => ({
			name,
			card: await optional(async () => sourcesFor([name]).proxmox?.backups(maxDays))
		}))
	);
	// Une source jamais lue vient de dire son cluster : ce n'était peut-être pas le même.
	const same = reads.filter(({ name }) =>
		clusterOf(source)?.members.some((item) => item.source === name)
	);
	return joinBackups(
		card,
		same.flatMap((read) => read.card ?? []),
		same.filter((read) => !read.card).map((read) => read.name)
	);
}

/**
 * La carte Ressources : la machine de sa source (le nœud Proxmox, sinon Unraid), chaque machine que les
 * cartes Ressources de la config nomment, et celles qu'on peut choisir. Sans réponse de la première, la
 * carte tombe comme avant ; une autre machine sans réponse manque seulement à la liste, et la carte le
 * dit sur sa ligne.
 * @param {any} config
 * @param {TrafficOwn} own Les sources de la carte
 * @param {string} [range]
 */
async function loadTraffic(config, own, range = '24h') {
	const { main } = own;
	const first = await machineTraffic(main, own, range);
	if (!first) throw new Error(t('aucune machine à relever'));
	const others = trafficMachinesOf(config).filter((id) => id !== main);
	const read = await Promise.all(
		others.map(async (id) => {
			const traffic = await optional(() => machineTraffic(id, own, range));
			return traffic && { ...traffic, id };
		})
	);
	return {
		range,
		default: main,
		machines: [{ ...first, id: main }, ...read.filter(Boolean)],
		choices: await trafficChoices(own)
	};
}

/**
 * Toutes les données qu'on sait tirer d'un jeu de sources, une par service.
 * @param {any} config
 * @param {number} revision
 * @param {Record<string, any>} providers
 * @param {Set<string>} named Les services que la carte nomme : ils passent avant les autres.
 * @param {string[]} [onlyNames] Sources nommées par une carte spécifique.
 * @returns {Omit<Sources, 'instances' | 'views' | 'key'>}
 */
function build(config, revision, providers, named, onlyNames = []) {
	const json = jsonClient(request);
	const allInstances = cardInstances(config.providers);
	/** @param {string[]} kinds */
	const matchingInstances = (kinds) =>
		allInstances.filter(
			(inst) => kinds.includes(inst.kind) && (!onlyNames.length || onlyNames.includes(inst.name))
		);
	// La section `alerts` l'emporte ; les options de la première carte Alertes, sur n'importe quel desk,
	// restent lues en repli.
	const thresholds = { ...firstOptions(config.layouts, 'alerts'), ...config.alerts };

	/** @type {Record<string, (range?: string) => Promise<any>>} */
	const found = {};

	const proxmox = providers.proxmox
		? createProxmox(
				providers.proxmox,
				request,
				providers.sensors ? createSensors(providers.sensors.url, request) : undefined,
				(identity) =>
					rememberCluster(
						{ source: providers.proxmox.sourceName ?? 'proxmox', url: providers.proxmox.url },
						identity
					)
			)
		: null;
	if (proxmox) {
		found.node = withSource(proxmox.node, providers.proxmox.sourceName ?? 'proxmox');
		found.guests = withSource(proxmox.guests, providers.proxmox.sourceName ?? 'proxmox');
		found.storage = withSource(proxmox.storage, providers.proxmox.sourceName ?? 'proxmox');
	}
	// L'hyperviseur des cartes Nœud, Invités et Stockage : celui que la carte nomme, sinon le premier
	// déclaré.
	const unraid = providers.unraid ? createUnraid(providers.unraid, json) : null;
	const linux = providers['node-exporter']
		? createNodeExporter(providers['node-exporter'], request)
		: null;
	const glances = providers.glances ? createGlances(providers.glances, json) : null;
	// La carte Stockage, les alertes et la Topologie : un seul relevé, donc un seul pourcentage.
	if (glances) glances.storage = shared(glances.storage);
	const truenas = providers.truenas
		? createTrueNAS(providers.truenas, truenasLink(providers.truenas))
		: null;
	const synology = providers.synology ? createSynology(providers.synology, json) : null;
	const incus = providers.incus ? createIncus(providers.incus, json) : null;
	const xcpng = providers.xcpng ? createXcpng(providers.xcpng, json) : null;
	// Scrutiny : des disques sans volumes, pour la carte Stockage d'une machine que rien d'autre ne surveille.
	const scrutiny = providers.scrutiny
		? shared(createScrutiny(providers.scrutiny, json), 5 * 60000)
		: undefined;
	// La carte Ressources : Proxmox garde son historique, Preemdesk tient celui d'Unraid, de Node Exporter et
	// de Glances.
	if (proxmox || unraid || linux || glances || truenas || synology) {
		/** @type {TrafficOwn} */
		const own = {
			main: '',
			...(proxmox && {
				proxmox: { name: providers.proxmox.sourceName ?? 'proxmox', client: proxmox }
			}),
			...(unraid && { unraid: { name: providers.unraid.sourceName ?? 'unraid', client: unraid } }),
			...(linux && {
				'node-exporter': {
					name: providers['node-exporter'].sourceName ?? 'node-exporter',
					client: linux
				}
			}),
			...(glances && {
				glances: { name: providers.glances.sourceName ?? 'glances', client: glances }
			}),
			...(truenas && {
				truenas: { name: providers.truenas.sourceName ?? 'truenas', client: truenas }
			}),
			...(synology && {
				synology: { name: providers.synology.sourceName ?? 'synology', client: synology }
			})
		};
		// Sa première machine : celle que la carte nomme seule, sinon le nœud Proxmox, sinon la première relevée.
		const kinds = /** @type {const} */ ([
			'proxmox',
			'unraid',
			'node-exporter',
			'glances',
			'truenas',
			'synology'
		]);
		const first =
			(!named.has('proxmox') &&
				kinds.find((kind) => kind !== 'proxmox' && named.has(kind) && own[kind])) ||
			kinds.find((kind) => own[kind]);
		own.main = /** @type {string} */ (first && own[first]?.name);
		found.traffic = (range) => loadTraffic(config, own, range);
	}
	const hypervisor =
		HYPERVISORS.find((kind) => named.has(kind) && providers[kind]) ??
		Object.keys(providers).find((kind) => HYPERVISORS.includes(kind));
	if (unraid && hypervisor === 'unraid') {
		found.node = withSource(unraid.node, providers.unraid.sourceName ?? 'unraid');
		found.guests = withSource(unraid.guests, providers.unraid.sourceName ?? 'unraid');
		found.storage = withSource(unraid.storage, providers.unraid.sourceName ?? 'unraid');
	}
	// Une machine Linux : ni invités ni historique chez elle, Preemdesk relève ses courbes.
	if (linux && hypervisor === 'node-exporter') {
		const name = providers['node-exporter'].sourceName ?? 'node-exporter';
		found.node = withSource(linux.node, name);
		found.storage = withSource(linux.storage, name);
	}
	// Une machine par Glances, de même ; son TOP passe par `/api/machines/<source>/top`.
	if (glances && hypervisor === 'glances') {
		const name = providers.glances.sourceName ?? 'glances';
		found.node = withSource(glances.node, name);
		found.storage = withSource(glances.storage, name);
	}
	if (truenas && hypervisor === 'truenas') {
		const name = providers.truenas.sourceName ?? 'truenas';
		found.node = withSource(truenas.node, name);
		found.guests = withSource(truenas.guests, name);
		found.storage = withSource(truenas.storage, name);
	}
	// Une machine que surveille Beszel : la carte Hyperviseur seule, sans historique ni invités.
	if (providers.beszel && hypervisor === 'beszel') {
		found.node = withSource(
			shared(createBeszel(providers.beszel, json), 10000),
			providers.beszel.sourceName ?? 'beszel'
		);
	}
	if (synology && hypervisor === 'synology') {
		const name = providers.synology.sourceName ?? 'synology';
		found.node = withSource(synology.node, name);
		found.guests = withSource(synology.guests, name);
		found.storage = withSource(synology.storage, name);
	}
	if (incus && hypervisor === 'incus') {
		const name = providers.incus.sourceName ?? 'incus';
		found.node = withSource(incus.node, name);
		found.guests = withSource(incus.guests, name);
		found.storage = withSource(incus.storage, name);
	}
	if (xcpng && hypervisor === 'xcpng') {
		const name = providers.xcpng.sourceName ?? 'xcpng';
		found.node = withSource(xcpng.node, name);
		found.guests = withSource(xcpng.guests, name);
		found.storage = withSource(xcpng.storage, name);
	}

	if (scrutiny && (named.has('scrutiny') || !found.storage)) {
		found.storage = withSource(scrutiny, providers.scrutiny.sourceName ?? 'scrutiny');
	}

	const media = createMedia(providers, json, request);
	const counters = media.hasCounters ? shared(media.counters, COUNTERS_TTL_MS) : undefined;
	if (counters) found.counters = counters;
	if (media.hasCalendar) found.releases = media.releases;
	// Les agendas iCal, tous : la carte Calendrier les réunit avec les sorties.
	const agendas = providerInstances(config.providers).filter(
		(instance) => instance.kind === 'ical'
	);
	const events = agendas.length
		? shared(
				createIcal(
					agendas.map(({ name, config: source }) => ({
						name,
						config: /** @type {{ url: string, insecure?: boolean }} */ (source)
					})),
					request,
					60
				),
				15 * 60000
			)
		: undefined;
	if (media.hasCalendar || events) {
		found.calendar = async () => media.calendar((await optional(events)) ?? []);
	}
	if (media.hasPlex) found['plex-now'] = shared(media.plexNow);

	const frigate = providers.frigate ? createFrigate(providers.frigate, request) : null;
	// Toutes les caméras : chaque carte Caméras garde les siennes (`options.cams`, voir layout.js).
	// L'adresse de Frigate, pour le lien de la lightbox.
	if (frigate) {
		found.cameras = async () => ({
			...(await frigate.cameras()),
			href: openAddress(providers.frigate)
		});
	}

	const network =
		providers.cloudflare || providers.adguard || providers.pihole || providers.technitium
			? shared(createNetwork(providers, json, request))
			: undefined;
	if (network) found.network = network;

	const stalledDays = thresholds.stalledTorrentDays ?? DEFAULT_STALLED_DAYS;
	const clients = /** @type {const} */ (['transmission', 'deluge', 'sabnzbd', 'nzbget']);
	// La carte qui nomme un autre client que qBittorrent lit celui-là, même si qBittorrent est déclaré.
	const namedClient = clients.find((kind) => named.has(kind) && providers[kind]);
	const qbittorrent =
		providers.qbittorrent && !namedClient
			? createQbittorrent(providers.qbittorrent, request)
			: null;
	/** @type {(() => Promise<any>) | undefined} */
	let torrents = qbittorrent ? shared(() => qbittorrent.summary(stalledDays)) : undefined;
	if (qbittorrent) {
		found.downloads = withSource(
			() => qbittorrent.downloads(stalledDays),
			providers.qbittorrent.sourceName ?? 'qbittorrent'
		);
	}
	// Sans qBittorrent, le premier autre client : Transmission, Deluge, SABnzbd ou NZBGet. Une lecture sert la
	// carte et le bilan des bloqués.
	const downloader = qbittorrent
		? undefined
		: (namedClient ?? clients.find((kind) => providers[kind]));
	if (downloader) {
		const client = createDownloader(downloader, providers[downloader], request);
		const read = shared(() => client.read(stalledDays));
		found.downloads = withSource(
			async () => (await read()).card,
			providers[downloader].sourceName ?? downloader
		);
		torrents = async () => (await read()).summary;
	}
	// Les demandes de Seerr (Overseerr, Jellyseerr).
	if (providers.overseerr) {
		const seerr = createSeerr(providers.overseerr, json, openAddress(providers.overseerr));
		found.requests = withSource(seerr.requests, providers.overseerr.sourceName ?? 'overseerr');
	}
	// Les images en retard : What's Up Docker, sinon Cup.
	const watcher =
		/** @type {const} */ (['wud', 'cup']).find((kind) => named.has(kind) && providers[kind]) ??
		/** @type {const} */ (['wud', 'cup']).find((kind) => providers[kind]);
	if (watcher) {
		const config = providers[watcher];
		found.updates = withSource(
			createUpdates(watcher, config, json, wudHeaders(config.login)),
			config.sourceName ?? watcher
		);
	}
	// Les sauvegardes : Proxmox, Proxmox Backup Server, et sauvegardes hors Proxmox (Backrest, Kopia, Borgmatic, Duplicati).
	const extBackupInstances = matchingInstances(['backrest', 'kopia', 'borgmatic', 'duplicati']);
	const backupKind =
		/** @type {const} */ (['proxmox', 'pbs']).find((kind) => named.has(kind) && providers[kind]) ??
		(proxmox && (!onlyNames.length || onlyNames.includes(providers.proxmox.sourceName ?? 'proxmox'))
			? 'proxmox'
			: providers.pbs &&
				  (!onlyNames.length || onlyNames.includes(providers.pbs.sourceName ?? 'pbs'))
				? 'pbs'
				: undefined);
	const readPveOrPbs =
		backupKind === 'pbs'
			? createPbs(providers.pbs, json)
			: backupKind === 'proxmox'
				? (/** @type {number | undefined} */ maxDays) =>
						proxmoxBackups(
							/** @type {NonNullable<typeof proxmox>} */ (proxmox),
							providers.proxmox.sourceName ?? 'proxmox',
							maxDays
						)
				: undefined;
	const backups =
		readPveOrPbs || extBackupInstances.length
			? shared(async () => {
					const settled = await Promise.allSettled([
						...(readPveOrPbs
							? [
									Promise.resolve(readPveOrPbs(thresholds.backupDays)).then((res) => ({
										...res,
										kind: backupKind,
										source: providers[backupKind ?? 'proxmox'].sourceName ?? backupKind
									}))
								]
							: []),
						...extBackupInstances.map((inst) =>
							readExternalBackup(inst, json, thresholds.backupDays)
						)
					]);
					const cards = settled
						.filter((r) => r.status === 'fulfilled' && r.value)
						.map((r) => /** @type {PromiseFulfilledResult<any>} */ (r).value);
					if (!cards.length) {
						const err = settled.find((r) => r.status === 'rejected');
						throw err?.status === 'rejected'
							? err.reason
							: new Error(t('aucune sauvegarde joignable'));
					}
					return mergeBackupCards(cards);
				})
			: undefined;
	if (backups) found.backups = backups;
	// Stockage & Fichiers (Syncthing, MinIO / Garage S3).
	const syncInstances = matchingInstances(['syncthing', 'minio']);
	if (syncInstances.length) {
		found.sync = shared(async () => {
			const settled = await Promise.allSettled(
				syncInstances.map((inst) => readSyncInstance(inst, json))
			);
			const entries = settled
				.filter((r) => r.status === 'fulfilled' && r.value)
				.map((r) => /** @type {PromiseFulfilledResult<any>} */ (r).value);
			if (!entries.length) {
				const err = settled.find((r) => r.status === 'rejected');
				throw err?.status === 'rejected'
					? err.reason
					: new Error(t('aucune source sync joignable'));
			}
			const sourceName =
				syncInstances.length > 1
					? syncInstances.map((item) => item.name).join(' + ')
					: syncInstances[0].name;
			return mergeSync(entries, sourceName);
		}, 15_000);
	}
	// Les indexeurs de Prowlarr : leur état sert aussi aux alertes et à la tuile de Prowlarr.
	const indexers = providers.prowlarr
		? shared(createProwlarr(providers.prowlarr, json), 60000)
		: undefined;
	if (indexers) found.indexers = withSource(indexers, providers.prowlarr.sourceName ?? 'prowlarr');
	// Les sondes : celles que la carte nomme, sinon Uptime Kuma (ses métriques), sinon Gatus.
	const uptimeKind =
		/** @type {const} */ (['uptimekuma', 'gatus']).find(
			(kind) => named.has(kind) && providers[kind]
		) ?? /** @type {const} */ (['uptimekuma', 'gatus']).find((kind) => providers[kind]);
	const uptime = uptimeKind
		? shared(
				uptimeKind === 'gatus'
					? createGatus(providers.gatus, json)
					: createUptimeKuma(providers.uptimekuma, request),
				20000
			)
		: undefined;
	if (uptime && uptimeKind) {
		found.uptime = withSource(uptime, providers[uptimeKind].sourceName ?? uptimeKind);
	}
	// L'accès distant : Tailscale, Headscale ou WireGuard (wg-easy).
	const remoteKind =
		/** @type {const} */ (['tailscale', 'headscale', 'wgeasy']).find(
			(kind) => named.has(kind) && providers[kind]
		) ??
		/** @type {const} */ (['tailscale', 'headscale', 'wgeasy']).find((kind) => providers[kind]);
	const remoteCfg = remoteKind ? providers[remoteKind] : null;
	const remote = remoteKind
		? shared(
				createRemote(
					remoteKind,
					remoteCfg,
					json,
					remoteKind === 'wgeasy'
						? () =>
								wgeasyHeaders(
									String(remoteCfg.url ?? '').replace(/\/+$/, ''),
									String(remoteCfg.key ?? ''),
									Boolean(remoteCfg.insecure)
								)
						: undefined
				),
				60000
			)
		: undefined;
	if (remote && remoteKind) {
		found.remote = withSource(remote, providers[remoteKind].sourceName ?? remoteKind);
	}
	// Les adresses bannies par CrowdSec.
	const security = providers.crowdsec
		? shared(createCrowdsec(providers.crowdsec, json), 60000)
		: undefined;
	if (security) found.security = withSource(security, providers.crowdsec.sourceName ?? 'crowdsec');
	// IA : budget assistant (LLM) et/ou modèles locaux chargés en VRAM (Ollama / Open WebUI).
	const ollamaInstances = matchingInstances(['ollama']);
	const useLlm = Boolean(
		providers.llm && (!onlyNames.length || onlyNames.includes(providers.llm.sourceName ?? 'llm'))
	);
	if (useLlm || ollamaInstances.length) {
		const aiSources = [
			...(useLlm ? [providers.llm.sourceName ?? 'llm'] : []),
			...ollamaInstances.map((item) => item.name)
		];
		found.ai = shared(async () => {
			let baseAi = {};
			if (useLlm) {
				const { ready, message, level, budget, used, week, month, year, source } = assistantState();
				baseAi = {
					ready,
					message,
					level,
					budget,
					used,
					week,
					month,
					year,
					model: source?.model ?? providers.llm.model,
					format: source?.format ?? providers.llm.format ?? 'openai'
				};
			}
			let local = null;
			let locals = [];
			if (ollamaInstances.length) {
				const settled = await Promise.allSettled(
					ollamaInstances.map((inst) => readOllamaInstance(inst, json))
				);
				locals = settled
					.filter((r) => r.status === 'fulfilled' && r.value)
					.map((r) => /** @type {PromiseFulfilledResult<any>} */ (r).value);
				if (!locals.length && !useLlm) {
					const err = settled.find((r) => r.status === 'rejected');
					throw err?.status === 'rejected'
						? err.reason
						: new Error(t('aucune source IA locale joignable'));
				}
				if (locals.length) local = mergeOllama(locals);
			}
			return {
				...baseAi,
				source: aiSources.join(' + '),
				...(local ? { local, _locals: locals } : {})
			};
		}, 10_000);
	}
	// CI / Automatisations (GitLab CI, Woodpecker CI, n8n).
	const automationInstances = matchingInstances(['gitlab', 'woodpecker', 'n8n']);
	if (automationInstances.length) {
		found.automations = shared(async () => {
			const settled = await Promise.allSettled(
				automationInstances.map((inst) => readAutomationInstance(inst, json))
			);
			const entries = settled
				.filter((r) => r.status === 'fulfilled' && r.value)
				.map((r) => /** @type {PromiseFulfilledResult<any>} */ (r).value);
			if (!entries.length) {
				const err = settled.find((r) => r.status === 'rejected');
				throw err?.status === 'rejected'
					? err.reason
					: new Error(t('aucune source CI / automatisation joignable'));
			}
			const sourceName =
				automationInstances.length > 1
					? automationInstances.map((item) => item.name).join(' + ')
					: automationInstances[0].name;
			return mergeAutomations(entries, sourceName);
		}, 20_000);
	}
	// Git (GitHub) : dépôts, commits, PR, actions, activité étalée et trafic 14 j (détail sur le dépôt ouvert seul).
	if (providers.github) {
		const name = providers.github.sourceName ?? 'github';
		const reader = githubReader(revision, name, providers.github);
		found.git = Object.assign(
			(
				/** @type {string | undefined} */ repo,
				/** @type {{ outside?: boolean, overview?: boolean, overviewActivity?: boolean }} */ opts = {}
			) =>
				reader.read({
					repo: repo ?? null,
					outside: Boolean(opts.outside),
					overview: Boolean(opts.overview),
					overviewActivity: Boolean(opts.overviewActivity)
				}),
			{ reader }
		);
	}
	// Un onduleur par NUT : son état sert aussi aux alertes et au relevé de fond.
	// Une API JSON quelconque (`kind: api`) : la réponse reste ici, la carte ne reçoit que les champs choisis.
	const apiRaw = providers.api
		? apiReader(revision, providers.api.sourceName ?? 'api', providers.api, json)
		: undefined;
	if (apiRaw) {
		const name = providers.api.sourceName ?? 'api';
		const first =
			providerInstances(config.providers).find((instance) => instance.kind === 'api')?.name ===
			name;
		found.api = withSource(
			async () => pickApi(await apiRaw(), apiCardsOf(configWidgets(config), name, first)),
			name
		);
	}
	// Un lecteur de flux : ses non-lus rejoignent le bandeau.
	const readerKind = providers.miniflux ? 'miniflux' : providers.freshrss ? 'freshrss' : undefined;
	const reader = readerKind
		? shared(createReader(readerKind, providers[readerKind], json, request), 5 * 60000)
		: undefined;
	// Un onduleur par NUT, sinon par apcupsd, traduit dans la même forme.
	const upsKind = providers.nut ? 'nut' : providers.apcupsd ? 'apcupsd' : undefined;
	const nut = upsKind
		? shared(createNut(providers[upsKind], upsKind === 'apcupsd' ? readApcupsd : undefined), 5000)
		: undefined;
	if (nut && upsKind) found.ups = withSource(nut, providers[upsKind].sourceName ?? upsKind);
	// La météo, par Open-Meteo : sans clé, une ville ou des coordonnées.
	if (providers.weather) {
		found.weather = withSource(
			createWeather(providers.weather, json),
			providers.weather.sourceName ?? 'weather'
		);
	}
	// Imprimantes 3D (Bambu Lab, Klipper/Moonraker, OctoPrint).
	const printerInstances = matchingInstances(['bambulab', 'moonraker', 'octoprint']);
	if (printerInstances.length) {
		found.printer3d = shared(async () => {
			const settled = await Promise.allSettled(
				printerInstances.map((inst) =>
					readPrinterInstance(inst, json, (url) =>
						openAddress({ ...inst.config, ...(url ? { url } : {}) })
					)
				)
			);
			if (!settled.some((r) => r.status === 'fulfilled')) {
				const err = settled.find((r) => r.status === 'rejected');
				throw err?.status === 'rejected' ? err.reason : new Error(t('aucune imprimante joignable'));
			}
			const list = settled.map((r, i) =>
				r.status === 'fulfilled'
					? r.value
					: {
							id: printerInstances[i].name,
							name: printerInstances[i].name,
							engine: printerInstances[i].kind.toUpperCase(),
							state: 'idle',
							online: false,
							file: '',
							progress: null,
							layer: null,
							totalLayers: null,
							remainingMin: null,
							nozzle: null,
							nozzleTarget: null,
							bed: null,
							bedTarget: null,
							chamber: null,
							fanPct: null,
							filaments: [],
							error: t('Hors ligne'),
							hasSnapshot: false,
							href: openAddress(printerInstances[i].config)
						}
			);
			return {
				...mergePrinters(list),
				...(printerInstances.length > 1
					? { source: printerInstances.map((item) => item.name).join(' + ') }
					: { source: printerInstances[0].name })
			};
		}, 5_000);
	}
	// KVM sur IP (PiKVM, JetKVM / NanoKVM).
	const kvmInstances = matchingInstances(['pikvm', 'jetkvm']);
	if (kvmInstances.length) {
		found.kvm = shared(async () => {
			const canControl = areActionsOn();
			const settled = await Promise.allSettled(
				kvmInstances.map((inst) =>
					readKvmInstance(
						inst,
						json,
						(url) => openAddress({ ...inst.config, ...(url ? { url } : {}) }),
						{ canControl }
					)
				)
			);
			if (!settled.some((r) => r.status === 'fulfilled')) {
				const err = settled.find((r) => r.status === 'rejected');
				throw err?.status === 'rejected' ? err.reason : new Error(t('aucun KVM joignable'));
			}
			const list = settled.map((r, i) =>
				r.status === 'fulfilled'
					? r.value
					: {
							id: kvmInstances[i].name,
							name: kvmInstances[i].name,
							engine: kvmInstances[i].kind.toUpperCase(),
							online: false,
							atxPower: null,
							atxHdd: null,
							hdmiReady: false,
							resolution: '',
							clients: 0,
							msdConnected: false,
							msdImage: '',
							hasSnapshot: false,
							canControl: false,
							href: openAddress(kvmInstances[i].config)
						}
			);
			return {
				...mergeKvms(list),
				...(kvmInstances.length > 1
					? { source: kvmInstances.map((item) => item.name).join(' + ') }
					: { source: kvmInstances[0].name })
			};
		}, 8_000);
	}
	// La box : Freebox OS. Un seul relevé à la fois pour la carte, les alertes et le flux, sans quoi
	// chaque appel ajouterait un point aux courbes du débit.
	// La box ou le routeur : celui que la carte nomme, sinon le premier déclaré. Un seul relevé à la fois, sans
	// quoi chaque lecture ajouterait un point aux courbes.
	const routers = /** @type {const} */ ([
		'freebox',
		'opnsense',
		'unifi',
		'openwrt',
		'pfsense',
		'mikrotik'
	]);
	const routerKind =
		routers.find((kind) => named.has(kind) && providers[kind]) ??
		routers.find((kind) => providers[kind]);
	/** @type {(() => Promise<any>) | null} */
	let readLanRouter = null;
	/** @type {(() => Promise<any>) | null} */
	let readBoxPorts = null;
	if (routerKind) {
		const client = routerKind === 'freebox' ? freeboxClient(providers.freebox) : null;
		const readRouter = shared(
			routerKind === 'freebox'
				? createFreebox(providers.freebox, client ?? undefined)
				: createRouter(routerKind, providers[routerKind], json),
			8000
		);
		readLanRouter = readRouter;
		// Les ports de la box, lus seulement quand une scène du réseau est affichée.
		if (client) readBoxPorts = shared(createFreeboxPorts(client), 8000);
		found.router = withSource(
			async () => routerCard(await readRouter(), config.devices),
			providers[routerKind].sourceName ?? routerKind
		);
	}
	// Les anecdotes de Wikipédia, et les images d'une galerie : la carte reçoit des identifiants, `galleryImage` les sert.
	if (providers.facts) {
		found.facts = withSource(
			createFacts(providers.facts, json, language),
			providers.facts.sourceName ?? 'facts'
		);
	}
	if (providers.gallery) {
		const name = providers.gallery.sourceName ?? 'gallery';
		found.gallery = withSource(galleryOf(name, providers.gallery).list, name);
	}
	// Un switch par SNMP en lecture seule : façade de ports, débits, erreurs et PoE.
	if (providers.snmp) {
		const name = providers.snmp.sourceName ?? 'snmp';
		const read = snmpReader(revision, name, providers.snmp);
		found.switch = withSource(async () => switchCard(await read()), name);
	}
	// Home Assistant : un résumé de la maison, et les entités que nomment les cartes Maison.
	const haStates = providers.homeassistant
		? shared(
				() =>
					json(`${providers.homeassistant.url}/api/states`, {
						headers: { Authorization: `Bearer ${providers.homeassistant.key}` },
						label: 'Home Assistant'
					}),
				15_000
			)
		: null;
	if (providers.homeassistant && haStates) {
		found.home = withSource(
			createHomeAssistant(
				providers.homeassistant,
				json,
				() => wantedEntities(configWidgets(config)),
				haStates
			),
			providers.homeassistant.sourceName ?? 'homeassistant'
		);
	}
	// Énergie & coût électrique : agrège NUT / apcupsd, Shelly, RAPL (Node Exporter) et capteurs Home Assistant.
	const energyInstances = providerInstances(config.providers);
	const upsSources = energyInstances.filter(
		(item) => item.kind === 'nut' || item.kind === 'apcupsd'
	);
	const shellySources = energyInstances.filter((item) => item.kind === 'shelly');
	const raplSources = energyInstances.filter((item) => item.kind === 'node-exporter');
	if (
		upsSources.length ||
		shellySources.length ||
		raplSources.length ||
		haStates ||
		config.energy
	) {
		const shellyReaders = shellySources.map(({ name, config: cfg }) => ({
			name,
			read: shared(() => createShelly(/** @type {any} */ (cfg), json)(name), 10_000)
		}));
		const upsReaders = upsSources.map(({ name, kind, config: cfg }) => ({
			name,
			read: shared(
				createNut(/** @type {any} */ (cfg), kind === 'apcupsd' ? readApcupsd : undefined),
				5_000
			)
		}));
		const raplReaders = raplSources.map(({ name, config: cfg }) => ({
			name,
			client:
				name === providers['node-exporter']?.sourceName
					? linux
					: createNodeExporter(/** @type {any} */ (cfg), request)
		}));
		const energyArchive = archiveOf('energy-total', ['watts']);
		found.energy = shared(async () => {
			const liveConfig = getConfig().config;
			const energyConfig = liveConfig.energy ?? {};
			const [states, upsResults, shellyResults, raplResults] = await Promise.all([
				haStates ? optional(haStates) : null,
				energyConfig.includeUps !== false
					? Promise.all(upsReaders.map((entry) => optional(entry.read)))
					: [],
				Promise.all(shellyReaders.map((entry) => optional(entry.read))),
				energyConfig.includeHosts !== false
					? Promise.all(
							raplReaders.map(async (entry) => ({
								name: entry.name,
								watts: await optional(() => /** @type {any} */ (entry.client).watts())
							}))
						)
					: []
			]);
			/** @type {import('./energy.js').PowerItem[]} */
			const items = [];
			upsResults.forEach((res, i) => {
				for (const ups of res?.ups ?? []) {
					if (typeof ups?.power === 'number' && Number.isFinite(ups.power)) {
						items.push({
							id: `ups:${upsSources[i].name}:${ups.name}`,
							name: ups.model || ups.name,
							kind: 'ups',
							watts: ups.power,
							estimated: Boolean(ups.estimated),
							detail: upsSources[i].name
						});
					}
				}
			});
			shellyResults.forEach((res, i) => {
				if (typeof res?.watts === 'number') {
					items.push({
						id: `shelly:${shellySources[i].name}`,
						name: res.name || shellySources[i].name,
						kind: 'shelly',
						watts: res.watts,
						detail: res.voltage ? `${Math.round(res.voltage)} V` : undefined
					});
				}
			});
			for (const host of raplResults) {
				if (typeof host?.watts === 'number' && Number.isFinite(host.watts) && host.watts >= 0) {
					items.push({
						id: `node:${host.name}`,
						name: `${host.name} (RAPL)`,
						kind: 'node',
						watts: Math.round(host.watts * 10) / 10
					});
				}
			}
			if (states) {
				items.push(...extractHaPowerItems(states, energyConfig));
			}
			const now = Date.now();
			const nowSec = Math.floor(now / 1000);
			const tariff = resolveTariff(energyConfig, states, now);
			const totalWatts = items.reduce((sum, item) => sum + item.watts, 0);
			energyArchive.add(nowSec, { watts: Math.round(totalWatts * 10) / 10 });
			const totals =
				totalWatts > 0 ? recordEnergySample(totalWatts, tariff.price, now) : readEnergyTotals(now);
			const ranges = Object.fromEntries(
				[1, 24, 168].map((hours) => [hours, energyArchive.series(hours, nowSec).watts])
			);
			return {
				...buildEnergyData({
					items,
					tariff,
					totals,
					history: ranges[24],
					rangeHours: 24
				}),
				tariffSettings: tariffSettings(energyConfig),
				ranges,
				since: energyArchive.since()
			};
		}, 5_000);
	}
	// Les liens ne viennent d'aucun service : la section `bookmarks` du YAML, telle quelle.
	if (config.bookmarks?.length) found.links = async () => ({ groups: config.bookmarks });
	// La carte Page n'a rien à relever : le navigateur ouvre son adresse.
	found.frame = async () => ({});
	// Débit et latence : la latence, Preemdesk la mesure lui-même ; rien à déclarer.
	// Le débit d'un outil de test, quand Preemdesk ne le mesure pas lui-même : le premier déclaré des deux.
	const speedKind = ['speedtest-tracker', 'myspeed'].find((kind) => providers[kind]);
	const speedSource = speedKind
		? createSpeedSource(
				/** @type {'speedtest-tracker' | 'myspeed'} */ (speedKind),
				providers[speedKind],
				json
			)
		: null;
	found.speed = () => speedData(config, speedSource);
	// Les notes ne dépendent d'aucun service : la carte marche sans rien déclarer.
	found.notes = async () => ({
		writable: canEditConfig(),
		files: readNotes(notesDir(config), noteFilesOf(config))
	});

	// Portainer, ou Docker par son socket : la même forme de données, Portainer d'abord s'il y a les deux.
	const containers = providers.portainer
		? shared(createPortainer(providers.portainer, json))
		: providers.docker
			? shared(createDocker(providers.docker, json))
			: undefined;
	const containerTraffic = providers.portainer
		? createContainerTraffic(providers.portainer, json)
		: providers.docker
			? createDockerTraffic(providers.docker, json)
			: undefined;
	const dockerUrl = (providers.portainer ?? providers.docker)?.url;
	const dockerManager = providers.portainer ? 'portainer' : 'docker';
	const containerReader = containers
		? createContainerReader(dockerManager, providers[dockerManager], request)
		: null;
	/** Les maillons du dernier relevé de Services, pour la boîte noire. @type {import('./impact.js').Link[]} */
	let lastChain = [];
	/** @type {Map<string, { at: number, parents: string[] }>} */
	const mentionCache = new Map();
	/**
	 * Plusieurs conteneurs tombés, chacun racine : celui qui nomme un autre (variables, journal) dépend de lui sans le
	 * déclarer, et passe sous lui. Lu à la panne seulement, gardé 5 min.
	 * @param {import('./impact.js').Incident[]} incidents
	 * @param {{ name: string, id: string, environment: number, service?: string }[]} handles
	 */
	async function hiddenParents(incidents, handles) {
		const roots = incidents.filter((incident) => incident.root.kind === 'container');
		if (!containerReader || roots.length < 2) return {};
		/** @type {Record<string, string[]>} */
		const hints = {};
		const names = roots.map((incident) => incident.root.name);
		for (const name of names) {
			const handle = handles.find((h) => h.name === name);
			if (!handle) continue;
			const candidates = handles.filter((h) => h.name !== name && names.includes(h.name));
			const key = `${name}|${candidates.map((c) => c.name).join(',')}`;
			let known = mentionCache.get(key);
			if (!known || Date.now() - known.at > 300000) {
				const since = Math.floor(Date.now() / 1000) - 900;
				known = {
					at: Date.now(),
					parents: await containerReader.mentions(handle, candidates, since).catch(() => [])
				};
				mentionCache.set(key, known);
			}
			if (known.parents.length) hints[name] = known.parents;
		}
		return hints;
	}
	// La carte Conteneurs : la liste de Services, plus le CPU et la RAM de ceux qui tournent.
	const usage = containers
		? providers.portainer
			? createContainerUsage(providers.portainer, json)
			: createDockerUsage(providers.docker, json)
		: null;
	const readContainerUsage =
		containers && usage
			? shared(async () => {
					const docker = await containers();
					return usage(docker.refs);
				}, 10_000)
			: null;
	if (containers && readContainerUsage) {
		found.containers = withSource(async () => {
			const [docker, map] = await Promise.all([containers(), readContainerUsage()]);
			return containerRows(docker, map);
		}, providers[dockerManager].sourceName ?? dockerManager);
	}
	/**
	 * Où tournent les services joints par nom de conteneur : l'hôte Docker, retrouvé par l'adresse de
	 * Portainer ou par son nom parmi les invités de Proxmox (`places.js`).
	 */
	const places = shared(async () => {
		const [docker, guests, addresses] = await Promise.all([
			optional(containers),
			optional(proxmox?.guests),
			optional(proxmox?.addresses)
		]);
		const dockerIp = dockerHostIp({
			portainerUrl: dockerUrl,
			hosts: docker?.hosts,
			guests: guests?.guests,
			addresses: addresses ?? {}
		});
		return { dockerIp, resolve: placeResolver({ dockerIp, containers: docker?.list }) };
	});

	const caddy = providers.caddy
		? shared(createCaddy(providers.caddy, request), GRAPH_TTL_MS)
		: undefined;
	const caddyfileRoutes = providers.caddy?.caddyfile
		? shared(async () => {
				try {
					const full = resolve(CONFIG_DIR, String(providers.caddy.caddyfile));
					return caddyRoutes(readFileSync(full, 'utf8'));
				} catch {
					return [];
				}
			}, 60000)
		: undefined;
	const tunnelServices = providers.cloudflare
		? () => tunnelRoutes(providers.cloudflare, json)
		: undefined;
	// Les certificats des hôtes en https : tuiles, sources, sites de Caddy d'après ses métriques, hôtes de
	// NPM et de Traefik (relus toutes les 10 min). Une poignée de main par hôte et par heure ; la carte
	// attend la première jusqu'à 6 s.
	const httpsOrigins = frameOrigins(config);
	const proxySites = [
		providers.npm && shared(createNpm(providers.npm, json), 600000),
		providers.traefik && shared(createTraefik(providers.traefik, json), 600000)
	].filter((read) => !!read);
	const domainList = Array.isArray(config.domains) ? config.domains : [];
	if (httpsOrigins.length || caddy || proxySites.length || domainList.length) {
		found.certificates = shared(async () => {
			const [hosts, domains] = await Promise.all([
				Promise.all(proxySites.map((read) => optional(read))),
				domainList.length ? domainsOf(domainList, request) : Promise.resolve([])
			]);
			const sites = siteOrigins([
				...Object.keys((await optional(caddy))?.hosts ?? {}),
				...hosts.flatMap((read) => read?.sites ?? [])
			]);
			const certs =
				httpsOrigins.length || sites.length
					? mapCertificates(await certificatesOf([...httpsOrigins, ...sites], { wait: 6000 }))
					: { total: 0, expired: 0, soon: 0, rows: [] };
			return {
				...certs,
				...(domains.length ? { domains } : {})
			};
		}, 60000);
	}
	// Les conditions des cartes API, sur chaque source `api` (pas seulement la première) : une alerte chacune.
	const apiSources = providerInstances(config.providers).filter(
		(instance) => instance.kind === 'api'
	);
	const watchedApi = apiSources
		.map((instance, i) => ({
			instance,
			cards: apiCardsOf(configWidgets(config), instance.name, i === 0).filter((card) => card.alert)
		}))
		.filter(({ cards }) => cards.length);
	const apiAlerts = async () =>
		(
			await Promise.all(
				watchedApi.map(async ({ instance, cards }) => {
					const raw = await optional(apiReader(revision, instance.name, instance.config, json));
					if (raw === null || raw === undefined) return [];
					return cards
						.map((card) => apiAlert(raw, card, instance.name))
						.filter((alert) => alert !== null)
						.map((alert) => ({ ...alert, severity: instance.config.severity ?? 'warning' }));
				})
			)
		).flat();

	/** @type {(() => Promise<any>) | null} */
	let proposal = null;
	/** @type {((ip: string) => Promise<any>) | null} */
	let zoom = null;
	const rates = createRates();
	/** Les machines ouvertes dans la carte Flux, jusqu'à quand : leurs conteneurs sont relevés avec les autres. */
	/** @type {Map<string, number>} */
	const zoomed = new Map();
	const snmpSources = providerInstances(config.providers).filter(
		(instance) => instance.kind === 'snmp'
	);
	const readAllSwitches = async () =>
		Promise.all(
			snmpSources.map(async (instance) => ({
				instance,
				data: await optional(snmpReader(revision, instance.name, instance.config))
			}))
		);
	// La scène du réseau : les appareils de la box ou du routeur, ses ports, et chaque switch SNMP, croisés par adresse.
	if (readLanRouter && routerKind) {
		const readRouter = readLanRouter;
		const readPorts = readBoxPorts;
		found.lan = withSource(async () => {
			const [router, boxPorts, switches] = await Promise.all([
				readRouter(),
				readPorts ? optional(readPorts) : null,
				readAllSwitches()
			]);
			return lanScene(
				{
					devices: nameDevices(router?.devices?.list ?? [], config.devices),
					internet: router,
					boxPorts,
					wifi: Boolean(router?.wifi?.enabled),
					switches: switches
						.map((entry, i) => ({ ...entry, id: `s${i}` }))
						.filter((entry) => entry.data)
						.map(({ instance, data, id }) => ({
							id,
							name: data.name,
							model: data.model,
							ip: parseHostPort(instance.config.host).host,
							ports: data.ports,
							macs: data.macs
						}))
				},
				lanId
			);
		}, providers[routerKind].sourceName ?? routerKind);
	}
	const zabbixSources = providerInstances(config.providers).filter(
		(instance) => instance.kind === 'zabbix'
	);
	const readAllZabbix = async () =>
		Promise.all(
			zabbixSources.map(async (instance) => ({
				instance,
				data: await optional(zabbixReader(revision, instance.name, instance.config, json))
			}))
		);
	const githubSources = providerInstances(config.providers).filter(
		(instance) => instance.kind === 'github'
	);
	const readAllGit = async () =>
		Promise.all(
			githubSources.map(async (instance) => ({
				instance,
				data: await optional(() => githubReader(revision, instance.name, instance.config).read())
			}))
		);

	/** Les derniers débits du graphe, que le zoom reprend : un compteur ne se lit qu'à un endroit. */
	/** @type {Record<string, number | null>} */
	let lastMeasures = {};

	/** La section `services`, et les tuiles que les conteneurs déclarent par leurs étiquettes. */
	const serviceGroups = async () =>
		withLabelled(config.services ?? [], (await optional(containers))?.services);
	const ping =
		config.services?.length || containers ? shared(createPing(serviceGroups, request)) : undefined;
	if (ping) {
		found.services = async () => {
			const { services } = await ping();
			const [
				summary,
				docker,
				totals,
				net,
				plex,
				cams,
				guests,
				addresses,
				finders,
				probes,
				peers,
				unread,
				banned,
				watched,
				switchData,
				routerData,
				allZabbix
			] = await Promise.all([
				optional(torrents),
				optional(containers),
				optional(counters),
				optional(network),
				optional(media.hasPlex ? found['plex-now'] : undefined),
				optional(frigate ? () => frigate.cameras() : undefined),
				optional(proxmox?.guests),
				optional(proxmox?.addresses),
				optional(found.indexers),
				optional(found.uptime),
				optional(found.remote),
				optional(reader),
				optional(found.security),
				watchedApi.length ? apiAlerts() : null,
				optional(found.switch),
				routerKind === 'opnsense' ? optional(found.router) : null,
				zabbixSources.length ? readAllZabbix() : null
			]);
			const zabbixEntries = (allZabbix ?? [])
				.filter((entry) => entry.data)
				.map(({ instance, data }) => ({
					source: instance.name,
					data,
					severity: instance.config.severity ?? 'critical'
				}));
			const linked = [
				stuckTorrentsAlert(summary),
				containersAlert(docker),
				indexersAlert(finders),
				uptimeKumaAlert(probes),
				...(watched ?? []),
				...zabbixAlerts(zabbixEntries)
			].filter((a) => a !== null);
			/** @type {Record<string, string | null>} */
			const zabbixMetrics = Object.fromEntries(
				zabbixEntries.map(({ source, data }) => [
					`${source}.problems`,
					data.total === 0
						? t('0 problème')
						: t({ one: '{n} problème', other: '{n} problèmes' }, { n: data.total })
				])
			);
			// Avant les mesures, qui retirent `metric` : une alerte retrouve sa tuile par elle.
			const measured = applyMetrics(applyAlertsToServices(services, linked), {
				'portainer.containers': docker
					? t('{running}/{total} actifs', { running: docker.running, total: docker.total })
					: null,
				'docker.containers': docker
					? t('{running}/{total} actifs', { running: docker.running, total: docker.total })
					: null,
				...totals?.metrics,
				...net?.metrics,
				...switchData?.metrics,
				...zabbixMetrics,
				'opnsense.vpn': routerData?.vpn ? `${routerData.vpn.up}/${routerData.vpn.total} VPN` : null,
				'opnsense.services': routerData?.services
					? t('{running}/{total} actifs', {
							running: routerData.services.running,
							total: routerData.services.total
						})
					: null,
				'qbittorrent.torrents': summary
					? `${summary.total.toLocaleString(locale())} torrents`
					: null,
				'plex.streams': plex
					? t({ one: '{n} flux', other: '{n} flux' }, { n: plex.streams.length })
					: null,
				'frigate.cameras': cams
					? t({ one: '{n} caméra', other: '{n} caméras' }, { n: cams.cams.length })
					: null,
				'proxmox.guests': guests
					? t({ one: '{n} invité', other: '{n} invités' }, { n: guests.guests.length })
					: null,
				'prowlarr.indexers': finders
					? t('{ok}/{total} indexeurs', {
							ok: finders.enabled - finders.failing,
							total: finders.enabled
						})
					: null,
				[`${uptimeKind}.up`]: probes
					? t('{up}/{total} en ligne', { up: probes.up, total: probes.total })
					: null,
				'crowdsec.bans': banned
					? t('{n} bannies', { n: banned.total.toLocaleString(locale()) })
					: null,
				[`${remoteKind}.online`]: peers
					? t('{up}/{total} en ligne', { up: peers.online, total: peers.total })
					: null,
				[`${readerKind}.unread`]:
					unread?.unread != null
						? t('{n} non lus', { n: unread.unread.toLocaleString(locale()) })
						: null
			});
			/** @type {Parameters<typeof groupByManager>[0]} */
			const state = {
				services: measured,
				items: (await serviceGroups()).flatMap((group) => group.items),
				containers: docker?.list,
				dockerIp: dockerHostIp({
					portainerUrl: dockerUrl,
					hosts: docker?.hosts,
					guests: guests?.guests,
					addresses: addresses ?? {}
				}),
				guests: guests?.guests,
				addresses: addresses ?? {},
				hostIp: proxmox?.hostIp,
				quietGuests: quietGuests(config.topology),
				links: {
					proxmox: openAddress(providers.proxmox),
					portainer: openAddress(providers.portainer),
					docker: openAddress({ href: providers.docker?.href })
				},
				dockerManager,
				tunnels: docker?.vpn?.tunnels,
				hostName: providers.proxmox?.node,
				routes: [
					...(await Promise.all(proxySites.map((read) => optional(read)))).flatMap(
						(read) => read?.routes ?? []
					),
					...((await optional(caddyfileRoutes)) ?? [])
				]
			};
			const currentConfig = getConfig().config;
			const wantUsage =
				!!currentConfig.appearance?.serviceUsage ||
				configWidgets(currentConfig).some(
					(/** @type {any} */ w) => w.type === 'services' && w.options?.usage
				);
			const dockerUsage =
				wantUsage && readContainerUsage ? await optional(readContainerUsage) : null;
			state.services = quietTiles(state.services, state.items ?? []);
			let { chain, ...grouped } = groupByManager({ ...state, usage: dockerUsage ?? undefined });
			const hints = await hiddenParents(grouped.incidents ?? [], docker?.handles ?? []);
			if (Object.keys(hints).length)
				({ chain, ...grouped } = groupByManager({
					...state,
					hints,
					usage: dockerUsage ?? undefined
				}));
			lastChain = chain ?? [];
			return grouped;
		};
	} else if (Object.keys(providers).length > 0) {
		// Instance réelle sans services HTTP ni Docker encore déclarés : la carte Services dans POULS
		// reste vide (données réelles), jamais remplie par les 25 services factices de la démo.
		found.services = async () => ({ services: [], hosts: {}, machines: {}, incidents: [] });
	}

	/** Relevé commun au journal et au bandeau. */
	/**
	 * Les tuiles éteintes exprès, ou avec leur source ou leur machine (`switchedOff`) : grises, ni panne ni alerte.
	 * @param {any[]} services
	 * @param {{ name: string, ping?: unknown, href?: unknown }[]} items Les tuiles du YAML, à plat.
	 */
	function quietTiles(services, items) {
		const quiet = switchedOff(
			config.topology?.switchedOff ?? [],
			providerInstances(config.providers),
			items
		);
		return services.map((service) => {
			const by = quiet.tiles[service.name];
			if (service.state !== 'off' || by === undefined) return service;
			return by
				? { ...service, state: 'stopped', meta: t('éteint avec {name}', { name: by }) }
				: {
						...service,
						state: 'stopped',
						meta: t('éteint'),
						// Déclarée sous ce nom-là : la carte peut la rallumer.
						declared: config.topology?.switchedOff?.includes(`service:${service.name}`)
					};
		});
	}

	async function collect() {
		const [pings, detections, summary, docker, net, plex, node] = await Promise.all([
			optional(ping),
			optional(frigate?.events),
			optional(torrents),
			optional(containers),
			optional(network),
			optional(media.hasPlex ? found['plex-now'] : undefined),
			optional(proxmox?.node),
			// Unraid ne garde pas d'historique des températures : ce relevé le tient à jour pendant qu'aucune
			// page n'est ouverte, comme les sondes de Proxmox.
			optional(unraid?.node),
			optional(truenas?.node),
			optional(synology?.node),
			// L'heure de charge et de batterie de l'onduleur, elle aussi tenue sans page ouverte.
			optional(nut)
		]);
		return {
			services:
				pings?.services &&
				quietTiles(
					pings.services,
					(config.services ?? []).flatMap((/** @type {any} */ group) => group.items ?? [])
				),
			detections: detections ?? undefined,
			torrents: summary,
			containers: docker,
			network: net,
			streams: plex?.streams,
			node
		};
	}

	if (
		proxmox ||
		unraid ||
		linux ||
		glances ||
		truenas ||
		synology ||
		scrutiny ||
		ping ||
		network ||
		torrents ||
		containers ||
		backups ||
		indexers ||
		uptime ||
		remote ||
		found.certificates ||
		frigate ||
		nut ||
		media.hasPlex ||
		// La latence et le débit alertent aussi : une coupure d'Internet se voit sans autre source.
		latencyTargetsOf(config).length ||
		speedSource ||
		config.speedtest ||
		found.home ||
		found.router ||
		found.printer3d ||
		found.kvm ||
		found.sync ||
		found.automations ||
		incus ||
		xcpng ||
		snmpSources.length ||
		zabbixSources.length ||
		githubSources.length ||
		watchedApi.length ||
		!!readEventsHash() ||
		hasWebhookAlerts()
	) {
		found.alerts = async () => {
			const [
				pings,
				storage,
				node,
				net,
				summary,
				docker,
				plex,
				detections,
				nas,
				power,
				speed,
				home,
				router,
				machine,
				glancesStorage,
				pools,
				synologyStorage,
				incusStorage,
				xcpngStorage,
				scrutinyDisks,
				saved,
				finders,
				probes,
				peers,
				certificates,
				watched,
				allSwitches,
				allZabbix,
				grouped,
				printer3d,
				kvm,
				sync,
				automations,
				allGit
			] = await Promise.all([
				optional(ping),
				optional(proxmox?.storage),
				optional(proxmox?.node),
				optional(network),
				optional(torrents),
				optional(containers),
				optional(media.hasPlex ? found['plex-now'] : undefined),
				optional(frigate?.events),
				optional(unraid?.storage),
				optional(nut),
				optional(found.speed),
				optional(found.home),
				optional(found.router),
				optional(linux?.storage),
				optional(glances?.storage),
				optional(truenas?.storage),
				optional(synology?.storage),
				optional(incus?.storage),
				optional(xcpng?.storage),
				optional(scrutiny),
				optional(found.backups),
				optional(found.indexers),
				optional(found.uptime),
				optional(found.remote),
				optional(found.certificates),
				watchedApi.length ? apiAlerts() : null,
				snmpSources.length ? readAllSwitches() : null,
				zabbixSources.length ? readAllZabbix() : null,
				// Les incidents de la carte Services : une panne et ce qui tombe avec elle, une seule alerte.
				optional(found.services),
				optional(found.printer3d),
				optional(found.kvm),
				optional(found.sync),
				optional(found.automations),
				githubSources.length ? readAllGit() : null
			]);
			const down = [
				proxmox && !node && { id: 'proxmox', name: 'Proxmox' },
				unraid && !nas && { id: 'unraid', name: 'Unraid' },
				linux && !machine && { id: 'node-exporter', name: 'Node Exporter' },
				glances && !glancesStorage && { id: 'glances', name: 'Glances' },
				truenas && !pools && { id: 'truenas', name: 'TrueNAS' },
				synology && !synologyStorage && { id: 'synology', name: 'Synology' },
				incus && !incusStorage && { id: 'incus', name: 'Incus' },
				xcpng && !xcpngStorage && { id: 'xcpng', name: 'XCP-ng' },
				backupKind === 'pbs' && !saved && { id: 'pbs', name: 'Proxmox Backup Server' },
				indexers && !finders && { id: 'prowlarr', name: 'Prowlarr' },
				uptime &&
					!probes &&
					uptimeKind && {
						id: uptimeKind,
						name: uptimeKind === 'gatus' ? 'Gatus' : 'Uptime Kuma'
					},
				scrutiny && !scrutinyDisks && { id: 'scrutiny', name: 'Scrutiny' },
				remote &&
					!peers &&
					remoteKind && {
						id: remoteKind,
						name:
							remoteKind === 'tailscale'
								? 'Tailscale'
								: remoteKind === 'wgeasy'
									? 'WireGuard'
									: 'Headscale'
					},
				torrents && !summary && { id: 'qbittorrent', name: 'qBittorrent' },
				containers &&
					!docker && { id: dockerManager, name: providers.portainer ? 'Portainer' : 'Docker' },
				media.hasPlex &&
					!plex &&
					(providers.tautulli
						? { id: 'tautulli', name: 'Tautulli' }
						: providers.plex
							? { id: 'plex', name: 'Plex' }
							: providers.jellyfin
								? { id: 'jellyfin', name: 'Jellyfin' }
								: providers.silo && !providers.emby
									? { id: 'silo', name: 'Silo' }
									: { id: 'emby', name: 'Emby' }),
				frigate && !detections && { id: 'frigate', name: 'Frigate' },
				nut &&
					!power &&
					upsKind && {
						id: upsKind,
						name: upsKind === 'nut' ? t('Onduleur (NUT)') : t('Onduleur (apcupsd)')
					},
				found.home && !home && { id: 'homeassistant', name: 'Home Assistant' },
				found.router && !router && routerKind && { id: routerKind, name: ROUTER_NAMES[routerKind] },
				found.printer3d &&
					!printer3d &&
					printerInstances[0] && { id: printerInstances[0].kind, name: printerInstances[0].name },
				found.kvm &&
					!kvm &&
					kvmInstances[0] && { id: kvmInstances[0].kind, name: kvmInstances[0].name },
				found.sync &&
					!sync &&
					syncInstances[0] && { id: syncInstances[0].kind, name: syncInstances[0].name },
				found.automations &&
					!automations &&
					automationInstances[0] && {
						id: automationInstances[0].kind,
						name: automationInstances[0].name
					},
				...(allSwitches ?? [])
					.filter((entry) => !entry.data)
					.map(({ instance }) => ({ id: instance.name, name: instance.name })),
				...(allZabbix ?? [])
					.filter((entry) => !entry.data)
					.map(({ instance }) => ({ id: instance.name, name: instance.name }))
			].filter((source) => source !== null && source !== false && source !== undefined);
			const quiet = switchedOff(
				config.topology?.switchedOff ?? [],
				providerInstances(config.providers),
				withLabelled(config.services ?? [], docker?.services).flatMap((group) => group.items ?? [])
			);
			const storages = Object.entries({
				proxmox: storage,
				unraid: nas,
				'node-exporter': machine,
				glances: glancesStorage,
				truenas: pools,
				synology: synologyStorage,
				incus: incusStorage,
				xcpng: xcpngStorage,
				scrutiny: scrutinyDisks
			}).map(([kind, read]) => {
				const source = providers[kind]?.sourceName ?? kind;
				const kept = quiet.sources.includes(source) ? undefined : providers[kind];
				return { kind, source, read: lastStorage(kind, kept, read) };
			});
			return {
				alerts: tracker.update(
					buildAlerts(
						{
							services: pings?.services,
							// Ceux du nœud Proxmox gardent leur nom ; les autres portent celui de leur source : « nas disk1 ».
							volumes: storages.flatMap(({ kind, source, read }) =>
								(read?.volumes ?? []).map((/** @type {any} */ volume) =>
									kind === 'proxmox'
										? volume
										: { ...volume, name: `${kind === 'unraid' ? kind : source} ${volume.name}` }
								)
							),
							// Les disques physiques : un SMART en défaut, un disque d'Unraid désactivé.
							disks: storages.map(({ source, read }) => ({ source, disks: read?.disks })),
							// La température du processeur, jugée sur la durée et avec hystérésis (`heat.js`).
							metrics: judgeHeat('node', node?.metrics, heatRule(thresholds)),
							checks: net?.checks,
							torrents: summary,
							containers: docker,
							backups: saved && { ...saved, kind: backupKind },
							indexers: finders,
							uptime: probes,
							remote: peers,
							certificates,
							api: watched ?? [],
							ups: power?.ups,
							speed,
							home: home ? { data: home, specs: entitySpecs(configWidgets(config)) } : undefined,
							router: router && { ...router, name: ROUTER_NAMES[routerKind ?? 'freebox'] },
							printer3d,
							kvm,
							sync,
							automations,
							git: (allGit ?? [])
								.filter((entry) => entry.data)
								.map(({ instance, data }) => ({
									data,
									severity: instance.config.severity ?? 'warning'
								})),
							switches: (allSwitches ?? [])
								.filter((entry) => entry.data)
								.map(({ instance, data }) => ({
									source: instance.name,
									data,
									severity: instance.config.severity ?? 'warning'
								})),
							zabbix: (allZabbix ?? [])
								.filter((entry) => entry.data)
								.map(({ instance, data }) => ({
									source: instance.name,
									data,
									severity: instance.config.severity ?? 'critical'
								})),
							down: /** @type {{ id: string, name: string }[]} */ (down),
							incidents: grouped?.incidents,
							webhook: activeWebhookAlerts()
						},
						{
							...thresholds,
							providers,
							switchedOff: [...quietGuests(config.topology), ...quiet.ids]
						}
					)
				)
			};
		};
		found.terminal = async () => {
			await startEvents(collect, revision);
			return { host: `preemdesk@${promptHost(config)}`, lines: eventLines() };
		};
		found.ticker = async () => {
			await startEvents(collect, revision);
			return {
				items: tickerItems(lastSnapshot()).map((title) => ({
					source: 'HOMELAB',
					title,
					href: null
				}))
			};
		};
	}

	// Des flux déclarés : le bandeau devient un fil d'actualité. Tous tombés, il revient au homelab. Les phrases
	// maison (`file:`) partent avec les infos : le navigateur les glisse entre elles, au hasard.
	const feeds = /** @type {any[]} */ (config.feeds ?? []);
	const webFeeds = feeds.filter((feed) => 'url' in feed);
	const fileFeeds = feeds.filter((feed) => 'file' in feed);
	if (webFeeds.length || fileFeeds.length || reader) {
		const feedItems = webFeeds.length ? createFeeds(webFeeds, request) : null;
		const homelab = found.ticker;
		found.ticker = async () => {
			const [own, unread] = await Promise.all([feedItems ? feedItems() : [], optional(reader)]);
			const items = [...own, ...(unread?.items ?? [])];
			const base = items.length ? { items } : homelab ? await homelab() : { items: [] };
			// Pendant une alerte critique, pas de blague : une phrase sur l'onduleur « chargé à 100 % » mentirait.
			if (await criticalAlert()) return { ...base, phrases: [] };
			const phrases = fileFeeds
				.map((feed) => ({
					source: feed.name ?? feed.file.replace(/\.txt$/, '').toUpperCase(),
					every: feed.every ?? 5,
					lines: phrasesIn(feed.file, config.locale)
				}))
				.filter((feed) => feed.lines.length);
			return { ...base, phrases };
		};
	}

	// Sans source réseau/infra ni topologie déclarée (la démo, ou juste un LLM/météo), rien à détecter : le graphe de démonstration sert.
	const hasGraphSource = Boolean(
		proxmox ||
		unraid ||
		containers ||
		network ||
		caddy ||
		frigate ||
		ping ||
		found.router ||
		media.hasPlex ||
		providers.jellyfin ||
		providers.emby ||
		providers.silo ||
		config.services?.length
	);
	if (hasGraphSource || config.topology?.nodes?.length) {
		const { topology } = config;
		const hostName = providers.proxmox?.node?.toUpperCase();

		/**
		 * Les volumes d'un Proxmox, avec le pourcentage de Glances pour les disques qu'il lit aussi : celui des alertes.
		 * @param {NonNullable<typeof proxmox>} client
		 * @param {() => Promise<any[]>} [read]
		 */
		const volumesOf = async (client, read = client.volumes) => {
			const readers = sources().instances.filter((item) => item.kind === 'glances');
			const [volumes, mounts, place] = await Promise.all([
				read(),
				optional(readers.length ? client.mounts : undefined),
				optional(readers.length ? places : undefined)
			]);
			const hosts = new Set(mounts?.flatMap(({ spots }) => spots.map(({ host }) => host)));
			const machines = await Promise.all(
				readers.map(async ({ name, config: { url } }) => {
					const host = place?.resolve(url) || hostOfUrl(url);
					if (!hosts.has(host)) return { host, volumes: [] };
					const reader =
						name === providers.glances?.sourceName ? glances : sourcesFor([name]).glances;
					return { host, volumes: (await optional(reader?.storage))?.volumes ?? [] };
				})
			);
			const fill = glancesFill(mounts ?? [], machines);
			return volumes.map((volume) => ({ ...volume, pct: fill[volume.name] ?? volume.pct }));
		};

		const mainVolumes = async () => (await proxmox?.storage())?.volumes ?? [];

		/**
		 * Les autres Proxmox déclarés, chacun son hôte (`otherHost`) : leurs invités, leur nœud et leurs volumes
		 * (`pve-garage/nas`) pour le graphe, leurs partages pour la détection.
		 * @param {boolean} discovering
		 */
		const otherHosts = (discovering) =>
			Promise.all(
				sources()
					.instances.filter(
						(item) => item.kind === 'proxmox' && item.name !== providers.proxmox?.sourceName
					)
					.flatMap((item) => {
						const client = sourcesFor([item.name]).proxmox;
						return client ? [{ source: item.name, client }] : [];
					})
					.map(async ({ source, client }) => {
						const id = otherHost(source);
						const [guests, addresses, node, volumes, shares] = await Promise.all([
							optional(client.guests),
							optional(client.addresses),
							optional(discovering ? undefined : client.node),
							optional(discovering ? undefined : () => volumesOf(client)),
							optional(discovering ? client.shares : undefined)
						]);
						return {
							id,
							ip: client.hostIp,
							node,
							volumes: (volumes ?? []).map((volume) => ({
								...volume,
								name: `${source}/${volume.name}`
							})),
							storages: (shares ?? []).map((share) => ({ ...share, host: id })),
							read: { guests: guests?.guests, source, addresses }
						};
					})
			);

		const mainSource = providers.proxmox?.sourceName ?? 'proxmox';
		/**
		 * Les invités de tous les Proxmox, une fois chacun.
		 * @param {{ guests: any[] } | null} guests Ceux du premier.
		 * @param {Record<string, string> | null} addresses
		 * @param {Awaited<ReturnType<typeof otherHosts>>} hosts
		 */
		const allHosts = (guests, addresses, hosts) =>
			joinGuests(
				[
					{ source: mainSource, guests: guests?.guests, addresses },
					...hosts.map((host) => host.read)
				].map((read) => ({ ...read, cluster: clusterOf(read.source) })),
				mainSource
			);

		/** Ce que les sources configurées savent de la forme du homelab. */
		const detect = shared(async () => {
			const [
				guests,
				addresses,
				gateway,
				storages,
				tunnelRules,
				metrics,
				docker,
				cams,
				place,
				plexIp,
				hosts
			] = await Promise.all([
				optional(proxmox?.guests),
				optional(proxmox?.addresses),
				optional(proxmox?.gateway),
				optional(proxmox?.shares),
				optional(tunnelServices),
				optional(caddy),
				optional(containers),
				optional(frigate ? () => frigate.cameras() : undefined),
				optional(places),
				optional(providers.tautulli ? media.plexServer : undefined),
				otherHosts(true)
			]);
			const vpn = /** @type {any} */ (docker)?.vpn;
			const resolve =
				place?.resolve ?? ((/** @type {unknown} */ url) => ipOfUrl(/** @type {any} */ (url)));
			const caddyContainer = containerOfUrl(providers.caddy?.url, docker?.list)?.name;
			const joined = allHosts(guests, addresses, hosts);
			return discoverGraph({
				hasHost: Boolean(proxmox),
				hostIp: proxmox?.hostIp,
				guests: joined.guests,
				addresses: joined.addresses,
				hosts: hosts.map(({ id, ip }) => ({ id, ip })),
				gateway: gateway ?? '',
				// La box ou le routeur déclaré (Freebox, OPNsense, pfSense, MikroTik, UniFi, OpenWrt).
				box:
					routerKind && providers[routerKind]
						? {
								name: (ROUTER_NAMES[routerKind] ?? routerKind).toUpperCase(),
								ip: resolve(providers[routerKind].url)
							}
						: null,
				storages: [...(storages ?? []), ...hosts.flatMap((host) => host.storages)],
				tunnel: tunnelRules ? { name: 'CLOUDFLARE', services: tunnelRules } : null,
				caddy: metrics
					? {
							ip: resolve(providers.caddy?.url),
							upstreams: metrics.upstreams,
							...(caddyContainer ? { container: caddyContainer } : {})
						}
					: null,
				adguardIp: providers.adguard ? resolve(providers.adguard.url) : '',
				vpn: vpn ? { ...vpn, ip: place?.dockerIp ?? ipOfUrl(dockerUrl) } : null,
				cameras: cams ? { ip: resolve(providers.frigate?.url), count: cams.cams.length } : null,
				// Les lecteurs et où ils tournent : leurs flux locaux et distants s'y rattachent.
				players: [
					// Plex : l'adresse que Tautulli connaît, sinon celle de la source Plex.
					...(plexIp || providers.plex
						? [{ name: 'Plex', metric: 'plex', ip: plexIp || resolve(providers.plex.url) }]
						: []),
					...(providers.jellyfin
						? [{ name: 'Jellyfin', metric: 'jellyfin', ip: resolve(providers.jellyfin.url) }]
						: []),
					...(providers.emby
						? [{ name: 'Emby', metric: 'emby', ip: resolve(providers.emby.url) }]
						: []),
					...(providers.silo
						? [{ name: 'Silo', metric: 'silo', ip: resolve(providers.silo.url) }]
						: [])
				],
				hosted: hostedServices(withLabelled(config.services ?? [], docker?.services), resolve),
				resolve
			});
		}, DISCOVERY_TTL_MS);

		/** Les numéros écartés au dernier relevé (`joinGuests`). @type {Record<string, string>} */
		let twins = {};
		/** Le graphe et ses mesures : seulement ce qui a vraiment été relevé. */
		const graph = shared(async () => {
			const [
				pings,
				guests,
				node,
				volumes,
				net,
				addresses,
				metrics,
				speed,
				plex,
				docker,
				place,
				router,
				hosts
			] = await Promise.all([
				optional(ping),
				optional(proxmox?.guests),
				optional(proxmox?.node),
				optional(proxmox ? () => volumesOf(proxmox, mainVolumes) : undefined),
				optional(network),
				optional(proxmox?.addresses),
				optional(caddy),
				optional(qbittorrent?.speed),
				optional(media.hasPlex ? found['plex-now'] : undefined),
				optional(containers),
				optional(places),
				optional(found.router),
				otherHosts(false)
			]);
			const joined = allHosts(guests, addresses, hosts);
			const allGuests = joined.guests;
			twins = joined.twins;
			const linked = watchedContainers(
				docker,
				(topology?.links ?? []).map((/** @type {any} */ link) => link.metric)
			);
			const opened =
				(zoomed.get(place?.dockerIp ?? '') ?? 0) > Date.now()
					? (docker?.refs ?? []).filter((ref) => !linked.some((one) => one.name === ref.name))
					: [];
			const watched = [...linked, ...opened];
			const traffic = await optional(
				containerTraffic && watched.length ? () => containerTraffic(watched) : undefined
			);
			/** @type {Record<string, number | null>} */
			const measures = {
				'caddy.total': rates('caddy.total', metrics?.total),
				// Les requêtes seules : les réponses, le reste, vont dans l'autre sens (`directionOf`).
				'caddy.total.sent': rates('caddy.total.sent', metrics?.requestTotal),
				'qbittorrent.down': speed?.down ?? null,
				'qbittorrent.up': speed?.up ?? null,
				'router.down': router?.down ?? null,
				'router.up': router?.up ?? null,
				'media.lan': plex?.bandwidth?.lan ?? null,
				'media.wan': plex?.bandwidth?.wan ?? null,
				'plex.lan': (plex?.bandwidthBy?.tautulli ?? plex?.bandwidthBy?.plex)?.lan ?? null,
				'plex.wan': (plex?.bandwidthBy?.tautulli ?? plex?.bandwidthBy?.plex)?.wan ?? null,
				'jellyfin.lan': plex?.bandwidthBy?.jellyfin?.lan ?? null,
				'jellyfin.wan': plex?.bandwidthBy?.jellyfin?.wan ?? null,
				'emby.lan': plex?.bandwidthBy?.emby?.lan ?? null,
				'emby.wan': plex?.bandwidthBy?.emby?.wan ?? null,
				'silo.lan': plex?.bandwidthBy?.silo?.lan ?? null,
				'silo.wan': plex?.bandwidthBy?.silo?.wan ?? null
			};
			for (const [host, bytes] of Object.entries(metrics?.hosts ?? {})) {
				measures[`caddy.host.${host}`] = rates(`caddy.host.${host}`, bytes);
				measures[`caddy.host.${host}.sent`] = rates(
					`caddy.host.${host}.sent`,
					metrics?.requests?.[host] ?? 0
				);
			}
			for (const { name } of watched) {
				const bytes = traffic?.[name];
				measures[`docker.${name}.down`] = rates(`docker.${name}.down`, bytes?.down);
				measures[`docker.${name}.up`] = rates(`docker.${name}.up`, bytes?.up);
			}
			const guestRates = Object.fromEntries(
				allGuests.map((/** @type {any} */ guest) => [
					guest.id,
					rates(`guest.${guest.id}`, guest.netTotal)
				])
			);
			lastMeasures = measures;
			const written = renameTwins(topology ?? {}, twins);
			const declared = written.nodes?.length ? written : null;
			return buildGraph(
				declared ?? (await detect()),
				{
					services: pings?.services,
					guests: allGuests,
					node,
					volumes: [...(volumes ?? []), ...hosts.flatMap((host) => host.volumes)],
					checks: net?.checks,
					metrics: { ...net?.metrics, ...tunnelClients(docker) },
					containers: docker,
					unwatched: written.unwatched,
					switchedOff: written.switchedOff,
					measures,
					guestRates,
					addresses: joined.addresses,
					hosted: hostedServices(
						withLabelled(config.services ?? [], docker?.services),
						place?.resolve
					),
					hostName,
					hostIp: proxmox?.hostIp,
					hasHost: Boolean(proxmox),
					hosts: hosts.map(({ id, ip, node }) => ({ id, ip, node }))
				},
				{ detected: !declared }
			);
		}, GRAPH_TTL_MS);

		found.flow = graph;
		zoom = async (ip) => {
			const now = Date.now();
			const fresh = (zoomed.get(ip) ?? 0) < now;
			for (const [old, until] of zoomed) if (until < now) zoomed.delete(old);
			zoomed.set(ip, now + ZOOM_MS);
			// Une machine qu'on vient d'ouvrir : un relevé tout de suite, le premier débit au suivant.
			if (fresh) graph.forget();
			await optional(graph);
			const [docker, place] = await Promise.all([optional(containers), optional(places)]);
			return machineRows({
				ip,
				items: withLabelled(config.services ?? [], docker?.services).flatMap(
					(/** @type {any} */ group) => group.items
				),
				containers: docker?.list,
				tunnels: docker?.vpn?.tunnels,
				dockerIp: place?.dockerIp,
				resolve: place?.resolve,
				measures: lastMeasures
			});
		};
		found.topology = async () => {
			const [built, router, stored, pings, place, docker] = await Promise.all([
				optional(graph),
				optional(found.router),
				optional(proxmox ? () => volumesOf(proxmox, mainVolumes) : undefined),
				optional(ping),
				optional(places),
				// Déjà relevés pour le graphe : pas une requête de plus.
				optional(containers)
			]);
			if (!built) return built;
			const list = router?.devices?.list ? nameDevices(router.devices.list, config.devices) : null;
			const volumes = (stored ?? []).slice(0, 12);
			const services = (pings?.services ?? []).map((/** @type {any} */ s) => ({
				name: s.name,
				state: s.state,
				meta: s.meta ?? '',
				ip: place?.resolve?.(s.href) ?? '',
				...(s.icon ? { icon: s.icon } : {})
			}));
			const boxed = planContainers(docker, place?.dockerIp);
			return {
				...built,
				...(list ? { lanDevices: { list } } : {}),
				...(volumes.length ? { volumes } : {}),
				...(services.length ? { services } : {}),
				...(boxed.length ? { containers: boxed } : {}),
				// La ligne d'une Freebox, en octets par seconde : la seule vitesse que ce relevé connaît.
				...(router?.maxDown ? { lineMbps: Math.round((router.maxDown * 8) / 1e6) } : {})
			};
		};
		proposal = async () => {
			// Le graphe d'abord : il sait quels numéros écrits désignent le même invité de cluster.
			const [proposed] = await Promise.all([detect(), optional(graph)]);
			return {
				...diffGraph(renameTwins(topology ?? {}, twins), proposed),
				total: proposed.nodes.length
			};
		};
	}

	if (found.node) found.node = withLoads(found.node);

	return {
		revision,
		sources: found,
		frigate,
		media,
		proposal,
		lanDevices: readLanRouter,
		zoom,
		homeCatalog: providers.homeassistant ? createHomeCatalog(providers.homeassistant, json) : null,
		apiTree: apiRaw ? async () => apiTree(await apiRaw()) : null,
		blackbox: {
			chain: () => lastChain,
			handles: async () => (await optional(containers))?.handles ?? [],
			reader: containerReader
		},
		// Revérifier les services : les pings et Portainer relèvent au prochain appel, sans attendre.
		recheck: () => {
			ping?.forget();
			containers?.forget();
		},
		places,
		proxmox,
		unraid,
		'node-exporter': linux,
		glances,
		truenas,
		synology,
		cache: new Map()
	};
}

/**
 * Intervalle de chaque widget à source réelle, envoyé au navigateur. Le terminal n'en a pas :
 * il reçoit ses lignes en direct par `/api/stream`.
 * @param {string} [rate] Le réglage Rafraîchissement ; celui de la config par défaut.
 * @param {boolean} [light] Mode léger : les images des caméras, le plus lourd, s'espacent.
 * @returns {Record<string, number>}
 */
export function refreshIntervals(rate, light = false) {
	const { config } = getConfig();
	const types = Object.keys(sources().sources).filter((type) => type !== 'terminal');
	const intervals = refreshTable(
		types,
		configWidgets(config),
		rate ?? config.appearance?.refreshRate
	);
	if (light) {
		for (const key of Object.keys(intervals)) {
			if (typeOfKey(key) === 'cameras') intervals[key] *= LIGHT_CAMERA_FACTOR;
		}
	}
	return intervals;
}

/**
 * Widgets qui ont une source réelle ; vide si la config n'en déclare aucune (mode démo).
 * @returns {string[]}
 */
export function availableWidgets() {
	return Object.keys(sources().sources);
}

/**
 * Lecture sécurisée de la carte Git pour `/api/widgets/[id]` :
 * - `?repo=` est validé AVANT toute lecture et toute clé de cache (uniquement un dépôt configuré) ;
 * - hors LAN (`zone !== 'lan'`), un dépôt privé ou inconnu est ignoré avant création de clé de cache
 *   et produit une réponse strictement identique à un nom inexistant.
 * @param {string} key
/**
 * Indique si au moins une carte Git active pour `key` affiche une vue d'ensemble (`auto`, `tiles`, `table`)
 * et si l'activité 12 semaines y est visible.
 * @param {string} key
 * @param {number} repoCount
 */
function gitCardOverviewFlags(key, repoCount) {
	if (repoCount < 2) return { overview: false, overviewActivity: false };
	const { sources: names } = parseDataKey(key);
	const { config } = getConfig();
	const cards = configWidgets(config).filter((/** @type {any} */ w) => {
		if (w.type !== 'git') return false;
		const wSources = Array.isArray(w.sources) ? w.sources : [];
		if (!names.length) return wSources.length === 0;
		return wSources.join(',') === names.join(',');
	});
	if (!cards.length) return { overview: true, overviewActivity: true };
	const overviewCards = cards.filter((/** @type {any} */ w) => gitViewOf(w.options) !== 'detail');
	const overview = overviewCards.length > 0;
	const overviewActivity = overviewCards.some(
		(/** @type {any} */ w) => !hiddenOf('git', w.options?.hide).has('activity')
	);
	return { overview, overviewActivity };
}

/**
 * Lecture dédiée de la carte Git : valide `?repo=` contre la liste configurée (et la visibilité publique hors LAN)
 * avant toute création de clé de cache serveur ; accepte `?activity=1` pour avancer l'étalement horaire
 * de l'activité 12 semaines uniquement lorsqu'une vue d'ensemble l'affiche.
 * @param {string} key
 * @param {Set<string>} offline
 * @param {string | null | undefined} rawRepo
 * @param {string} [zone]
 * @param {{ overviewActivity?: boolean }} [opts]
 */
export async function fetchGitWidget(
	key,
	offline = new Set(),
	rawRepo = null,
	zone = 'lan',
	opts = {}
) {
	const { sources: names } = parseDataKey(key);
	const base = sources();
	const gitFn = /** @type {any} */ ((names.length ? sourcesFor(names) : base).sources.git);
	const reader = gitFn?.reader;
	if (!reader || offline.has('git')) return fetchWidget(key, offline);

	const outside = zone !== 'lan';
	const candidate = typeof rawRepo === 'string' && reader.hasRepo(rawRepo) ? rawRepo : undefined;
	const flags = gitCardOverviewFlags(key, reader.repoCount?.() ?? 0);

	/**
	 * Lit directement via le lecteur GitHub (qui gère ses propres TTL par endpoint, ETag 304,
	 * déduplication in-flight, étalement et séparation stricte LAN/extérieur). Ainsi un rechargement
	 * de page sert immédiatement toutes les activités et conflits déjà en cache sans aucun appel
	 * supplémentaire à GitHub.
	 * @param {string | null} repo
	 * @param {{ overview: boolean, overviewActivity: boolean }} readFlags
	 */
	const readFromReader = async (repo, readFlags) => {
		const sev = widgetSeverity(key);
		try {
			const data = await reader.read({
				repo,
				outside,
				overview: readFlags.overview,
				overviewActivity: readFlags.overviewActivity
			});
			return {
				data,
				status: /** @type {const} */ ('ok'),
				source: /** @type {const} */ ('live'),
				age: 0,
				...(sev ? { severity: sev } : {})
			};
		} catch {
			return {
				data: null,
				status: /** @type {const} */ ('down'),
				source: /** @type {const} */ ('live'),
				...(sev ? { severity: sev } : {})
			};
		}
	};

	// Avancement étalé de l'activité 12 sem. (`?activity=1`).
	if (opts.overviewActivity && !candidate) {
		return readFromReader(null, { overview: true, overviewActivity: true });
	}

	if (!outside) {
		if (candidate) {
			return readFromReader(candidate, { overview: false, overviewActivity: false });
		}
		return readFromReader(null, flags);
	}

	// Hors LAN : seul un dépôt explicitement public est accepté comme paramètre `?repo=`.
	if (!candidate) {
		return readFromReader(null, flags);
	}
	if (reader.isKnownPublic(candidate)) {
		return readFromReader(candidate, { overview: false, overviewActivity: false });
	}
	if (reader.hasCheckedMeta(candidate)) {
		// Déjà lu et non public (privé ou visibilité inconnue) : ignoré avant toute lecture détaillée.
		return readFromReader(null, flags);
	}
	// Démarrage à froid : on lit d'abord le jeu par défaut, puis on vérifie la visibilité.
	const defaultResult = await readFromReader(null, flags);
	if (reader.isKnownPublic(candidate)) {
		return readFromReader(candidate, { overview: false, overviewActivity: false });
	}
	return defaultResult;
}

/**
 * Gravité effective d'une carte, calculée par la source de vérité unique `severityOf` (`alerts.js`).
 * Pour une carte à plusieurs sources, retient la pire gravité parmi les sources configurées
 * (`critical` > `warning` > `info`).
 * @param {string} key
 * @returns {import('#lib/sources/common.js').Severity | undefined}
 */
function widgetSeverity(key) {
	const { type, sources: names } = parseDataKey(key);
	const { config } = getConfig();
	const providers = config.providers ?? {};
	const instances = sources().instances;
	const chosen = names.length ? names : [cardSource({ type }, instances)].filter(Boolean);
	if (!chosen.length) return undefined;
	const rank = { info: 0, warning: 1, critical: 2 };
	/** @type {import('#lib/sources/common.js').Severity} */
	let worst = 'info';
	for (const name of chosen) {
		if (!name) continue;
		const sev = severityOf(name, providers);
		if (rank[sev] > rank[worst]) worst = sev;
	}
	return worst;
}

/**
 * Données prêtes à afficher d'un widget, sans jamais de clé d'API. Une source en panne donne
 * un état `down` ; un widget sans source réelle reste sur les données factices.
 * @param {string} key Le type de la carte, suivi de ses sources si elle en choisit (`node@pve-garage`).
 * @param {Set<string>} [offline] Sources simulées en panne (`?offline=`).
 * @param {string} [range] Durée du graphique de trafic, ou dépôt GitHub validé.
 * @param {string} [zone] Zone de la visite (`lan` ou `outside`).
 * @returns {Promise<{ data: any, status: 'ok' | 'down', source: 'live' | 'mock', age?: number, severity?: import('#lib/sources/common.js').Severity }>}
 */
export async function fetchWidget(key, offline = new Set(), range, zone = 'lan') {
	const raw = await readWidget(key, offline, range, zone);
	const sev = widgetSeverity(key);
	const result = sev ? { ...raw, severity: sev } : raw;
	// La sourdine se lit à chaque fois, après le cache : posée ou expirée, elle compte tout de suite.
	if (parseDataKey(key).type !== 'alerts' || !Array.isArray(result?.data?.alerts)) return result;
	const mutes = currentMutes();
	const now = Date.now();
	return {
		...result,
		data: {
			...result.data,
			alerts: maintainAlerts(
				muteAlerts(result.data.alerts, mutes, now),
				getConfig().config.maintenance,
				now
			),
			// La sourdine générale, même sans alerte en cours : la carte dit jusqu'à quand.
			muteAll: mutes.all && mutes.all > now ? mutes.all : 0
		}
	};
}

/**
 * @param {string} key
 * @param {Set<string>} offline
 * @param {string} [range]
 * @param {string} [zone]
 * @returns {Promise<any>}
 */
async function readWidget(key, offline, range, zone = 'lan') {
	const { type, sources: names } = parseDataKey(key);
	const base = sources();
	// Une carte qui réunit plusieurs sources (Invités, Stockage, Hyperviseur) les lit chacune à part, puis les assemble.
	const merge = names.length > 1 ? MERGERS[type] : undefined;
	const source = merge
		? (/** @type {string | undefined} */ range) => {
				const { config } = getConfig();
				const off = switchedOff(
					config.topology?.switchedOff ?? [],
					base.instances,
					config.services ?? []
				).sources;
				return Promise.allSettled(
					names.map((name) => {
						const load = sourcesFor([name]).sources[type];
						return load
							? load(range)
							: Promise.reject(new Error(t('{name} : rien à lire', { name })));
					})
				).then((results) => merge(results, names, { off, clusterOf }));
			}
		: (names.length ? sourcesFor(names) : base).sources[type];
	if (!source) return /** @type {any} */ (fetchMockWidgets([type], offline)[type]);
	if (offline.has(type)) return { data: null, status: 'down', source: 'live' };

	const intervals = refreshIntervals();
	const refreshSeconds = intervals[key] ?? intervals[type] ?? 10;
	const ttl = (refreshSeconds * 1000) / 2;
	const outside = zone !== 'lan';
	// Double garde-fou : pour `git`, seule une valeur dans la liste configurée (et publique hors LAN) crée une clé de cache.
	let effectiveRange = range;
	if (type === 'git') {
		const reader = /** @type {any} */ (source).reader;
		if (
			!effectiveRange ||
			!reader?.hasRepo(effectiveRange) ||
			(outside && !reader?.isKnownPublic(effectiveRange))
		) {
			effectiveRange = undefined;
		}
	}
	const cacheKey =
		type === 'traffic'
			? `${key}:${effectiveRange}`
			: type === 'git'
				? outside
					? effectiveRange
						? `${key}:out:${effectiveRange}`
						: `${key}:out`
					: effectiveRange
						? `${key}:${effectiveRange}`
						: key
				: key;
	// Un seul cache, celui des sources par défaut : il repart à zéro avec la config.
	let entry = base.cache.get(cacheKey);
	if (!entry) {
		entry = emptyEntry();
		base.cache.set(cacheKey, entry);
	}
	const read = () =>
		readEntry(entry, {
			ttl,
			refreshSeconds,
			label: key,
			load: () => {
				if (type === 'git') {
					const reader = /** @type {any} */ (source).reader;
					const flags =
						!effectiveRange && reader
							? gitCardOverviewFlags(key, reader.repoCount?.() ?? 0)
							: { overview: false, overviewActivity: false };
					return /** @type {any} */ (source)(effectiveRange, {
						outside,
						overview: flags.overview,
						overviewActivity: flags.overviewActivity
					});
				}
				return source(effectiveRange);
			}
		});
	// Ses données changent en ce moment : on attend un vrai relevé, au plus un par seconde.
	if (Date.now() < (CHANGING.get(type) ?? 0) && Date.now() - entry.at > 1000) {
		entry.at = 0;
		const views = names.length ? names.map((name) => sourcesFor([name])) : [base];
		for (const view of views) /** @type {any} */ (view.sources[type])?.forget?.();
		await read();
		await entry.loading;
	}
	return read();
}

/**
 * Revérifie les services tout de suite (bouton ↻ de la carte Services) : pings et conteneurs relevés à
 * nouveau, cartes Services et Alertes oubliées. Rend les données fraîches de la carte Services.
 */
export async function recheckServices() {
	const base = sources();
	base.recheck();
	for (const key of [...base.cache.keys()]) {
		if (key === 'services' || key === 'alerts') base.cache.delete(key);
	}
	return fetchWidget('services');
}

/** Jusqu'à quand une carte se relève pour de vrai à chaque lecture, par type. @type {Map<string, number>} */
const CHANGING = new Map();

/**
 * Un ordre vient de partir : pendant `ms`, chaque lecture des cartes de ce type interroge la source au lieu de
 * resservir l'ancien état.
 * @param {string} type @param {number} ms
 */
export function expectChange(type, ms) {
	CHANGING.set(type, Date.now() + ms);
	const { cache } = sources();
	for (const key of [...cache.keys()]) if (parseDataKey(key).type === type) cache.delete(key);
}

/**
 * Oublie le dernier relevé d'une carte : ses données viennent de changer ici même.
 * @param {string} key
 */
export function forgetWidget(key) {
	sources().cache.delete(key);
}

/**
 * @param {string[]} keys Clés de données des cartes (voir `fetchWidget`).
 * @param {Set<string>} [offline]
 * @param {string} [range]
 * @param {number} [waitMs] Au-delà, une carte part en `loading` : un service lent ou éteint ne
 *   retient pas toute la page, et le navigateur la redemande aussitôt.
 * @param {string} [zone] Zone de la visite (`lan` ou `outside`).
 */
export async function fetchWidgets(keys, offline, range, waitMs = Infinity, zone = 'lan') {
	const unique = [...new Set(keys)];
	const loading = /** @type {const} */ ({ data: null, status: 'loading', source: 'live' });
	const results = await Promise.all(
		unique.map((key) => {
			const { type } = parseDataKey(key);
			const result =
				type === 'git'
					? fetchGitWidget(key, offline, undefined, zone)
					: fetchWidget(key, offline, range, zone);
			return Number.isFinite(waitMs) ? within(result, waitMs, loading) : result;
		})
	);
	return Object.fromEntries(unique.map((key, i) => [key, results[i]]));
}

/**
 * Ce qui empêche une clé de données d'être servie, ou `null` : sources inconnues ou qui ne vont pas.
 * @param {string} key
 */
export function dataKeyProblem(key) {
	const { type, sources: names } = parseDataKey(key);
	return names.length ? sourcesProblem(type, names, sources().instances) : null;
}

/**
 * Image d'une caméra, servie par notre serveur : Frigate reste invisible du navigateur.
 * @param {string} id
 * @param {number} [height] Un palier de `CAMERA_HEIGHTS` (`frigate.js`).
 * @returns {Promise<Buffer | null>}
 */
export function cameraImage(id, height) {
	return sources().frigate?.image(id, height) ?? Promise.resolve(null);
}

/**
 * Le direct d'une caméra : l'adresse du MJPEG de Frigate et sa session, que seul notre serveur ouvre.
 * @param {string} id
 * @param {number} [height]
 */
export function cameraLiveUrl(id, height) {
	return sources().frigate?.liveUrl(id, height) ?? Promise.resolve(null);
}

/**
 * Une détection d'une caméra : miniature ou instantané (des octets), ou l'adresse de son clip.
 * @param {string} camera
 * @param {string} id
 * @param {'thumbnail' | 'snapshot' | 'clip'} kind
 */
export function cameraEventMedia(camera, id, kind) {
	return sources().frigate?.eventMedia(camera, id, kind) ?? Promise.resolve(null);
}

/**
 * La chronologie d'une caméra pour la lightbox ; `null` sans Frigate ou pour une caméra inconnue.
 * @param {string} camera
 */
export function cameraTimeline(camera) {
	return sources().frigate?.timeline(camera) ?? Promise.resolve(null);
}

/**
 * Un passage de l'enregistrement d'une caméra, à relayer.
 * @param {string} camera
 * @param {{ start: number, end: number }} range
 */
export function cameraRecordingClip(camera, range) {
	return sources().frigate?.recordingClip(camera, range) ?? Promise.resolve(null);
}

/** Le PTZ est-il permis ? La coche « Piloter les caméras » de la source Frigate. */
export const ptzEnabled = () => getConfig().config.providers?.frigate?.ptz === true;

/**
 * Le PTZ d'une caméra, s'il est permis et qu'elle en a.
 * @param {string} camera
 */
export async function cameraPtzInfo(camera) {
	if (!ptzEnabled()) return null;
	return (await sources().frigate?.ptzInfo(camera)) ?? null;
}

/**
 * Envoie un ordre de PTZ à Frigate : un mouvement, STOP, ou une position enregistrée de cette caméra.
 * @param {string} camera
 * @param {string} command
 * @returns {Promise<boolean>} Faux si l'ordre n'est pas permis.
 */
export async function cameraPtz(camera, command) {
	const info = await cameraPtzInfo(camera);
	const frigate = sources().frigate;
	if (!info || !frigate) return false;
	const allowed =
		PTZ_MOVES.includes(/** @type {any} */ (command)) ||
		(command.startsWith('preset_') && info.presets.includes(command.slice('preset_'.length)));
	if (!allowed) return false;
	await sendPtz(await frigate.socketTarget(), camera, command);
	return true;
}

/**
 * Le TOP d'une machine Glances, par le nom de sa source : ses processus, CPU ou RAM d'abord. `null` pour
 * une source qui n'est pas Glances.
 * @param {string} name
 * @param {'cpu' | 'mem'} by
 */
export async function machineTop(name, by) {
	const instance = sources().instances.find((item) => item.name === name);
	if (instance?.kind !== 'glances') return null;
	return (await sourcesFor([name]).glances?.top(by)) ?? null;
}

const TTY_TTL_MS = 5 * 60_000;
const MAX_LIVE_LINE = 2000;
/** @type {Map<string, { tty: boolean, at: number }>} */
const containerTty = new Map();

/**
 * Les dernières lignes du journal d'un conteneur, masquées des secrets connus, pour le lecteur en direct.
 * `null` si la source (Docker ou Portainer) ou le conteneur n'existe pas.
 * @param {string} source Nom de l'instance dans `providers`.
 * @param {string} name Nom du conteneur.
 * @param {{ since?: number, tail?: number }} [options] `since` en secondes entières.
 */
export async function containerLogs(source, name, { since = 0, tail = 200 } = {}) {
	const instance = sources().instances.find((item) => item.name === source);
	if (!instance || (instance.kind !== 'portainer' && instance.kind !== 'docker')) return null;
	const { reader, handles } = sourcesFor([source]).blackbox;
	if (!reader) return null;
	const handle = (await handles()).find((one) => one.name === name);
	if (!handle) return null;
	const key = `${source}:${handle.id}`;
	const now = Date.now();
	const cached = containerTty.get(key);
	let tty = cached && now - cached.at < TTY_TTL_MS ? cached.tty : undefined;
	if (tty === undefined) {
		tty = (await reader.inspect(handle)).tty === true;
		containerTty.delete(key);
		containerTty.set(key, { tty, at: now });
		if (containerTty.size > 200) containerTty.delete(containerTty.keys().next().value ?? '');
	}
	const secrets = secretValues();
	const raw = await reader.logs(handle, { since, tail, tty });
	const lines = raw.map((/** @type {import('#lib/blackbox/logs.js').Line} */ line) => {
		// Coupée après le masquage : un secret à cheval sur la coupe ne passe pas.
		const text = maskSecrets(line.text, secrets).slice(0, MAX_LIVE_LINE);
		return { t: line.t, text, err: isErrorLine(text) };
	});
	return { source, name: handle.name, lines };
}

/**
 * Le WebSocket MSE de go2rtc d'une caméra, par Frigate, pour le relais du vrai direct.
 * @param {string} id
 * @param {'main' | 'sub'} quality
 */
export function cameraMseTarget(id, quality) {
	return sources().frigate?.mseTarget(id, quality) ?? Promise.resolve(null);
}

/**
 * Une image de la carte Galerie. Hors du réseau local, jamais celles d'un dossier ni d'Immich.
 * @param {string} name La source. @param {string} id @param {import('#lib/zones.js').Zone} zone
 */
export async function galleryImage(name, id, zone) {
	const source = sources().instances.find((item) => item.name === name && item.kind === 'gallery');
	if (!source) return null;
	const gallery = galleryOf(name, source.config);
	return gallery.personal && zone !== 'lan' ? null : gallery.image(id);
}

/**
 * Affiche d'un flux Plex, servie par notre serveur : la clé de Tautulli reste ici.
 * @param {string} id
 */
export function plexPoster(id) {
	return sources().media.poster(id);
}

/**
 * Marque une alerte comme vue, et force sa prochaine lecture à en tenir compte.
 * @param {string} id
 */
export function seeAlert(id) {
	const known = tracker.see(id);
	if (known) sources().cache.delete('alerts');
	return known;
}

/** Force le prochain relevé d'un widget sans attendre son TTL de cache serveur. @param {string} name */
export function invalidateWidget(name) {
	if (name === 'alerts' && current && !current.sources.alerts) {
		current = undefined;
		return;
	}
	current?.cache.delete(name);
}

/**
 * L'IP de l'hôte Docker, pour le bouton SSH du terminal quand Portainer est joint par son nom de
 * conteneur. `''` si on ne la connaît pas.
 */
export async function dockerHostAddress() {
	return (await optional(sources().places))?.dockerIp ?? '';
}

/**
 * Ce qui tourne sur une machine de la carte Flux, et ses débits. Tant qu'on la redemande, ses conteneurs
 * sont relevés avec le graphe.
 * @param {string} ip
 */
export function flowZoom(ip) {
	return sources().zoom?.(ip) ?? Promise.resolve({ rows: [], more: 0 });
}

/** Les courbes d'une capture, nommées et horodatées. @param {string} name @param {string} unit @param {number | undefined} max @param {(number | null)[]} times @param {(number | null)[] | null | undefined} values */
const trace = (name, unit, max, times, values) => ({
	name,
	unit,
	...(max ? { max } : {}),
	points: /** @type {[number, number][]} */ (
		(values ?? []).flatMap((value, i) =>
			value === null || times[i] === null
				? []
				: [[Number(times[i]) * 1000, Math.round(value * 10) / 10]]
		)
	)
});

/**
 * Ce que la boîte noire lit : la chaîne du dernier relevé, les conteneurs et leur lecture, et les courbes de la
 * dernière heure (la latence de la cible en cause, sinon l'invité qui porte la panne et son hôte).
 */
export async function blackboxSources() {
	const built = sources();
	const { services } = (await fetchWidget('services').catch(() => null))?.data ?? {};
	const { proxmox } = built;
	/** @param {string} id Une alerte. @param {{ id: string, name: string }[]} lanes */
	const curves = async (id, lanes) => {
		const now = Math.floor(Date.now() / 1000);
		const target = /^latency:(.+)$/.exec(id)?.[1];
		if (target) {
			const { times, ms, loss } = archiveOf(latencyId(target), LATENCY_MEASURES).series(1, now);
			return [
				trace(`Latence · ${target}`, 'ms', undefined, times, ms),
				trace(`Pertes · ${target}`, '%', 100, times, loss)
			];
		}
		const vmid = lanes.map((lane) => /^guest:(.+)$/.exec(lane.id)?.[1]).find(Boolean);
		const [guest, node] = await Promise.all([
			vmid ? optional(() => /** @type {any} */ (proxmox).guestTraffic(vmid, '1h')) : null,
			optional(proxmox ? () => proxmox.traffic('1h') : undefined)
		]);
		if (guest || node) {
			return [
				...(guest
					? [
							trace(`CPU · ${guest.name}`, '%', 100, guest.times, guest.cpu),
							trace(`RAM · ${guest.name}`, '%', 100, guest.times, guest.ram)
						]
					: []),
				...(node
					? [
							trace(`CPU · ${node.name}`, '%', 100, node.times, node.cpu),
							trace(`RAM · ${node.name}`, '%', 100, node.times, node.ram),
							trace(`Pression I/O · ${node.name}`, '%', 100, node.times, node.io)
						].slice(guest ? 1 : 0)
					: [])
			];
		}
		// Sans Proxmox : la première machine que Preemdesk relève lui-même.
		const machine = built.instances.find(({ kind }) => isRecorded(kind));
		if (!machine) return [];
		const archive = archiveOf(
			machine.name,
			MEASURES_OF[/** @type {keyof typeof MEASURES_OF} */ (machine.kind)]
		);
		const { times, cpu, ram } = archive.series(1, now);
		return [
			trace(`CPU · ${machine.name}`, '%', 100, times, cpu),
			trace(`RAM · ${machine.name}`, '%', 100, times, ram)
		];
	};
	return {
		chain: built.blackbox.chain(),
		handles: await built.blackbox.handles(),
		reader: built.blackbox.reader,
		/** @param {{ service?: string }} alert */
		tileOf: (alert) => (alert.service ? tileOf(services, alert.service)?.name : undefined),
		curves
	};
}

/**
 * Les appareils que la box ou le routeur connaît, adresses MAC comprises : pour le serveur seulement.
 * @returns {Promise<import('./devices.js').Device[]>}
 */
export async function lanDevices() {
	return (await optional(sources().lanDevices ?? undefined))?.devices?.list ?? [];
}

/** Ce que la détection propose d'ajouter à la topologie déclarée. */
export function proposeTopology() {
	return sources().proposal?.() ?? Promise.resolve({ nodes: [], links: [], total: 0 });
}

/**
 * L'arbre de la réponse d'une source `api`, pour choisir les champs d'une carte : `null` sans cette source.
 * @param {string} name
 */
export function apiFields(name) {
	return sourcesFor([name]).apiTree?.() ?? Promise.resolve(null);
}

/**
 * Toutes les entités Home Assistant d'une carte Maison, pour son menu ENTITÉS : celles de la source qu'elle
 * nomme, sinon de la première.
 * @param {string[]} names
 */
export function homeCatalog(names = []) {
	const built = names.length ? sourcesFor(names) : sources();
	return built.homeCatalog?.() ?? Promise.resolve([]);
}
