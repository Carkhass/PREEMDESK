import { demuxLogs, parseLines } from '#lib/blackbox/logs.js';
import { LOGOS } from '#lib/widgets/services/logos.js';
import { mentionsOf } from './managers.js';
import { t } from '#lib/i18n/t.js';

/** Arrêts demandés : `docker stop` envoie SIGTERM (143), ce n'est pas une panne. */
const CLEAN_EXIT = new Set([0, 143]);
const HOST_NAME_TTL_MS = 10 * 60 * 1000;

/**
 * Raison pour laquelle un conteneur mérite une alerte, ou `null` s'il va bien.
 * @param {{ State?: string, Status?: string }} container
 */
export function containerProblem({ State: state, Status: status = '' }) {
	if (status.includes('(unhealthy)')) return 'unhealthy';
	if (state === 'restarting') return t('redémarre en boucle');
	if (state === 'dead') return t('mort');
	if (state === 'exited') {
		const code = Number(/Exited \((\d+)\)/.exec(status)?.[1] ?? 0);
		if (!CLEAN_EXIT.has(code)) return t('arrêté, code {code}', { code });
	}
	return null;
}

/** @type {[RegExp, string][]} */
const UPTIME_UNITS = [
	[/^months?$/, 'mois'],
	[/^weeks?$/, 'sem'],
	[/^days?$/, 'j'],
	[/^hours?$/, 'h'],
	[/^minutes?$/, 'min'],
	[/^seconds?$/, 's']
];

/**
 * « Up 15 hours (healthy) » devient « 15 h » : assez court pour tenir sur une pastille.
 * @param {string} status Le `Status` de Docker.
 */
export function shortStatus(status) {
	if (!status.startsWith('Up ')) return /^Exited/.test(status) ? t('arrêté') : status;
	const text = status.slice(3).replace(/\s*\(.*\)$/, '');
	if (/^Less than/.test(text)) return '< 1 min';
	const parts = /^(?:About )?(an?|\d+) (\w+)$/.exec(text);
	const unit = parts && UPTIME_UNITS.find(([pattern]) => pattern.test(parts[2]));
	if (!parts || !unit) return text;
	return `${/\d/.test(parts[1]) ? parts[1] : '1'} ${t(unit[1])}`;
}

/** @param {unknown} value Une adresse web, rien d'autre : une étiquette ne mène pas à `javascript:`. */
const webAddress = (value) => (/^https?:\/\/\S+$/i.test(String(value ?? '')) ? String(value) : '');

/** @param {unknown} value */
const isTruthyLabel = (value) =>
	['true', '1', 'yes', 'oui'].includes(
		String(value ?? '')
			.trim()
			.toLowerCase()
	);
/** @param {unknown} value */
const isFalsyLabel = (value) =>
	['false', '0', 'no', 'non'].includes(
		String(value ?? '')
			.trim()
			.toLowerCase()
	);
/** @param {unknown} value */
function labelSeverity(value) {
	const raw = String(value ?? '')
		.trim()
		.toLowerCase();
	if (raw === 'critical' || raw === 'critique') return 'critical';
	if (raw === 'warning' || raw === 'warn' || raw === 'alerte') return 'warning';
	if (raw === 'info') return 'info';
	return '';
}

/**
 * Les tuiles que les conteneurs déclarent eux-mêmes, par leurs étiquettes : `preemdesk.name` et
 * `preemdesk.href` au moins ; `preemdesk.group`, `preemdesk.ping` (une adresse, ou `false`),
 * `preemdesk.mono`, `preemdesk.metric`, `preemdesk.icon`, `preemdesk.meta`, `preemdesk.severity`,
 * `preemdesk.frame` (`true`/`false`) et `preemdesk.ignore` (`true`) en option.
 * @param {any[]} containers Réponse Docker, chaque conteneur avec son `name`.
 * @returns {{ group: string, item: Record<string, unknown> }[]}
 */
