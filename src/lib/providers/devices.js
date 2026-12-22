/**
 * Les appareils du réseau local, dans une forme commune à toutes les sources (la box, un routeur, plus tard un
 * contrôleur Wi-Fi), pour la scène du réseau. Chaque relevé de routeur porte sa liste (`devicesOf`) ; la carte BOX
 * n'en garde que le compte et les noms (`routerCard`) : la liste, avec l'adresse MAC et l'IP de chaque appareil,
 * ne part ni au navigateur ni à l'assistant.
 */

/** Les classes d'appareils, celles des filtres de la scène. */
export const DEVICE_KINDS = /** @type {const} */ ([
	'phone',
	'computer',
	'server',
	'tv',
	'console',
	'home',
	'network',
	'other'
]);

/** @typedef {typeof DEVICE_KINDS[number]} DeviceKind */
/**
 * @typedef {{
 *   mac: string | null,
 *   name: string,
 *   ip: string | null,
 *   kind: DeviceKind,
 *   link: 'wifi' | 'wired' | null,
 *   ap: string | null,
 *   signal: number | null,
 *   online: boolean,
 *   down: number | null,
 *   up: number | null
 * }} Device
 * `down` et `up` : le débit de l'appareil, en octets/s, quand la source le donne pour lui seul.
 */

/** Le `host_type` de Freebox OS, ramené aux classes. @type {Record<string, DeviceKind>} */
const FREEBOX_KINDS = {
	smartphone: 'phone',
	tablet: 'phone',
	workstation: 'computer',
	laptop: 'computer',
	nas: 'server',
	television: 'tv',
	multimedia_device: 'tv',
	freebox_player: 'tv',
	vg_console: 'console',
	ip_camera: 'home',
	ip_phone: 'home',
	printer: 'home',
	freebox_hd: 'network',
	freebox_wifi: 'network',
	networking_device: 'network'
};

const MAC = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/;

/** Une adresse MAC écrite `aa:bb:cc:dd:ee:ff`, sinon null. @param {unknown} value */
export function macOf(value) {
	const mac = String(value ?? '')
		.trim()
		.toLowerCase()
		.replaceAll('-', ':');
	return MAC.test(mac) ? mac : null;
}

/** @param {unknown} value */
const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** @param {unknown} value */
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/**
 * Dédoublonne une liste d'appareils par adresse MAC (ARP multi-IP, VLAN, ponts) en gardant l'entrée la plus
 * complète (en ligne d'abord, puis un vrai nom plutôt qu'une IP ou une MAC).
 * @param {Device[]} list
 * @returns {Device[]}
 */
export function dedupeDevices(list) {
	/** @type {Map<string, Device>} */
	const byMac = new Map();
	/** @type {Device[]} */
	const out = [];
	/** @param {Device} d */
	const hasRealName = (d) => Boolean(d.name && d.name !== d.ip && d.name !== d.mac);
	for (const device of list) {
		if (!device.mac) {
			out.push(device);
			continue;
		}
		const prev = byMac.get(device.mac);
		if (!prev) {
			byMac.set(device.mac, device);
			out.push(device);
			continue;
		}
		const merged = {
			...prev,
			online: prev.online || device.online,
			name: hasRealName(prev)
				? prev.name
				: hasRealName(device)
					? device.name
					: prev.name || device.name,
			ip: prev.ip ?? device.ip,
			kind: prev.kind !== 'other' ? prev.kind : device.kind,
			link: prev.link ?? device.link,
			ap: prev.ap ?? device.ap,
			signal: prev.signal ?? device.signal,
			down: prev.down ?? device.down,
			up: prev.up ?? device.up
		};
		byMac.set(device.mac, merged);
		out[out.indexOf(prev)] = merged;
	}
	return out;
}

/**
 * Freebox OS, `/lan/browser/pub/`. `access_point` manque à la documentation publique (restée à l'API 4), mais une
 * Delta le donne pour chaque appareil en ligne : le lien (`connectivity_type`), la borne (`type` : gateway ou
 * repeater, et son `uid`, le même pour tous ses appareils) et, en Wi-Fi, le signal en dBm et le débit, vu de la
 * borne (`tx_rate` : ce qu'elle envoie, le débit reçu par l'appareil). Un appareil câblé n'a que les compteurs de son
 * port, partagés par tout ce qui y est branché : son débit se lit sur le port (`freeboxPorts`).
 * @param {any[]} hosts
 * @returns {Device[]}
 */
