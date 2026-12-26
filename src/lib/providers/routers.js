/**
 * Les routeurs autres que la Freebox, dans la forme de la carte BOX (`mapRouter`, `freebox.js`) :
 * `{ state, media, down, up, maxDown, maxUp, devices, wifi, box, history }`, débits en octets par seconde.
 *
 * - OPNsense : son API (clé et secret, en authentification basique) : passerelles, compteurs de l'interface WAN,
 *   table ARP, températures.
 * - UniFi : une console UniFi OS (UDM, UCG, Cloud Key), clé d'API locale (`X-API-KEY`) : `stat/health` dit tout.
 * - OpenWrt : ubus par HTTP (`/ubus`, paquet `uhttpd-mod-ubus`), un compte rpcd : interface WAN, ses compteurs,
 *   baux DHCP, Wi-Fi, la carte elle-même.
 *
 * Seule UniFi donne un débit : pour les autres, il se calcule entre deux relevés de compteurs (`rateFrom`).
 */
import { t } from '#lib/i18n/t.js';
import { arpDevices, devicesOf, leaseDevices } from './devices.js';
import { pushRates } from './freebox.js';
import { splitLogin } from './json.js';
import { basicAuth, basicAuthFrom } from '#lib/sources/common.js';
import { mapMikrotik, mapPfsense, mikrotikCounters, pfsenseCounters } from './routers-ext.js';