export function labelledServices(containers) {
	return containers.flatMap((container) => {
		const labels = container.Labels ?? {};
		if (isTruthyLabel(labels['preemdesk.ignore'])) return [];
		const name = String(labels['preemdesk.name'] ?? '').trim();
		const href = webAddress(labels['preemdesk.href']);
		if (!name || !href) return [];
		const ping = labels['preemdesk.ping'];
		const mono = String(labels['preemdesk.mono'] ?? '').trim();
		const metric = String(labels['preemdesk.metric'] ?? '').trim();
		const rawIcon = String(labels['preemdesk.icon'] ?? '')
			.trim()
			.toLowerCase();
		const icon = rawIcon && rawIcon in LOGOS ? rawIcon : '';
		const meta = String(labels['preemdesk.meta'] ?? '')
			.trim()
			.slice(0, 80);
		const severity = labelSeverity(labels['preemdesk.severity']);
		const frame = isFalsyLabel(labels['preemdesk.frame'])
			? false
			: isTruthyLabel(labels['preemdesk.frame'])
				? true
				: undefined;
		return [
			{
				group: String(labels['preemdesk.group'] ?? '').trim() || 'Docker',
				item: {
					name,
					href,
					container: container.name,
					...(webAddress(ping) ? { ping } : isFalsyLabel(ping) ? { ping: false } : {}),
					...(mono ? { mono: mono.slice(0, 3).toUpperCase() } : {}),
					...(metric ? { metric } : {}),
					...(icon ? { icon } : {}),
					...(meta ? { meta } : {}),
					...(severity ? { severity } : {}),
					...(frame !== undefined ? { frame } : {})
				}
			}
		];
	});
}

/**
 * Sources / API déclarées par étiquettes Docker (`preemdesk.api`, `preemdesk.api.url`, `preemdesk.href`).
 * Sert à préremplir la découverte dans `/settings`, jamais à écrire un secret ou une source sans accord.
 * @param {any[]} containers
 * @returns {{ container: string, kind: string, name?: string, url?: string, href?: string }[]}
 */
export function labelledSources(containers) {
	return containers.flatMap((container) => {
		const labels = container.Labels ?? {};
		if (isTruthyLabel(labels['preemdesk.ignore'])) return [];
		const kind = String(labels['preemdesk.api'] ?? labels['preemdesk.source'] ?? '')
			.trim()
			.toLowerCase();
		if (!kind || !/^[a-z0-9-]+$/.test(kind)) return [];
		const url = webAddress(labels['preemdesk.api.url'] ?? labels['preemdesk.url']);
		const href = webAddress(labels['preemdesk.href']);
		const name = String(labels['preemdesk.name'] ?? '').trim();
		return [
			{
				container: String(container.name ?? '').trim(),
				kind,
				...(name ? { name } : {}),
				...(url || href ? { url: url || href } : {}),
				...(href ? { href } : {})
			}
		];
	});
}

/**
 * La section `services` du YAML, complétée des tuiles déclarées par étiquettes. Le YAML l'emporte : une
 * tuile du même nom n'est pas doublée.
 * @param {{ group: string, items: any[] }[]} groups
 * @param {{ group: string, item: Record<string, unknown> }[]} [labelled]
 */
export function withLabelled(groups, labelled = []) {
	const known = new Set(
		groups.flatMap((group) => group.items.map((item) => item.name.toLowerCase()))
	);
	const merged = groups.map((group) => ({ ...group, items: [...group.items] }));
	for (const { group, item } of labelled) {
		const key = String(item.name).toLowerCase();
		if (known.has(key)) continue;
		known.add(key);
		let home = merged.find((other) => other.group === group);
		if (!home) merged.push((home = { group, items: [] }));
		home.items.push(item);
	}
	return merged;
}

/** @type {RegExp} Extensions de fichiers individuels (config, socket, script) écartées des montages partagés. */
const FILE_MOUNT = /\.[a-z0-9]{1,8}$/i;
/** Préfixes hôte usuels de montages de stockage / partage réseau (NFS, SMB, disques montés). */
const STORAGE_PREFIX = /^\/(?:mnt|media|srv|nfs|smb|net)\//;

