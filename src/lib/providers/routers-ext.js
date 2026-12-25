import { arpDevices, devicesOf, leaseDevices } from './devices.js';

/**
 * Routeurs additionnels pour la carte BOX (`pfSense REST API v2` et `MikroTik RouterOS v7 REST`).
 */

/** @param {unknown} v */
const num = (v) => {
	const n = typeof v === 'string' && v.trim() ? Number(v) : v;
	return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/**
 * pfSense REST API v2 (`/api/v2/status/interfaces`, `/api/v2/status/gateways`, `/api/v2/status/system`,
 * `/api/v2/diagnostics/arp_table`).
 * @param {{ system?: any, interfaces?: any, gateways?: any, arp?: any, rate: { down: number | null, up: number | null } }} replies
 */
export function mapPfsense({ system, interfaces, gateways, arp, rate }) {
	const gwList = Array.isArray(gateways?.data)
		? gateways.data
		: Array.isArray(gateways)
			? gateways
			: [];
	const ifaceList = Array.isArray(interfaces?.data)
		? interfaces.data
		: Array.isArray(interfaces)
			? interfaces
			: [];
	const wanIface =
		ifaceList.find(
			(/** @type {any} */ i) => String(i?.name ?? i?.descr ?? '').toLowerCase() === 'wan'
		) ?? ifaceList[0];
	const gwUp = gwList.some((/** @type {any} */ g) =>
		/online|none/i.test(String(g?.status_translated ?? g?.status ?? ''))
	);
	const up = gwList.length ? gwUp : String(wanIface?.status ?? '').toLowerCase() === 'up';
	const arpList = Array.isArray(arp?.data) ? arp.data : Array.isArray(arp) ? arp : null;
	const sys = system?.data ?? system ?? {};
	const temp = num(sys.temp_c);

	return {
		state: up ? 'up' : 'down',
		media: null,
		maxDown: null,
		maxUp: null,
		...rate,
		wanIp: wanIface?.ipaddr ? String(wanIface.ipaddr) : null,
		devices: devicesOf(arpList && arpDevices(arpList)),
		wifi: null,
		box: {
			model: String(sys.platform || sys.hostname || 'pfSense'),
			uptime: num(sys.uptime),
			temp: temp !== null ? Math.round(temp) : null,
			fan: null
		}
	};
}

/** @param {any} interfaces */
export function pfsenseCounters(interfaces) {
	const list = Array.isArray(interfaces?.data)
		? interfaces.data
		: Array.isArray(interfaces)
			? interfaces
			: [];
	const wan =
		list.find(
			(/** @type {any} */ i) => String(i?.name ?? i?.descr ?? '').toLowerCase() === 'wan'
		) ?? list[0];
	return { rx: num(wan?.inbytes), tx: num(wan?.outbytes) };
}

/**
 * Convertit une durée RouterOS (`1w2d03:04:05` ou `3d12:00:01`) en secondes.
 * @param {unknown} raw
 */
function parseRosUptime(raw) {
	if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
	const s = String(raw ?? '').trim();
	if (!s) return null;
	let sec = 0;
	const w = /(\d+)w/.exec(s);
	const d = /(\d+)d/.exec(s);
	const hms = /(\d+):(\d+):(\d+)/.exec(s);
	if (w) sec += Number(w[1]) * 7 * 86400;
	if (d) sec += Number(d[1]) * 86400;
	if (hms) sec += Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
	return sec > 0 ? sec : null;
}

/**
 * MikroTik RouterOS 7+ REST API (`/rest/system/resource`, `/rest/interface`, `/rest/ip/dhcp-server/lease`,
 * `/rest/ip/address`).
 * @param {{ resource?: any, interfaces?: any, leases?: any, addresses?: any, wireguard?: any, rate: { down: number | null, up: number | null } }} replies
 */
export function mapMikrotik({ resource, interfaces, leases, addresses, wireguard, rate }) {
	const ifList = Array.isArray(interfaces) ? interfaces : [];
	const wan =
		ifList.find((i) => /wan|ether1|pppoe/i.test(String(i?.name ?? ''))) ??
		ifList.find((i) => i?.running === 'true' || i?.running === true) ??
		ifList[0];
	const up = Boolean(wan && (wan.running === 'true' || wan.running === true));

	const leaseList = Array.isArray(leases)
		? leases
				.filter((l) => l && (l.status === 'bound' || l.active === 'true'))
				.map((l) => ({
					name: String(l['host-name'] || l.comment || l.address || '?'),
					mac: String(l['mac-address'] ?? ''),
					ip: String(l['active-address'] ?? l.address ?? ''),
					active: true
				}))
		: null;

	const addrList = Array.isArray(addresses) ? addresses : [];
	const wanAddr = wan
		? addrList.find((a) => a?.interface === wan.name)?.address
		: addrList[0]?.address;
	const wanIp = wanAddr ? String(wanAddr).split('/')[0] : null;

	const wgPeers = Array.isArray(wireguard)
		? wireguard.map((p, i) => ({
				name: String(p.name || p.comment || `wg-${i + 1}`),
				kind: /** @type {'wireguard'} */ ('wireguard'),
				up: Boolean(p['last-handshake'] && p['last-handshake'] !== 'never'),
				detail: String(p.interface ?? '')
			}))
		: [];

	const res = resource ?? {};
	return {
		state: up ? 'up' : 'down',
		media: null,
		maxDown: null,
		maxUp: null,
		...rate,
		wanIp,
		devices: devicesOf(leaseList && leaseDevices(leaseList)),
		wifi: null,
		vpn: wgPeers.length
			? { up: wgPeers.filter((t) => t.up).length, total: wgPeers.length, tunnels: wgPeers }
			: null,
		box: {
			model: String(res['board-name'] || res.platform || 'MikroTik'),
			uptime: parseRosUptime(res.uptime),
			temp: null,
			fan: null
		}
	};
}

/** @param {any} interfaces */
export function mikrotikCounters(interfaces) {
	const list = Array.isArray(interfaces) ? interfaces : [];
	const wan =
		list.find((i) => /wan|ether1|pppoe/i.test(String(i?.name ?? ''))) ??
		list.find((i) => i?.running === 'true' || i?.running === true) ??
		list[0];
	return { rx: num(wan?.['rx-byte']), tx: num(wan?.['tx-byte']) };
}
