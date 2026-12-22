/**
 * La scène du réseau local, en fonctions pures : les appareils de la box ou du routeur (`devices.js`), les ports de la
 * box (`freebox.js` `boxPorts`) et la table d'adresses de chaque switch SNMP (`snmp.js` `fdbPorts`), croisés par
 * adresse MAC. Chaque appareil y trouve sa place : une étoile Wi-Fi (sa borne), un port de la box ou d'un switch où il
 * est seul (le débit du port devient le sien), ou derrière un port qui voit plusieurs adresses (un switch non géré, une
 * borne). Ce qui part au navigateur n'a ni adresse MAC ni IP : chaque appareil y porte un identifiant opaque.
 */

import { dedupeDevices } from './devices.js';

/**
 * @typedef {import('./devices.js').Device} Device
 * @typedef {ReturnType<typeof import('./freebox.js').boxPorts>[number]} BoxPort
 * @typedef {{ id: string, name: string, model?: string, ip?: string | null, ports: any[], macs: Record<string, string[]> }} LanSwitch
 * @typedef {{ type: 'box', port: string } | { type: 'switch', switch: string, port: string }
 *   | { type: 'behind', holder: string } | { type: 'unknown' } | null} Place
 */

/**
 * @param {{
 *   devices: Device[],
 *   internet?: { state?: string, down?: number | null, up?: number | null } | null,
 *   boxPorts?: BoxPort[] | null,
 *   switches?: LanSwitch[],
 *   wifi?: boolean
 * }} input
 * @param {(mac: string) => string} idOf Un identifiant opaque et stable pour une adresse MAC.
 */