/**
 * Montages de stockage susceptibles d'être partagés entre conteneurs (NFS, SMB, dataset, volume nommé).
 * Les fichiers isolés (`app.py`, `docker.sock`, certificats) sont ignorés. Reste côté serveur.
 * @param {any} container
 * @returns {string[]}
 */
export function storageMounts(container) {
	const raw = Array.isArray(container?.Mounts) ? container.Mounts : [];
	/** @type {string[]} */
	const out = [];
	for (const mount of raw) {
		if (mount?.Type === 'bind') {
			const source = String(mount.Source ?? '').replace(/\/+$/, '');
			if (!STORAGE_PREFIX.test(source)) continue;
			const base = source.slice(source.lastIndexOf('/') + 1);
			if (!base || FILE_MOUNT.test(base)) continue;
			out.push(source);
		} else if (mount?.Type === 'volume' && mount.Name) {
			out.push(`volume:${String(mount.Name)}`);
		}
	}
	return [...new Set(out)];
}
/**
 * @param {any[]} containers Réponse Docker, tous environnements confondus.
 * @param {string[]} [ignore] Conteneurs à ne pas signaler.
 */
export function mapContainers(containers, ignore = []) {
	const named = containers.map((container) => ({
		...container,
		name: String(container.Names?.[0] ?? container.Id ?? '—').replace(/^\//, '')
	}));
	const isVpn = (/** @type {any} */ container) => /gluetun/i.test(container.Image ?? '');
	// `network_mode: service:x` (Compose) ou `--network container:x` : le conteneur hôte, par son
	// identifiant ou par son nom.
	const lenderOf = (/** @type {any} */ container) =>
		/^container:(.+)$/.exec(String(container.HostConfig?.NetworkMode ?? ''))?.[1];
	/** @param {any} gateway */
	const clientsOf = (gateway) =>
		named
			.filter((container) => {
				const lender = lenderOf(container);
				return lender !== undefined && (lender === gateway.Id || lender === gateway.name);
			})
			.map((container) => container.name);
	// `depends_on` de Compose : `db:service_started:false,redis:…`, en noms de services du même projet.
	/** @param {any} container */
	const needsOf = (container) => {
		const labels = container.Labels ?? {};
		const project = labels['com.docker.compose.project'];
		return String(labels['com.docker.compose.depends_on'] ?? '')
			.split(',')
			.map((entry) => entry.split(':')[0].trim())
			.filter(Boolean)
			.flatMap((service) => {
				const found = named.find(
					(other) =>
						other.Labels?.['com.docker.compose.project'] === project &&
						other.Labels?.['com.docker.compose.service'] === service
				);
				return found ? [found.name] : [];
			});
	};
	// Tout conteneur qui prête son réseau, quelle que soit son image ; un tunnel VPN même sans client.
	const gateways = named.filter((container) => isVpn(container) || clientsOf(container).length);
	const isGateway = new Set(gateways.map((gateway) => gateway.name));
	const ignoredContainer = (/** @type {any} */ container) =>
		ignore.includes(container.name) || isTruthyLabel(container.Labels?.['preemdesk.ignore']);
	return {
		vpn: gateways.length
			? {
					// `vpn: false` : un réseau partagé qui ne sort pas par un tunnel (pas de « Sortie VPN »).
					tunnels: gateways.map((gateway) => ({
						name: gateway.name,
						clients: clientsOf(gateway),
						...(isVpn(gateway) ? {} : { vpn: false })
					}))
				}
			: null,
		// Ce que la carte Services affiche : ni identifiant, ni image, ni adresse.
		list: named
			.filter((container) => !ignoredContainer(container))
			.map((container) => {
				const reason = containerProblem(container);
				const needs = needsOf(container);
				const mounts = storageMounts(container);
				return {
					name: container.name,
					state: reason ? 'failing' : container.State === 'running' ? 'running' : 'stopped',
					...(reason ? { reason } : {}),
					status: shortStatus(String(container.Status ?? '')),
					ports: (container.Ports ?? []).flatMap((/** @type {any} */ port) =>
						port.PublicPort ? [port.PublicPort] : []
					),
					gateway: isGateway.has(container.name),
					...(needs.length ? { needs } : {}),
					...(mounts.length ? { mounts } : {})
				};
			}),
		// De quoi relever les débits. Reste côté serveur : seule la carte Flux en reçoit le résultat.
		refs: named
			.filter((container) => container.State === 'running')
			.map((container) => ({
				name: container.name,
				id: container.Id,
				environment: container.environment
			})),
		// De quoi lire un conteneur, arrêté compris, pour la boîte noire. Reste côté serveur.
		handles: named.map((container) => ({
			name: container.name,
			id: container.Id,
			environment: container.environment,
			imageId: container.ImageID,
			label: imageLabel(container),
			service: container.Labels?.['com.docker.compose.service']
		})),
		// Les tuiles des étiquettes : rejoignent la section `services` côté serveur.
		services: labelledServices(named.filter((container) => !ignoredContainer(container))),
		discoveredSources: labelledSources(named.filter((container) => !ignoredContainer(container))),
		total: named.length,
		running: named.filter((container) => container.State === 'running').length,
		failing: named
			.filter((container) => !ignoredContainer(container))
			.flatMap((container) => {
				const reason = containerProblem(container);
				return reason ? [{ name: container.name, reason }] : [];
			})
	};
}

/**
 * Les conteneurs du Plan 2D : leur nom, leur état et la machine qui les porte. Rien d'autre ne part au navigateur.
 * @param {{ list?: { name: string, state: string }[] } | null | undefined} docker
 * @param {string | undefined} ip L'adresse de l'hôte Docker.
 */
export const planContainers = (docker, ip) =>
	ip
		? (docker?.list ?? []).map(({ name, state }) => ({
				name,
				state: state === 'failing' ? 'down' : state === 'running' ? 'up' : 'off',
				ip
			}))
		: [];

/**
 * La version d'une image, telle qu'on la dit : son étiquette OCI, sinon son tag, sinon le début de son empreinte.
 * @param {any} container
 */
function imageLabel({ Image = '', ImageID = '', Labels }) {
	const tag = /:([^/:@]+)(?:@.*)?$/.exec(Image)?.[1];
	return (
		Labels?.['org.opencontainers.image.version'] ||
		(tag && tag !== 'latest' ? tag : String(ImageID).replace('sha256:', '').slice(0, 7)) ||
		Image
	);
}

/** Une heure de Docker ; « 0001-01-01 », jamais arrivée, n'en est pas une. @param {unknown} text */
const moment = (text) => {
	const t = Date.parse(String(text));
	return t > 0 ? t : null;
};

/**
 * Ce que la boîte noire et l'assistant gardent d'un `inspect` : une liste blanche. Jamais `Env`, où vivent les
 * secrets, ni les étiquettes, sauf l'adresse du projet de l'image (ses notes de version).
 * @param {any} container
 */
export function containerFacts(container) {
	const state = container?.State ?? {};
	const config = container?.Config ?? {};
	return {
		image: config.Image,
		version: imageLabel({ Image: config.Image, ImageID: container?.Image, Labels: config.Labels }),
		project: config.Labels?.['org.opencontainers.image.source'],
		status: state.Status,
		running: state.Running === true,
		exit: state.ExitCode ?? null,
		oom: state.OOMKilled === true,
		restarts: container?.RestartCount ?? 0,
		health: state.Health?.Status,
		startedAt: moment(state.StartedAt),
		finishedAt: moment(state.FinishedAt),
		tty: container?.Config?.Tty === true
	};
}

/** Les dernières lignes demandées à Docker : au-delà, un conteneur bavard pèserait des mégaoctets. */
const LOG_TAIL = 2000;

/**
 * L'état et le journal d'un conteneur, par Portainer ou par Docker. Uniquement des GET.
 * @param {string} kind `portainer` ou `docker`
 * @param {{ url?: string, key?: string, insecure?: boolean }} options
 * @param {typeof import('./http.server.js').request} request
 */
export function createContainerReader(kind, { url = DOCKER_SOCKET, key, insecure }, request) {
	const docker = kind === 'docker' ? dockerEndpoint(url) : null;
	const settings = docker?.settings ?? { headers: { 'X-API-Key': String(key) }, insecure };
	/** @param {{ id: string, environment: number }} handle */
	const base = ({ id, environment }) =>
		docker
			? `${docker.base}/containers/${id}`
			: `${url}/api/endpoints/${environment}/docker/containers/${id}`;
	/** @param {string} path @param {Record<string, any>} [more] */
	const get = async (path, more) => {
		const answer = await request(path, { ...settings, ...more });
		if (answer.status !== 200) throw new Error(`HTTP ${answer.status}`);
		return answer;
	};
	return {
		/** @param {{ id: string, environment: number }} handle */
		inspect: async (handle) => containerFacts(JSON.parse((await get(`${base(handle)}/json`)).body)),
		/**
		 * Le conteneur, parmi `candidates`, que nomment ses variables d'environnement ou son journal depuis `since`
		 * (secondes) : une dépendance que rien ne déclare. Les valeurs ne sortent pas d'ici, seul le nom trouvé.
		 * @param {{ id: string, environment: number }} handle
		 * @param {{ name: string, service?: string }[]} candidates
		 * @param {number} since
		 */
		mentions: async (handle, candidates, since) => {
			const raw = JSON.parse((await get(`${base(handle)}/json`)).body);
			const env = Array.isArray(raw?.Config?.Env) ? raw.Config.Env : [];
			const query = new URLSearchParams({ stdout: '1', stderr: '1', timestamps: '1', tail: '200' });
			query.set('since', String(since));
			const { buffer } = await get(`${base(handle)}/logs?${query}`, {
				binary: true,
				timeoutMs: 8000
			});
			const lines = parseLines(demuxLogs(buffer ?? Buffer.alloc(0), raw?.Config?.Tty === true));
			return mentionsOf({ env, lines: lines.map((line) => line.text) }, candidates);
		},
		/**
		 * @param {{ id: string, environment: number }} handle
		 * @param {{ since: number, tty?: boolean, tail?: number }} options `since` en secondes.
		 */
		logs: async (handle, { since, tty, tail = LOG_TAIL }) => {
			const query = new URLSearchParams({
				stdout: '1',
				stderr: '1',
				timestamps: '1',
				tail: String(tail),
				since: String(since)
			});
			const { buffer } = await get(`${base(handle)}/logs?${query}`, {
				binary: true,
				timeoutMs: 8000
			});
			return parseLines(demuxLogs(buffer ?? Buffer.alloc(0), tty));
		}
	};
}

const TRAFFIC_METRIC = /^docker\.(.+)\.(?:down|up)$/;
const SHOWN_CLIENTS = 2;

/**
 * Octets reçus et envoyés d'après une réponse `stats`. Un conteneur derrière un tunnel n'a pas de
 * réseau à lui, donc pas de compteur : son trafic est dans celui du tunnel.
 * @param {any} stats
 * @returns {{ down: number, up: number } | null}
 */
export function networkBytes(stats) {
	const networks = /** @type {any[]} */ (Object.values(stats?.networks ?? {}));
	if (!networks.length) return null;
	return {
		down: networks.reduce((sum, network) => sum + (network.rx_bytes ?? 0), 0),
		up: networks.reduce((sum, network) => sum + (network.tx_bytes ?? 0), 0)
	};
}

/**
 * Conteneurs à relever : les tunnels, et ceux que la config cite. Pas les autres : inutile de tous
 * les interroger à chaque relevé.
 * @param {{ vpn?: { tunnels: { name: string }[] } | null, refs?: { name: string, id: string, environment: number }[] } | null} docker
 * @param {(string | undefined)[]} [metrics] Les mesures citées dans la section `topology`.
 */
export function watchedContainers(docker, metrics = []) {
	const names = new Set((docker?.vpn?.tunnels ?? []).map((tunnel) => tunnel.name));
	for (const metric of metrics) {
		const name = TRAFFIC_METRIC.exec(metric ?? '')?.[1];
		if (name) names.add(name);
	}
	return (docker?.refs ?? []).filter((ref) => names.has(ref.name));
}

/**
 * Qui passe par chaque tunnel : se met à jour seul quand un conteneur s'y rattache.
 * @param {{ vpn?: { tunnels: { name: string, clients: string[] }[] } | null } | null} docker
 * @returns {Record<string, string>}
 */
export function tunnelClients(docker) {
	return Object.fromEntries(
		(docker?.vpn?.tunnels ?? []).flatMap(({ name, clients }) => {
			const others = clients.length - SHOWN_CLIENTS;
			const shown = clients.slice(0, SHOWN_CLIENTS).join(', ');
			const key = `docker.${name}.clients`;
			// La vue 3D n'a la place que des premiers ; le Plan 2D les écrit tous.
			return others > 0
				? [
						[key, `${shown} +${others}`],
						[`${key}.all`, clients.join(', ')]
					]
				: [[key, shown]];
		})
	);
}

/**
 * Lecture seule : la réponse `stats` de chaque conteneur demandé, sans attendre un second relevé
 * (`one-shot`). Un relevé qui échoue ne donne rien pour ce conteneur, sans toucher aux autres.
 * @param {(id: string, environment: number) => string} statsUrl
 * @param {Record<string, any>} settings
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
function statsReader(statsUrl, settings, json) {
	/**
	 * @param {{ name: string, id: string, environment: number }[]} refs
	 * @returns {Promise<Record<string, any>>} Par nom de conteneur.
	 */
	return async (refs) =>
		Object.fromEntries(
			await Promise.all(
				refs.map(async ({ name, id, environment }) => {
					const url = `${statsUrl(id, environment)}?stream=false&one-shot=true`;
					return [name, await json(url, settings).catch(() => null)];
				})
			)
		);
}

