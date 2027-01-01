/**
 * Un homelab factice pour le Plan 2D et ses exports. Chaque champ libre (nom, adresse, texte écrit à la main) porte
 * un repère unique, `zq` et trois chiffres ; les adresses ont leur propre liste.
 */
import { fetchMockWidgets } from '#lib/providers/mock.js';

/** Un repère entier : `zq012`. */
export const MARK = /zq\d{3}/gi;

/**
 * @param {{ hosts?: number, guests?: number, lan?: number }} [size]
 * @returns {{ data: any, ips: string[] }}
 */
export function markedHomelab({ hosts = 3, guests = 4, lan = 6 } = {}) {
	let n = 0;
	const free = () => `zq${String(++n).padStart(3, '0')}`;
	/** @type {string[]} */
	const ips = [];
	const ip = (v6 = false) => {
		ips.push(v6 ? `fd12:3456::${ips.length + 1}` : `172.23.45.${ips.length + 1}`);
		return /** @type {string} */ (ips.at(-1));
	};
	/** @param {string} id @param {string} kind @param {Record<string, any>} [more] */
	const node = (id, kind, more = {}) => ({
		id: `${id}-${free()}`,
		kind,
		name: free(),
		role: free(),
		sub: free(),
		type: '',
		label: free(),
		measure: null,
		stored: null,
		ip: ip(),
		state: 'up',
		unwatched: false,
		switchedOff: false,
		guest: null,
		cpu: null,
		ram: null,
		full: null,
		total: free(),
		impact: null,
		...more
	});
	const edge = [
		'internet',
		'router',
		'clients',
		'tunnel',
		'proxy',
		'dns',
		'broker',
		'vpn',
		'nas'
	].map((kind) => node(kind, kind, kind === 'dns' ? { ip: ip(true) } : {}));
	const plates = Array.from({ length: hosts }, (_, h) => {
		const source = free();
		return [
			{ ...node('host', 'host', { cpu: 12, ram: 40 }), id: `${source}/host` },
			...Array.from({ length: guests }, (_, g) => {
				const id = `${source}/${7310 + h * 100 + g}`;
				const type = `${g % 2 ? 'LXC' : 'VM'} ${7310 + h * 100 + g}`;
				return { ...node('guest', 'guest', { type, cpu: 3, ram: 50 }), id, guest: id };
			})
		];
	}).flat();
	const nodes = [...edge, ...plates];
	const id = (/** @type {string} */ kind) => nodes.find((other) => other.kind === kind)?.id;
	const link = (/** @type {any} */ from, /** @type {any} */ to, /** @type {string} */ kind) => ({
		from,
		to,
		kind,
		text: free(),
		views: [free()],
		rate: 1000,
		down: false
	});
	return {
		ips,
		data: {
			nodes,
			links: [
				link(id('clients'), id('router'), 'lan'),
				link(id('router'), id('internet'), 'wan'),
				link(id('internet'), id('tunnel'), 'tunnel'),
				...nodes
					.filter((other) => other.kind === 'guest')
					.map((guest) => link(id('proxy'), guest.id, 'https')),
				...nodes
					.filter((other) => other.kind === 'host')
					.map((host) => link(host.id, id('nas'), 'storage'))
			],
			services: nodes
				.filter((other) => other.kind === 'guest')
				.slice(0, 3)
				.map((guest) => ({
					name: free(),
					state: 'up',
					meta: free(),
					ip: guest.ip,
					icon: 'jellyfin'
				})),
			volumes: [1, 2].map(() => ({
				id: free(),
				name: free(),
				source: nodes.find((other) => other.kind === 'nas')?.name,
				value: '3 To / 4 To',
				pct: 75
			})),
			lanDevices: {
				list: Array.from({ length: lan }, () => ({
					id: free(),
					name: free(),
					kind: 'phone',
					online: true,
					ip: ip()
				}))
			},
			// Chez le premier invité ; un nom de service connu amène son logo, que l'export anonyme doit perdre aussi.
			containers: ['sonarr', 'radarr', 'grafana', 'nextcloud', 'immich']
				.slice(0, hosts * guests ? undefined : 0)
				.map((name, i) => ({
					name: `${name}-${free()}`,
					state: i === 1 ? 'down' : i === 2 ? 'off' : 'up',
					ip: nodes.find((other) => other.kind === 'guest')?.ip
				})),
			lineMbps: 2000,
			note: free(),
			detected: false,
			lenses: []
		}
	};
}

/**
 * Un homelab chargé de liens : quatre hôtes à 5, 0, 3 et 4 invités, dont un invité en a six (tunnel, proxy, deux VPN,
 * broker, réseau local). @returns {any}
 */