/** @param {unknown} value */
const num = (value) => {
	const n = typeof value === 'string' && value.trim() ? Number(value) : value;
	return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/**
 * Le débit entre deux relevés de compteurs d'octets. Un compteur revenu en arrière (redémarrage) ne donne rien.
 * @param {{ at: number, rx: number, tx: number } | null} before
 * @param {{ at: number, rx: number | null, tx: number | null }} now
 */
export function rateFrom(before, now) {
	if (!before || now.rx === null || now.tx === null) return { down: null, up: null };
	const seconds = (now.at - before.at) / 1000;
	if (seconds <= 0) return { down: null, up: null };
	const per = (/** @type {number} */ a, /** @type {number} */ b) =>
		a >= b ? (a - b) / seconds : null;
	return { down: per(now.rx, before.rx), up: per(now.tx, before.tx) };
}

/** Ce qu'aucun de ces routeurs ne dit : la capacité de la ligne. */
const LINE = { media: null, maxDown: null, maxUp: null };

/**
 * OPNsense : services système (`/api/core/service/search`), VPN (WireGuard, OpenVPN, IPsec).
 */

/** @param {any} raw */
function mapOpnsenseServices(raw) {
	const rows = Array.isArray(raw?.rows) ? raw.rows : Array.isArray(raw) ? raw : null;
	if (!rows) return null;
	/** @type {{ id: string, name: string, running: boolean }[]} */
	const items = rows
		.filter((/** @type {any} */ row) => row && (row.name || row.description || row.id))
		.map((/** @type {any} */ row) => {
			const running = row.running === 1 || row.running === '1' || row.running === true;
			const id = String(row.id || row.name || '');
			const name = String(row.description || row.name || row.id || '').trim();
			return { id, name, running };
		});
	items.sort((a, b) => Number(a.running) - Number(b.running) || a.name.localeCompare(b.name));
	if (!items.length) return null;
	const running = items.filter((item) => item.running).length;
	const stopped = items.filter((item) => !item.running).map((item) => item.name);
	return { running, total: items.length, stopped, items };
}

/**
 * Tunnels VPN d'OPNsense : WireGuard (`/api/wireguard/service/show`), OpenVPN
 * (`/api/openvpn/service/searchSessions`) et IPsec (`/api/ipsec/sessions/search_phase1`).
 * @param {{ wireguard?: any, openvpn?: any, ipsec?: any }} sources
 * @param {number} [nowMs]
 */
function mapOpnsenseVpn({ wireguard, openvpn, ipsec }, nowMs = Date.now()) {
	/** @type {{ name: string, kind: 'wireguard' | 'openvpn' | 'ipsec', up: boolean, detail?: string }[]} */
	const tunnels = [];

	// WireGuard : peers actifs (status up/online ou handshake < 3 min), sinon interfaces déclarées.
	const wgRows = Array.isArray(wireguard?.rows)
		? wireguard.rows
		: Array.isArray(wireguard)
			? wireguard
			: [];
	if (wgRows.length) {
		const peers = wgRows.filter((/** @type {any} */ row) => row?.type === 'peer');
		const ifaces = wgRows.filter((/** @type {any} */ row) => row?.type === 'interface');
		const byIf = new Map(ifaces.map((/** @type {any} */ row) => [String(row.if ?? ''), row]));
		const seenIf = new Set();
		for (const peer of peers) {
			const iface = String(peer.if ?? '');
			if (iface) seenIf.add(iface);
			const hs = num(peer['latest-handshake']);
			const recentHs = hs !== null && hs > 0 && nowMs / 1000 - hs < 180;
			const st = String(peer.status ?? '').toLowerCase();
			const up = st === 'online' || st === 'up' || (st !== 'offline' && st !== 'stale' && recentHs);
			const name = String(peer.name || peer.endpoint || iface || 'WireGuard').trim();
			tunnels.push({
				name,
				kind: 'wireguard',
				up,
				...(iface ? { detail: iface } : {})
			});
		}
		for (const [iface, row] of byIf.entries()) {
			if (iface && seenIf.has(iface)) continue;
			const st = String(row.status ?? '').toLowerCase();
			tunnels.push({
				name: String(row.name || iface || 'WireGuard').trim(),
				kind: 'wireguard',
				up: st === 'up' || st === 'online' || st === 'running'
			});
		}
	}

	// OpenVPN : sessions actives ou configurées.
	const ovpnRows = Array.isArray(openvpn?.rows)
		? openvpn.rows
		: Array.isArray(openvpn)
			? openvpn
			: [];
	for (const row of ovpnRows) {
		if (!row) continue;
		const st = String(row.status ?? '').toLowerCase();
		const up =
			row.connected === true ||
			/^(up|ok|connected|running|established)$/.test(st) ||
			st.includes('connected');
		const name = String(
			row.description || row.common_name || row.name || row.id || 'OpenVPN'
		).trim();
		const detail = row.virtual_address ? String(row.virtual_address) : undefined;
		tunnels.push({ name, kind: 'openvpn', up, ...(detail ? { detail } : {}) });
	}

	// IPsec (Swanctl phase 1).
	const ipsecRows = Array.isArray(ipsec?.rows) ? ipsec.rows : Array.isArray(ipsec) ? ipsec : [];
	for (const row of ipsecRows) {
		if (!row) continue;
		const st = String(row.status ?? row.state ?? '').toLowerCase();
		const up =
			row.connected === true ||
			row.connected === 1 ||
			row.connected === '1' ||
			/established|installed|up|connected/.test(st);
		const name = String(
			row.phase1desc || row.description || row.name || row.ikeid || 'IPsec'
		).trim();
		tunnels.push({ name, kind: 'ipsec', up });
	}

	if (!tunnels.length) return null;
	tunnels.sort((a, b) => Number(a.up) - Number(b.up) || a.name.localeCompare(b.name));
	const up = tunnels.filter((tunnel) => tunnel.up).length;
	return { up, total: tunnels.length, tunnels };
}

/**
 * OPNsense.
 * @param {{
 *   gateways: any,
 *   traffic: any,
 *   arp: any,
 *   temps: any,
 *   services?: any,
 *   wireguard?: any,
 *   openvpn?: any,
 *   ipsec?: any,
 *   watch?: string[],
 *   nowMs?: number,
 *   rate: { down: number | null, up: number | null }
 * }} replies
 */
export function mapOpnsense({
	gateways,
	traffic,
	arp,
	temps,
	services,
	wireguard,
	openvpn,
	ipsec,
	watch,
	nowMs,
	rate
}) {
	/** @type {any[]} */
	const items = Array.isArray(gateways?.items) ? gateways.items : [];
	// Une passerelle en ligne suffit : une ligne de secours prend le relais.
	const up = items.some(
		(gw) => /online/i.test(String(gw?.status_translated ?? '')) || gw?.status === 'none'
	);
	/** @type {any[] | null} */
	const hosts = Array.isArray(arp) ? arp : Array.isArray(arp?.rows) ? arp.rows : null;
	const hottest = (Array.isArray(temps) ? temps : [])
		.map((/** @type {any} */ t) => num(t?.temperature))
		.filter((t) => t !== null);
	const mappedServices = mapOpnsenseServices(services);
	const mappedVpn = mapOpnsenseVpn({ wireguard, openvpn, ipsec }, nowMs);
	const watched = Array.isArray(watch)
		? watch.map((item) => String(item).trim()).filter(Boolean)
		: [];
	return {
		state: items.length ? (up ? 'up' : 'down') : traffic ? 'up' : 'down',
		...LINE,
		...rate,
		devices: devicesOf(hosts && arpDevices(hosts)),
		wifi: null,
		services: mappedServices,
		vpn: mappedVpn,
		...(watched.length ? { watch: watched } : {}),
		box: {
			model: 'OPNsense',
			uptime: null,
			temp: hottest.length ? Math.round(Math.max(.../** @type {number[]} */ (hottest))) : null,
			fan: null
		}
	};
}

/**
 * Les compteurs de l'interface WAN d'OPNsense (`/api/diagnostics/traffic/interface`).
 * @param {any} traffic
 */
export function opnsenseCounters(traffic) {
	const wan = traffic?.interfaces?.wan;
	return { rx: num(wan?.['bytes received']), tx: num(wan?.['bytes transmitted']) };
}

/**
 * UniFi : `stat/health`, un sous-système par entrée (`wan`, `lan`, `wlan`…).
 * @param {any} health
 */
export function mapUnifi(health) {
	/** @type {any[]} */
	const list = Array.isArray(health?.data) ? health.data : [];
	const part = (/** @type {string} */ name) => list.find((item) => item?.subsystem === name);
	const wan = part('wan');
	const lan = num(part('lan')?.num_user);
	const wlan = num(part('wlan')?.num_user);
	const users = lan === null && wlan === null ? null : (lan ?? 0) + (wlan ?? 0);
	return {
		state: wan?.status === 'ok' ? 'up' : 'down',
		...LINE,
		down: num(wan?.['rx_bytes-r']),
		up: num(wan?.['tx_bytes-r']),
		devices: users === null ? null : { online: users, known: users, wifi: wlan, names: [] },
		wifi: part('wlan') ? { enabled: part('wlan').status !== 'disabled', bands: [] } : null,
		box: wan
			? {
					model: String(wan.gw_name ?? 'UniFi'),
					uptime: num(wan['gw_system-stats']?.uptime),
					temp: null,
					fan: null
				}
			: null
	};
}

/**
 * OpenWrt, d'après ses réponses ubus.
 * @param {{ wan: any, board: any, info: any, leases: any, wireless: any, rate: { down: number | null, up: number | null } }} replies
 */
export function mapOpenwrt({ wan, board, info, leases, wireless, rate }) {
	/** @type {any[] | null} */
	const list = Array.isArray(leases?.dhcp_leases) ? leases.dhcp_leases : null;
	const radios = wireless && typeof wireless === 'object' ? Object.entries(wireless) : [];
	return {
		state: wan?.up ? 'up' : wan?.pending ? 'going_up' : 'down',
		...LINE,
		...rate,
		devices: devicesOf(list && leaseDevices(list)),
		wifi: radios.length
			? {
					enabled: radios.some(([, radio]) => /** @type {any} */ (radio)?.up),
					bands: radios.map(([name, radio]) => ({
						name: String(/** @type {any} */ (radio)?.config?.band ?? name).replace(
							/^(\d)g$/i,
							'$1 GHz'
						),
						active: Boolean(/** @type {any} */ (radio)?.up)
					}))
				}
			: null,
		box: board
			? {
					model: String(board.model ?? board.release?.description ?? 'OpenWrt'),
					uptime: num(info?.uptime),
					temp: null,
					fan: null
				}
			: null
	};
}

/**
 * Le relevé d'un routeur pour la carte BOX, courbe du débit comprise.
 * @param {'opnsense' | 'unifi' | 'openwrt' | 'pfsense' | 'mikrotik'} kind
 * @param {{ url: string, key?: string, secret?: string, login?: string, site?: string, insecure?: boolean, watch?: string[] }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export function createRouter(kind, config, json) {
	const base = config.url.replace(/\/+$/, '');
	const insecure = config.insecure;
	let history = {
		down: /** @type {(number | null)[]} */ ([]),
		up: /** @type {(number | null)[]} */ ([])
	};
	/** @type {{ at: number, rx: number, tx: number } | null} */
	let last = null;
	/** @param {{ rx: number | null, tx: number | null }} counters */
	const measure = (counters) => {
		const now = { at: Date.now(), ...counters };
		const rate = rateFrom(last, now);
		last = now.rx === null || now.tx === null ? null : /** @type {any} */ (now);
		return rate;
	};
	/** @param {any} router */
	const withHistory = (router) => {
		history = pushRates(history, router.down, router.up);
		return { ...router, history };
	};

	if (kind === 'opnsense') {
		const options = {
			headers: { Authorization: basicAuth(String(config.key ?? ''), String(config.secret ?? '')) },
			insecure,
			label: 'OPNsense'
		};
		/** @param {string} path */
		const get = (path) => json(`${base}/api${path}`, options);
		return async () => {
			const traffic = await get('/diagnostics/traffic/interface');
			const [gateways, arp, temps, services, wireguard, openvpn, ipsec] = await Promise.all([
				get('/routes/gateway/status').catch(() => null),
				get('/diagnostics/interface/getArp').catch(() => null),
				get('/diagnostics/system/systemTemperature').catch(() => null),
				get('/core/service/search').catch(() => null),
				get('/wireguard/service/show').catch(() => null),
				get('/openvpn/service/searchSessions').catch(() => null),
				get('/ipsec/sessions/search_phase1').catch(() => null)
			]);
			const rate = measure(opnsenseCounters(traffic));
			return withHistory(
				mapOpnsense({
					gateways,
					traffic,
					arp,
					temps,
					services,
					wireguard,
					openvpn,
					ipsec,
					watch: config.watch,
					rate
				})
			);
		};
	}

	if (kind === 'unifi') {
		const site = encodeURIComponent(config.site || 'default');
		return async () =>
			withHistory(
				mapUnifi(
					await json(`${base}/proxy/network/api/s/${site}/stat/health`, {
						headers: { 'X-API-KEY': String(config.key ?? '') },
						insecure,
						label: 'UniFi'
					})
				)
			);
	}

	if (kind === 'pfsense') {
		const headers = { 'X-API-Key': String(config.key ?? '') };
		const get = (/** @type {string} */ path) =>
			json(`${base}${path}`, { headers, insecure, label: 'pfSense' });
		return async () => {
			const [system, interfaces, gateways, arp] = await Promise.all([
				get('/api/v2/status/system'),
				get('/api/v2/status/interfaces').catch(() => null),
				get('/api/v2/status/gateways').catch(() => null),
				get('/api/v2/diagnostics/arp_table').catch(() => null)
			]);
			const rate = measure(pfsenseCounters(interfaces));
			return withHistory(mapPfsense({ system, interfaces, gateways, arp, rate }));
		};
	}

	if (kind === 'mikrotik') {
		const auth = basicAuthFrom(String(config.login ?? ''));
		const headers = { Authorization: auth };
		const get = (/** @type {string} */ path) =>
			json(`${base}/rest${path}`, { headers, insecure, label: 'MikroTik' });
		return async () => {
			const [resource, interfaces, leases, addresses, wireguard] = await Promise.all([
				get('/system/resource'),
				get('/interface').catch(() => []),
				get('/ip/dhcp-server/lease').catch(() => null),
				get('/ip/address').catch(() => []),
				get('/interface/wireguard/peers').catch(() => [])
			]);
			const rate = measure(mikrotikCounters(interfaces));
			return withHistory(mapMikrotik({ resource, interfaces, leases, addresses, wireguard, rate }));
		};
	}

	// OpenWrt : une session ubus, rouverte quand elle expire.
	const { user, password } = splitLogin(String(config.login ?? ''));
	const NO_SESSION = '00000000000000000000000000000000';
	let session = '';
	let id = 0;
	/**
	 * @param {string} sid
	 * @param {string} object
	 * @param {string} method
	 * @param {Record<string, unknown>} [args]
	 */
	const call = async (sid, object, method, args = {}) => {
		const reply = await json(`${base}/ubus`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				jsonrpc: '2.0',
				id: ++id,
				method: 'call',
				params: [sid, object, method, args]
			}),
			insecure,
			label: 'OpenWrt'
		});
		const [code, data] = Array.isArray(reply?.result) ? reply.result : [reply?.error?.code ?? -1];
		if (code !== 0)
			throw Object.assign(
				new Error(t('OpenWrt : ubus {object}.{method} refusé ({code})', { object, method, code })),
				{
					ubus: code
				}
			);
		return data;
	};
	const login = async () => {
		const data = await call(NO_SESSION, 'session', 'login', { username: user, password });
		session = String(data?.ubus_rpc_session ?? '');
		if (!session) throw new Error(t('OpenWrt refuse ces identifiants'));
	};
	/** @param {string} object @param {string} method @param {Record<string, unknown>} [args] */
	const ask = async (object, method, args) => {
		if (!session) await login();
		try {
			return await call(session, object, method, args);
		} catch (error) {
			// 6 : session expirée ou droits manquants ; on se reconnecte une fois.
			if (/** @type {any} */ (error)?.ubus !== 6) throw error;
			await login();
			return call(session, object, method, args);
		}
	};
	/** @param {Promise<any>} promise */
	const maybe = (promise) => promise.catch(() => null);
	return async () => {
		const wan = await ask('network.interface.wan', 'status');
		const device = wan?.l3_device ?? wan?.device;
		const [stats, board, info, leases, wireless] = await Promise.all([
			device ? maybe(ask('network.device', 'status', { name: device })) : null,
			maybe(ask('system', 'board')),
			maybe(ask('system', 'info')),
			maybe(ask('luci-rpc', 'getDHCPLeases')),
			maybe(ask('network.wireless', 'status'))
		]);
		const rate = measure({
			rx: num(stats?.statistics?.rx_bytes),
			tx: num(stats?.statistics?.tx_bytes)
		});
		return withHistory(mapOpenwrt({ wan, board, info, leases, wireless, rate }));
	};
}