/**
 * Les compteurs réseau des conteneurs demandés.
 * @param {(id: string, environment: number) => string} statsUrl
 * @param {Record<string, any>} settings
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
function trafficReader(statsUrl, settings, json) {
	const read = statsReader(statsUrl, settings, json);
	/** @param {{ name: string, id: string, environment: number }[]} refs */
	return async (refs) =>
		Object.fromEntries(
			Object.entries(await read(refs)).map(([name, stats]) => [name, networkBytes(stats)])
		);
}

/**
 * @typedef {{ total: number, system: number }} CpuSample Les compteurs du processeur d'un relevé.
 */

/**
 * Le CPU et la RAM d'un conteneur d'après sa réponse `stats`. Le CPU se compte comme `docker stats`
 * (100 % par cœur occupé), entre ce relevé et le précédent (`previous`) : une lecture `one-shot` n'a pas de
 * `precpu_stats`. La RAM sans le cache de fichiers inactif, comme `docker stats` aussi.
 * @param {any} stats
 * @param {CpuSample} [previous]
 * @returns {{ cpu: number | null, mem: number | null, limit: number | null, sample: CpuSample | null }}
 */
export function containerUsage(stats, previous) {
	const cpu = stats?.cpu_stats;
	const total = Number(cpu?.cpu_usage?.total_usage);
	const system = Number(cpu?.system_cpu_usage);
	const sample = Number.isFinite(total) && Number.isFinite(system) ? { total, system } : null;
	const before = stats?.precpu_stats?.system_cpu_usage
		? {
				total: Number(stats.precpu_stats.cpu_usage?.total_usage),
				system: Number(stats.precpu_stats.system_cpu_usage)
			}
		: previous;
	const cores = Number(cpu?.online_cpus) || cpu?.cpu_usage?.percpu_usage?.length || 1;
	const spent = sample && before ? sample.total - before.total : NaN;
	const elapsed = sample && before ? sample.system - before.system : NaN;
	const memory = stats?.memory_stats;
	const usage = Number(memory?.usage);
	const cache = Number(
		memory?.stats?.inactive_file ?? memory?.stats?.total_inactive_file ?? memory?.stats?.cache ?? 0
	);
	const limit = Number(memory?.limit);
	return {
		cpu: elapsed > 0 && spent >= 0 ? (spent / elapsed) * cores * 100 : null,
		mem: Number.isFinite(usage) ? Math.max(0, usage - (Number.isFinite(cache) ? cache : 0)) : null,
		limit: Number.isFinite(limit) && limit > 0 ? limit : null,
		sample
	};
}