export function wiredHomelab() {
	/** @param {string} id @param {string} kind @param {string} name @param {Record<string, any>} [more] */
	const node = (id, kind, name, more = {}) => ({
		...{ id, kind, name, role: kind, type: '', label: '', measure: null, stored: null, ip: '' },
		...{ state: 'up', guest: null, cpu: 12, ram: 40, full: null },
		...more
	});
	const hosts = [
		['host', ['domotique', 'cinema', 'conteneurs', 'photos-famille', 'labo']],
		['b/host', []],
		['c/host', ['archives', 'bibliotheque', 'meteo']],
		['d/host', ['atelier', 'veille', 'recettes', 'sauvegarde-nas']]
	];
	let n = 0;
	const plates = hosts.flatMap(([id, names], h) => [
		node(String(id), 'host', `pve-${h + 1}`, { ip: `192.0.2.${10 + h}` }),
		.../** @type {string[]} */ (names).map((name) => {
			const own = `${String(id).replace('host', '')}${100 + n}`;
			const type = `LXC ${100 + n}`;
			n += 1;
			return node(own, 'guest', name, { guest: own, type, ip: `198.51.100.${n}` });
		})
	]);
	/** @param {string} from @param {string} to @param {string} kind @param {string} text */
	const link = (from, to, kind, text) => ({
		from,
		to,
		kind,
		text,
		views: [],
		rate: 1,
		down: false
	});
	return {
		nodes: [
			node('internet', 'internet', 'INTERNET'),
			node('router', 'router', 'BOX', { ip: '192.0.2.1' }),
			node('home', 'clients', 'MAISON', { label: '12 appareils' }),
			node('tunnel', 'tunnel', 'PASSERELLE', { label: '8 routes' }),
			node('proxy', 'proxy', 'PORTIER', { ip: '192.0.2.26' }),
			node('dns', 'dns', 'FILTRE-DNS', { ip: '192.0.2.25' }),
			node('mqtt', 'broker', 'COURRIER', { ip: '192.0.2.24' }),
			node('vpn-a', 'vpn', 'VPN-NORD', { measure: 'telechargeur, indexeur, films, sous-titres' }),
			node('vpn-b', 'vpn', 'VPN-SUD', { measure: 'musique' }),
			node('nas', 'nas', 'COFFRE', { ip: '192.0.2.40', full: 66 }),
			node('cams', 'device', 'CAMÉRAS'),
			...plates
		],
		links: [
			link('internet', 'router', 'wan', '1 Gb/s'),
			link('internet', 'tunnel', 'tunnel', ''),
			link('home', 'router', 'lan', ''),
			link('home', 'dns', 'dns', 'résolution'),
			link('home', 'proxy', 'https', '410 Ko/s'),
			link('tunnel', '102', 'tunnel', '8 routes'),
			link('proxy', '102', 'https', '290 Ko/s'),
			link('102', 'vpn-a', 'vpn', '410 Ko/s'),
			link('102', 'vpn-b', 'vpn', '51 Ko/s'),
			link('102', 'mqtt', 'mqtt', '3 Ko/s'),
			link('cams', '102', 'rtsp', 'vidéo'),
			link('vpn-a', 'internet', 'vpn', '410 Ko/s'),
			link('vpn-b', 'internet', 'vpn', '51 Ko/s'),
			link('proxy', '100', 'https', '84 Ko/s'),
			link('proxy', '101', 'https', '12 Ko/s'),
			link('proxy', 'c/106', 'https', '9 Ko/s'),
			link('100', 'mqtt', 'mqtt', ''),
			link('host', 'nas', 'storage', 'NFS'),
			link('d/host', 'nas', 'storage', 'NFS')
		],
		services: [],
		volumes: ['tank', 'sauvegardes-quotidiennes', 'projets'].map((name) => ({
			...{ id: name, name, source: 'COFFRE', value: '3 To / 4 To', pct: 75 }
		})),
		lanDevices: {
			list: Array.from({ length: 12 }, (_, i) => ({
				name: `appareil-${i}-du-salon`,
				online: i % 4 > 0,
				kind: ['phone', 'tv', 'computer', 'home', 'console', 'network', 'server', 'other'][i % 8]
			}))
		}
	};
}

/** La carte Réseau local de la démo, dont chaque nom, modèle et port baptisé devient un repère. @returns {any} */
export function markedLan() {
	const data = structuredClone(fetchMockWidgets(['lan']).lan.data);
	let n = 500;
	const free = () => `zq${++n}`;
	data.source = free();
	for (const device of data.devices) {
		device.name = free();
		device.ip = `172.23.46.${n - 500}`;
		device.vendor = free();
	}
	for (const sw of data.switches) {
		sw.name = free();
		sw.model = free();
		// Un port peut avoir été baptisé à la main ; ce qui s'y branche le cite.
		const [first] = sw.ports;
		const name = free();
		for (const device of data.devices)
			if (device.place?.switch === sw.id && device.place.port === first.name)
				device.place.port = name;
		first.name = name;
	}
	return data;
}