export function freeboxDevices(hosts) {
	return dedupeDevices(
		hosts.filter(Boolean).map((host) => {
			const ap = host.access_point;
			const l2 = Array.isArray(host.l2ident) ? host.l2ident[0] : host.l2ident;
			/** @type {any[]} */
			const ipv4 = (Array.isArray(host.l3connectivities) ? host.l3connectivities : []).filter(
				(/** @type {any} */ c) => c?.af === 'ipv4'
			);
			const mac = macOf(l2?.id);
			return {
				mac,
				name: text(host.primary_name) ?? text(host.vendor_name) ?? mac ?? String(host.id ?? ''),
				ip: text((ipv4.find((c) => c.active || c.reachable) ?? ipv4[0])?.addr),
				kind: FREEBOX_KINDS[host.host_type] ?? 'other',
				link:
					ap?.connectivity_type === 'wifi'
						? 'wifi'
						: ap?.connectivity_type === 'ethernet'
							? 'wired'
							: null,
				ap:
					ap?.type === 'repeater' ? `repeater:${ap.uid ?? ap.mac ?? ''}` : ap?.type ? 'box' : null,
				signal: num(ap?.wifi_information?.signal),
				online: Boolean(host.active || host.reachable),
				down: ap?.connectivity_type === 'wifi' ? num(ap.tx_rate) : null,
				up: ap?.connectivity_type === 'wifi' ? num(ap.rx_rate) : null
			};
		})
	);
}

/**
 * Un appareil dont on ne sait que l'adresse et le nom : bail DHCP ou table ARP, présent par définition.
 * @param {unknown} mac @param {unknown} name @param {unknown} ip
 * @returns {Device}
 */
function seen(mac, name, ip) {
	return {
		mac: macOf(mac),
		name: text(name) ?? text(ip) ?? text(mac) ?? '',
		ip: text(ip),
		kind: 'other',
		link: null,
		ap: null,
		signal: null,
		online: true,
		down: null,
		up: null
	};
}

/** OpenWrt, baux DHCP (`luci-rpc getDHCPLeases`). @param {any[]} leases */
export const leaseDevices = (leases) =>
	dedupeDevices(leases.filter(Boolean).map((l) => seen(l.macaddr, l.hostname, l.ipaddr)));

/** OPNsense, table ARP. @param {any[]} rows */
export const arpDevices = (rows) =>
	dedupeDevices(rows.filter(Boolean).map((row) => seen(row.mac, row.hostname, row.ip)));

/**
 * Les noms et classes donnés dans le YAML (`devices:`), par adresse MAC, passent avant ceux de la source.
 * @param {Device[]} list
 * @param {Record<string, string | { name?: string, kind?: DeviceKind }> | undefined} named
 * @returns {Device[]}
 */
export function nameDevices(list, named) {
	if (!named) return list;
	const byMac = new Map(
		Object.entries(named).map(([mac, given]) => [
			macOf(mac),
			typeof given === 'string' ? { name: given } : given
		])
	);
	return list.map((device) => {
		const given = device.mac ? byMac.get(device.mac) : undefined;
		return given
			? { ...device, name: given.name ?? device.name, kind: given.kind ?? device.kind }
			: device;
	});
}

/**
 * Ce que la carte BOX montre des appareils : combien sont en ligne, sur combien connus, combien en Wi-Fi (null si
 * la source ne dit pas le lien), et les noms de ceux en ligne.
 * @param {Device[]} list
 */
export function deviceSummary(list) {
	const online = list.filter((device) => device.online);
	return {
		online: online.length,
		known: list.length,
		wifi: online.some((device) => device.link)
			? online.filter((device) => device.link === 'wifi').length
			: null,
		// Les noms, pour la liste au clic : ceux du réseau local, jamais envoyés hors de lui (zones).
		names: online
			.map((device) => device.name)
			.filter(Boolean)
			.sort((a, b) => a.localeCompare(b))
			.slice(0, 100)
	};
}

/** Les appareils d'un relevé de routeur : le résumé de la carte et la liste entière. @param {Device[] | null} list */
export const devicesOf = (list) => (list ? { ...deviceSummary(list), list } : null);

/**
 * Le relevé d'un routeur tel que la carte BOX le reçoit : les noms du YAML appliqués, la liste retirée.
 * @template {{ devices?: any }} T
 * @param {T} data
 * @param {Parameters<typeof nameDevices>[1]} named
 */
export function routerCard(data, named) {
	const list = data?.devices?.list;
	return list ? { ...data, devices: deviceSummary(nameDevices(list, named)) } : data;
}