/**
 * La carte Conteneurs : chaque conteneur, son état, son CPU et sa RAM. Ceux en défaut d'abord, puis ceux
 * qui tournent, les plus gourmands en tête, puis les arrêtés.
 * @param {{ list: any[], total: number, running: number }} docker La forme de `mapContainers`.
 * @param {Record<string, { cpu: number | null, mem: number | null, limit: number | null }>} usage Par nom.
 */
export function containerRows(docker, usage) {
	// shortcut: usage lu par nom ; deux hôtes de Portainer avec un conteneur du même nom partagent ses chiffres,
	// à clé par environnement et identifiant le jour où ça compte.
	const rank = (/** @type {any} */ item) =>
		item.state === 'failing' ? 0 : item.state === 'running' ? 1 : 2;
	const rows = docker.list.map((item) => ({
		name: String(item.name),
		state: String(item.state),
		...(item.reason ? { reason: String(item.reason) } : {}),
		status: String(item.status ?? ''),
		cpu: usage[item.name]?.cpu ?? null,
		mem: usage[item.name]?.mem ?? null,
		limit: usage[item.name]?.limit ?? null
	}));
	rows.sort(
		(a, b) => rank(a) - rank(b) || (b.cpu ?? -1) - (a.cpu ?? -1) || a.name.localeCompare(b.name)
	);
	return {
		total: docker.total,
		running: docker.running,
		failing: rows.filter((row) => row.state === 'failing').length,
		rows
	};
}