export function lanScene(
	{ devices, internet = null, boxPorts = null, switches = [], wifi = false },
	idOf
) {
	const list = dedupeDevices(devices.filter((device) => device.mac));
	const byMac = new Map(list.map((device) => [/** @type {string} */ (device.mac), device]));
	/** @type {Map<Device, Place>} */
	const places = new Map();
	/** @type {Map<Device, { down: number | null, up: number | null }>} */
	const rates = new Map();
	const isWifi = (/** @type {Device | undefined} */ device) => device?.link === 'wifi';
	// Un switch SNMP figure parmi les appareils de la box, à l'adresse de sa source : il est dessiné, pas placé.
	const switchDevices = new Set(
		switches
			.map((sw) => (sw.ip ? list.find((device) => device.ip === sw.ip) : undefined))
			.filter(Boolean)
	);

	// Les switchs SNMP d'abord : leur table est la plus fine. Un port uplink voit la MAC inconnue de la box (ou d'un
	// switch parent) et/ou un mélange de clients câblés et Wi-Fi — contrairement à un port vers un simple AP Wi-Fi.
	const uplinkScore = (/** @type {string[]} */ macs) => {
		let unknown = 0;
		let wifiCount = 0;
		let wiredCount = 0;
		for (const mac of macs) {
			const d = byMac.get(mac);
			if (!d) unknown += 1;
			else if (isWifi(d)) wifiCount += 1;
			else wiredCount += 1;
		}
		if (!unknown && !(wifiCount && wiredCount)) return 0;
		return unknown * 1000 + (wifiCount && wiredCount ? 500 : 0) + wiredCount * 10 + wifiCount;
	};
	// Passe 1 : uplink et appareils seuls sur un port (les plus précis, avant les ports partagés en cascade).
	const stagedSwitches = switches.map((sw) => {
		const fdb = sw.macs ?? {};
		const uplink = Object.entries(fdb)
			.map(([index, macs]) => ({ index, score: uplinkScore(macs) }))
			.filter((entry) => entry.score >= 500)
			.sort((a, b) => b.score - a.score)[0]?.index;
		const ports = sw.ports.map((port) => {
			const macs = fdb[String(port.index)] ?? [];
			const base = {
				name: String(port.short ?? port.name ?? port.index),
				sfp: Boolean(port.sfp),
				speed: port.state === 'up' ? Number(port.speed) || 0 : 0,
				poe: Boolean(port.poe),
				// Vu du switch : ce qu'il envoie (tx) est ce que l'appareil reçoit.
				down: port.state === 'up' ? (port.tx ?? null) : null,
				up: port.state === 'up' ? (port.rx ?? null) : null,
				uplink: String(port.index) === uplink,
				device: /** @type {string | null} */ (null),
				behind: /** @type {string[]} */ ([]),
				count: macs.length,
				_known: /** @type {Device[]} */ ([])
			};
			if (base.uplink || !macs.length) return base;
			const known = macs
				.map((mac) => byMac.get(mac))
				.filter(
					/** @returns {device is Device} */ (/** @type {Device | undefined} */ device) =>
						device !== undefined && !switchDevices.has(device) && !isWifi(device)
				);
			const alone =
				macs.length === 1 && known.length === 1 && !places.has(known[0]) ? known[0] : null;
			if (alone) {
				places.set(alone, { type: 'switch', switch: sw.id, port: base.name });
				rates.set(alone, { down: base.down, up: base.up });
				return { ...base, device: idOf(/** @type {string} */ (alone.mac)) };
			}
			return { ...base, _known: known };
		});
		// Ce que le switch voit derrière ses ports, pour retrouver le port de la box qui le porte.
		const seen = new Set(
			Object.entries(fdb)
				.filter(([index]) => index !== uplink)
				.flatMap(([, macs]) => macs)
		);
		const own = sw.ip ? list.find((device) => device.ip === sw.ip)?.mac : undefined;
		if (own) seen.add(own);
		return {
			id: sw.id,
			name: sw.name,
			model: sw.model ?? '',
			ports,
			seen,
			boxPort: /** @type {string | null} */ (null)
		};
	});
	// Passe 2 : ports partagés (uniquement les appareils non déjà placés sur un switch en aval).
	const sceneSwitches = stagedSwitches.map((sw) => ({
		...sw,
		ports: sw.ports.map(({ _known, ...base }) => {
			if (!_known.length) return base;
			const free = _known.filter((device) => !places.has(device));
			if (!free.length) return base;
			const holder = `switch:${sw.id}:${base.name}`;
			for (const device of free) places.set(device, { type: 'behind', holder });
			return {
				...base,
				behind: free.map((d) => idOf(/** @type {string} */ (d.mac)))
			};
		})
	}));

	// Les ports de la box : un switch SNMP, un appareil seul, ou plusieurs adresses (un switch non géré, une borne).
	const sceneBox = boxPorts
		? boxPorts.map((port) => {
				const base = {
					label: port.label,
					sfp: port.sfp,
					speed: port.speed,
					down: port.down,
					up: port.up,
					kind: /** @type {'switch' | 'device' | 'hub' | 'empty' | 'off'} */ (
						port.linked ? 'empty' : 'off'
					),
					switch: /** @type {string | null} */ (null),
					device: /** @type {string | null} */ (null),
					behind: /** @type {string[]} */ ([]),
					count: port.macs.length
				};
				if (!port.linked || !port.macs.length) return base;
				const sw = sceneSwitches
					.map((s) => ({
						s,
						hits: port.macs.filter((/** @type {string} */ mac) => s.seen.has(mac)).length
					}))
					.filter((entry) => entry.hits > 0 && !entry.s.boxPort)
					.sort((a, b) => b.hits - a.hits)[0]?.s;
				if (sw) {
					sw.boxPort = port.label;
					return { ...base, kind: /** @type {const} */ ('switch'), switch: sw.id };
				}
				const known = port.macs
					.map((/** @type {string} */ mac) => byMac.get(mac))
					.filter(
						/** @returns {device is Device} */ (/** @type {Device | undefined} */ device) =>
							device !== undefined &&
							!switchDevices.has(device) &&
							!places.has(device) &&
							!isWifi(device)
					);
				if (port.macs.length === 1 && known.length === 1) {
					const [device] = known;
					places.set(device, { type: 'box', port: port.label });
					rates.set(device, { down: port.down, up: port.up });
					return {
						...base,
						kind: /** @type {const} */ ('device'),
						device: idOf(/** @type {string} */ (device.mac))
					};
				}
				for (const device of known)
					places.set(device, { type: 'behind', holder: `box:${port.label}` });
				return {
					...base,
					kind: /** @type {const} */ ('hub'),
					behind: known.map((/** @type {Device} */ device) =>
						idOf(/** @type {string} */ (device.mac))
					)
				};
			})
		: null;

	// Une étoile par borne Wi-Fi : la box, puis chaque répéteur, sous un numéro (son uid reste au serveur).
	/** @type {Map<string, string>} */
	const starIds = new Map();
	if (wifi || list.some((device) => isWifi(device) && device.ap === 'box'))
		starIds.set('box', 'box');
	for (const device of list)
		if (isWifi(device) && device.ap && !starIds.has(device.ap))
			starIds.set(device.ap, `r${starIds.size + (starIds.has('box') ? 0 : 1)}`);
	const repeaters = [...starIds.entries()].filter(([ap]) => ap !== 'box');
	// Le répéteur est lui-même un appareil de la box, en Wi-Fi ou câblé (sans port vu, son câble passant ailleurs) :
	// seul de son genre, il devient la liaison entre les étoiles.
	const relays = list.filter(
		(device) =>
			device.kind === 'network' &&
			!switchDevices.has(device) &&
			(isWifi(device) ? device.ap === 'box' : device.online && !places.has(device))
	);
	const relay = repeaters.length === 1 && relays.length === 1 ? relays[0] : null;

	const sceneDevices = list
		.filter((device) => device !== relay && !switchDevices.has(device))
		.map((device) => {
			const place = isWifi(device)
				? null
				: (places.get(device) ??
					(device.online ? { type: /** @type {const} */ ('unknown') } : null));
			const rate = isWifi(device)
				? { down: device.down, up: device.up }
				: (rates.get(device) ?? { down: null, up: null });
			return {
				id: idOf(/** @type {string} */ (device.mac)),
				name: device.name,
				kind: device.kind,
				link: device.link,
				online: device.online,
				signal: isWifi(device) ? device.signal : null,
				down: device.online ? rate.down : null,
				up: device.online ? rate.up : null,
				star: isWifi(device) && device.ap ? (starIds.get(device.ap) ?? null) : null,
				place
			};
		});

	return {
		internet: internet
			? {
					state: String(internet.state ?? 'down'),
					down: internet.down ?? null,
					up: internet.up ?? null
				}
			: null,
		box: sceneBox ? { ports: sceneBox } : null,
		switches: sceneSwitches.map(({ seen: _, ...sw }) => sw),
		stars: [...starIds.values()].map((id) => ({
			id,
			kind: id === 'box' ? 'box' : 'repeater',
			// La liaison du répéteur à la box, s'il est seul : son signal, vu de la box.
			link:
				id !== 'box' && relay
					? {
							signal: isWifi(relay) ? relay.signal : null,
							wired: !isWifi(relay),
							down: relay.down,
							up: relay.up
						}
					: null
		})),
		devices: sceneDevices,
		online: sceneDevices.filter((device) => device.online).length,
		known: sceneDevices.length
	};
}

/**
 * La scène telle que l'extérieur la voit : les places et les débits, jamais les noms des appareils.
 * @param {ReturnType<typeof lanScene>} scene
 */
export const anonymousScene = (scene) => ({
	...scene,
	devices: scene.devices.map((device) => ({ ...device, name: '' }))
});