/**
 * Le CPU et la RAM des conteneurs qui tournent, relevé après relevé : chaque lecture garde ses compteurs
 * pour calculer le CPU de la suivante.
 * @param {(id: string, environment: number) => string} statsUrl
 * @param {Record<string, any>} settings
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
function usageReader(statsUrl, settings, json) {
	const read = statsReader(statsUrl, settings, json);
	/** @type {Map<string, CpuSample>} */
	const previous = new Map();
	/** @param {{ name: string, id: string, environment: number }[]} refs */
	return async (refs) => {
		const stats = await read(refs);
		const ids = new Map(refs.map((ref) => [ref.name, ref.id]));
		/** @type {Record<string, ReturnType<typeof containerUsage>>} */
		const usage = {};
		for (const [name, answer] of Object.entries(stats)) {
			const id = String(ids.get(name));
			const result = containerUsage(answer, previous.get(id));
			if (result.sample) previous.set(id, result.sample);
			usage[name] = result;
		}
		// Un conteneur disparu ne garde pas ses compteurs.
		const alive = new Set(ids.values());
		for (const id of previous.keys()) if (!alive.has(id)) previous.delete(id);
		return usage;
	};
}

/**
 * Le CPU et la RAM des conteneurs, par Portainer.
 * @param {{ url: string, key: string, insecure?: boolean }} options
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createContainerUsage({ url, key, insecure = false }, json) {
	return usageReader(
		(id, environment) => `${url}/api/endpoints/${environment}/docker/containers/${id}/stats`,
		{ headers: { 'X-API-Key': key }, insecure, label: 'Portainer' },
		json
	);
}

/**
 * Le CPU et la RAM des conteneurs, par Docker.
 * @param {{ url?: string }} options
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createDockerUsage({ url = DOCKER_SOCKET }, json) {
	const { base, settings } = dockerEndpoint(url);
	return usageReader((id) => `${base}/containers/${id}/stats`, settings, json);
}

/**
 * @param {{ url: string, key: string, insecure?: boolean }} options
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createContainerTraffic({ url, key, insecure = false }, json) {
	return trafficReader(
		(id, environment) => `${url}/api/endpoints/${environment}/docker/containers/${id}/stats`,
		{ headers: { 'X-API-Key': key }, insecure, label: 'Portainer' },
		json
	);
}

/** Le socket monté dans le conteneur, quand la config ne dit rien. */
export const DOCKER_SOCKET = 'unix:///var/run/docker.sock';

/**
 * `unix:///var/run/docker.sock` ou `http://socket-proxy:2375` : la base des requêtes, et le socket.
 * @param {string} url
 */
export function dockerEndpoint(url) {
	const socket = /^unix:\/\/(\/.+)$/.exec(url)?.[1];
	return socket
		? { base: 'http://docker', settings: { label: 'Docker', socketPath: socket } }
		: { base: url.replace(/\/+$/, ''), settings: { label: 'Docker' } };
}

/**
 * @param {{ url?: string }} options
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createDockerTraffic({ url = DOCKER_SOCKET }, json) {
	const { base, settings } = dockerEndpoint(url);
	return trafficReader((id) => `${base}/containers/${id}/stats`, settings, json);
}

/**
 * Docker sans Portainer, par son socket ou un proxy de socket en lecture seule : les mêmes réponses que
 * Portainer relaie, sans environnements. Uniquement des GET.
 * @param {{ url?: string, ignore?: string[] }} options
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createDocker({ url = DOCKER_SOCKET, ignore }, json) {
	const { base, settings } = dockerEndpoint(url);
	/** Le nom de l'hôte : il ne change presque jamais. */
	let host = { at: 0, name: Promise.resolve('') };
	return async () => {
		const list = await json(`${base}/containers/json?all=1`, settings);
		if (Date.now() - host.at > HOST_NAME_TTL_MS) {
			host = {
				at: Date.now(),
				name: json(`${base}/info`, settings).then(
					(/** @type {any} */ info) => String(info?.Name ?? ''),
					() => ((host.at = 0), '')
				)
			};
		}
		const containers = list.map((/** @type {any} */ container) => ({
			...container,
			environment: 0
		}));
		return {
			...mapContainers(containers, ignore),
			hosts: [{ name: await host.name }],
			source: 'docker'
		};
	};
}

/**
 * Lecture seule : uniquement des GET, sur la liste des environnements et de leurs conteneurs.
 * @param {{ url: string, key: string, insecure?: boolean, ignore?: string[] }} options
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createPortainer({ url, key, insecure = false, ignore }, json) {
	const settings = { headers: { 'X-API-Key': key }, insecure, label: 'Portainer' };
	/** Le nom de chaque hôte Docker, par environnement : il ne change presque jamais. */
	/** @type {Map<unknown, { at: number, name: Promise<string> }>} */
	const hostNames = new Map();
	/** @param {any} environment */
	const hostName = (environment) => {
		// Un Portainer trop ancien pour `excludeSnapshots` les renvoie quand même : autant s'en servir.
		const known = environment.Snapshots?.[0]?.DockerSnapshotRaw?.Info?.Name;
		if (known) return known;
		const hit = hostNames.get(environment.Id);
		if (hit && Date.now() - hit.at < HOST_NAME_TTL_MS) return hit.name;
		const name = json(`${url}/api/endpoints/${environment.Id}/docker/info`, settings).then(
			(/** @type {any} */ info) => String(info?.Name ?? ''),
			() => (hostNames.delete(environment.Id), '')
		);
		hostNames.set(environment.Id, { at: Date.now(), name });
		return name;
	};
	return async () => {
		// Sans leurs snapshots : 1 Ko au lieu de 170, relus toutes les 15 s.
		const environments = await json(`${url}/api/endpoints?excludeSnapshots=true`, settings);
		const lists = await Promise.all(
			environments.map(async (/** @type {any} */ environment) => {
				const list = await json(
					`${url}/api/endpoints/${environment.Id}/docker/containers/json?all=1`,
					settings
				);
				return list.map((/** @type {any} */ container) => ({
					...container,
					environment: environment.Id
				}));
			})
		);
		// Le nom de chaque hôte Docker : de quoi le retrouver parmi les invités de Proxmox quand
		// Portainer est joint par son nom de conteneur (`places.js`). Reste côté serveur.
		const hosts = await Promise.all(
			environments.map(async (/** @type {any} */ environment) => ({
				name: String((await hostName(environment)) ?? '')
			}))
		);
		return { ...mapContainers(lists.flat(), ignore), hosts, source: 'portainer' };
	};
}
