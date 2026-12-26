import { locale, t } from '#lib/i18n/t.js';

/**
 * Logique pure de la source SNMP (lecture seule : IF-MIB, ifXTable 64 bits, POWER-ETHERNET-MIB).
 * Aucun accès réseau ici : le client UDP vit dans `snmp.server.js`.
 *
 * @typedef {'up' | 'down' | 'admin_down'} PortState
 * @typedef {{
 *   index: number,
 *   name: string,
 *   descr?: string,
 *   alias?: string,
 *   type?: number,
 *   adminStatus?: number,
 *   operStatus?: number,
 *   speedMbps?: number,
 *   inOctets?: bigint | number | null,
 *   outOctets?: bigint | number | null,
 *   counterBits?: 32 | 64,
 *   inErrors?: number | null,
 *   outErrors?: number | null,
 *   inDiscards?: number | null,
 *   outDiscards?: number | null,
 *   poeStatus?: number | null
 * }} RawPort
 * @typedef {{
 *   sysName?: string,
 *   sysDescr?: string,
 *   uptimeSeconds?: number | null,
 *   poe?: { maxW: number | null, usedW: number | null } | null,
 *   ports: RawPort[],
 *   fdb?: Record<string, string[]>
 * }} RawSwitch
 * @typedef {{
 *   index: number,
 *   name: string,
 *   short: string,
 *   sfp: boolean,
 *   alias: string,
 *   state: PortState,
 *   speed: number,
 *   rx: number | null,
 *   tx: number | null,
 *   errDelta: number,
 *   errTotal: number,
 *   poe: boolean,
 *   poeFault: boolean,
 *   watched: boolean
 * }} SwitchPort
 * @typedef {{
 *   name: string,
 *   model: string,
 *   version: '2c' | '3',
 *   uptime: number | null,
 *   poe: { usedW: number, maxW: number | null, ports: number } | null,
 *   summary: {
 *     up: number,
 *     total: number,
 *     watchedDown: number,
 *     errors: number,
 *     rx: number,
 *     tx: number
 *   },
 *   ports: SwitchPort[],
 *   metrics: Record<string, string>,
 *   macs?: Record<string, string[]>
 * }} SwitchData
 * @typedef {{
 *   at: number,
 *   uptime: number | null,
 *   ports: Map<number, { inOctets: bigint | null, outOctets: bigint | null, errors: number }>
 * }} SwitchSnapshot
 */

const UINT32_MOD = 0x100000000n;
const UINT64_MOD = 0x10000000000000000n;
/** Types d'interfaces physiques Ethernet / LAG dans IF-MIB (`IANAifType-MIB`). */
const PHYSICAL_TYPES = new Set([6, 62, 69, 117, 161]);
/** Noms d'interfaces virtuelles ou internes écartées par défaut (sauf `allPorts: true`). */
const VIRTUAL_NAME =
	/^(lo\d*|vlan|null|cpu|docker|veth|br-|bridge|virbr|tun|tap|wg|sit|gre|ip6|dummy|bond\d*\.|eth\d+\.)/i;
/** Indices d'un port SFP / SFP+ / fibre optique. */
const SFP_NAME = /(?:sfp|qsfp|fiber|fibre|combo|^(?:te|xe|fo|hu|tw|xg|10g|25g|40g|100g)[\d/])/i;

/**
 * Découpe `hote` ou `hote:port` (IPv4, nom ou `[IPv6]:port`), 161 par défaut.
 * @param {string} raw
 * @param {number} [defaultPort]
 * @returns {{ host: string, port: number }}
 */
export function parseHostPort(raw, defaultPort = 161) {
	const text = String(raw ?? '').trim();
	if (!text || /[\s/]/.test(text)) throw new Error(t('adresse invalide'));
	if (text.startsWith('[')) {
		const match = /^\[([^\]]+)\](?::(\d{1,5}))?$/.exec(text);
		if (!match) throw new Error(t('adresse invalide'));
		const port = match[2] ? Number(match[2]) : defaultPort;
		if (port < 1 || port > 65535) throw new Error(t('adresse invalide'));
		return { host: match[1], port };
	}
	const parts = text.split(':');
	if (parts.length > 2) throw new Error(t('adresse invalide'));
	const host = parts[0];
	const port = parts[1] ? Number(parts[1]) : defaultPort;
	if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(t('adresse invalide'));
	}
	return { host, port };
}

/**
 * Convertit un compteur entier ou `Buffer` 64 bits (Counter64 de `net-snmp`) en `bigint`.
 * @param {unknown} value
 * @returns {bigint | null}
 */
export function toBigCounter(value) {
	if (typeof value === 'bigint') return value >= 0n ? value : null;
	if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
		return BigInt(Math.trunc(value));
	}
	if (value instanceof Uint8Array && value.length > 0 && value.length <= 8) {
		let out = 0n;
		for (const byte of value) out = (out << 8n) | BigInt(byte);
		return out;
	}
	return null;
}

/**
 * Différence entre deux relevés d'un compteur non signé (32 ou 64 bits), en gérant le bouclage.
 * @param {bigint | null} current
 * @param {bigint | null} previous
 * @param {32 | 64} [bits]
 * @returns {number | null}
 */
export function counterDelta(current, previous, bits = 64) {
	if (current === null || previous === null) return null;
	if (current >= previous) return Number(current - previous);
	const mod = bits === 32 ? UINT32_MOD : UINT64_MOD;
	const wrapped = mod - previous + current;
	// Un saut supérieur à la moitié du compteur 32 bits ou absurde indique une remise à zéro.
	if (bits === 32 && wrapped > UINT32_MOD / 2n) return null;
	if (bits === 64 && wrapped > 10n ** 15n) return null;
	return Number(wrapped);
}

/**
 * Nom court pour l'étiquette au-dessus d'une prise RJ45 ou SFP (`Gi1/0/24` → `24`, `sfp-sfpplus1` → `S1`).
 * @param {string} name
 * @param {number} fallbackIndex
 * @param {boolean} sfp
 * @returns {string}
 */
export function shortPortLabel(name, fallbackIndex, sfp) {
	const trimmed = String(name ?? '').trim();
	if (sfp) {
		const num = /(\d+)\s*$/.exec(trimmed)?.[1];
		if (/^te/i.test(trimmed) && num) return `T${num}`;
		return num ? `S${num}` : trimmed.slice(0, 4).toUpperCase();
	}
	const tail = /(?:\/|\D)(\d+)\s*$/.exec(trimmed)?.[1];
	if (tail) return tail;
	if (/^\d+$/.test(trimmed)) return trimmed;
	return trimmed ? trimmed.slice(0, 4) : String(fallbackIndex);
}

/**
 * Distingue un port optique/SFP d'un port cuivre RJ45.
 * @param {string} name
 * @param {string} [descr]
 * @param {number} [speedMbps]
 * @returns {boolean}
 */
export function isSfpPort(name, descr = '', speedMbps = 0) {
	if (SFP_NAME.test(name) || SFP_NAME.test(descr)) return true;
	return speedMbps >= 10000 && !/^ether\d+$/i.test(name) && !/^gi/i.test(name);
}

/**
 * Formate un débit exprimé en octets/s en bits/s (`kb/s`, `Mb/s`, `Gb/s`), comme la carte Box.
 * @param {number | null | undefined} bytesPerSec
 * @returns {string}
 */
export function formatSwitchBitrate(bytesPerSec) {
	if (typeof bytesPerSec !== 'number' || !Number.isFinite(bytesPerSec)) return '—';
	const bits = Math.max(0, bytesPerSec) * 8;
	if (bits < 1000) return t('{n} b/s', { n: Math.round(bits) });
	if (bits < 1e6) return t('{n} kb/s', { n: Math.round(bits / 1e3) });
	if (bits < 1e9) {
		const m = bits / 1e6;
		const shown =
			m >= 10
				? Math.round(m).toLocaleString(locale())
				: m.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
		return t('{n} Mb/s', { n: shown });
	}
	const g = bits / 1e9;
	const shown = g.toLocaleString(locale(), {
		minimumFractionDigits: g >= 10 ? 1 : 2,
		maximumFractionDigits: g >= 10 ? 1 : 2
	});
	return t('{n} Gb/s', { n: shown });
}

/**
 * Nettoie `sysDescr` (souvent multi-lignes sur Cisco IOS) en une ligne courte lisible.
 * @param {string | undefined} raw
 * @returns {string}
 */
export function cleanModel(raw) {
	const first = String(raw ?? '')
		.split(/\r?\n/)[0]
		.replace(/\s+/g, ' ')
		.trim();
	return first.length > 72 ? `${first.slice(0, 71)}…` : first;
}

/**
 * Trie et filtre les ports, calcule les débits et les deltas d'erreurs depuis le relevé précédent.
 * @param {RawSwitch} raw
 * @param {{
 *   sourceName: string,
 *   version?: '2c' | '3',
 *   watch?: string[],
 *   allPorts?: boolean,
 *   now?: number,
 *   previous?: SwitchSnapshot | null
 * }} opts
 * @returns {{ data: SwitchData, snapshot: SwitchSnapshot }}
 */
export function mapSwitch(raw, opts) {
	const now = opts.now ?? Date.now();
	const prev = opts.previous ?? null;
	const elapsedSec = prev && now > prev.at ? (now - prev.at) / 1000 : 0;
	const rebooted =
		prev !== null &&
		typeof raw.uptimeSeconds === 'number' &&
		typeof prev.uptime === 'number' &&
		raw.uptimeSeconds < prev.uptime;
	const canDiff = elapsedSec >= 0.5 && !rebooted;

	const watchedSet = new Set(
		(opts.watch ?? []).map((entry) => entry.trim().toLowerCase()).filter(Boolean)
	);
	const isWatched = (
		/** @type {string} */ name,
		/** @type {number} */ index,
		/** @type {string} */ alias
	) =>
		watchedSet.has(name.toLowerCase()) ||
		watchedSet.has(String(index)) ||
		(alias ? watchedSet.has(alias.toLowerCase()) : false);

	const rawPorts = [...(raw.ports ?? [])].sort((a, b) => a.index - b.index);
	const physical = opts.allPorts
		? rawPorts
		: rawPorts.filter((port) => {
				const label = port.name || port.descr || '';
				if (VIRTUAL_NAME.test(label)) return false;
				return typeof port.type === 'number' ? PHYSICAL_TYPES.has(port.type) : true;
			});
	// Repli sur les interfaces hors loopback si le matériel (ex. snmpd sur Linux) ne déclare aucun port switch.
	const selected = physical.length
		? physical
		: rawPorts.filter(
				(port) => !/^lo\d*$/i.test(port.name || port.descr || '') && port.type !== 24
			);

	/** @type {Map<number, { inOctets: bigint | null, outOctets: bigint | null, errors: number }>} */
	const nextPorts = new Map();
	/** @type {SwitchPort[]} */
	const ports = [];
	let upCount = 0;
	let watchedDown = 0;
	let errorPorts = 0;
	let totalRx = 0;
	let totalTx = 0;
	let poeActivePorts = 0;

	for (const port of selected) {
		const name = (port.name || port.descr || `port-${port.index}`).trim();
		const descr = (port.descr || '').trim();
		const alias = (port.alias || '').trim();
		const adminDown = port.adminStatus === 2;
		/** @type {PortState} */
		const state = adminDown ? 'admin_down' : port.operStatus === 1 ? 'up' : 'down';
		const speed =
			state === 'up' && typeof port.speedMbps === 'number' && port.speedMbps > 0
				? Math.round(port.speedMbps)
				: 0;
		const sfp = isSfpPort(name, descr, speed);
		const watched = isWatched(name, port.index, alias);

		const inOctets = toBigCounter(port.inOctets);
		const outOctets = toBigCounter(port.outOctets);
		const errTotal =
			(port.inErrors ?? 0) +
			(port.outErrors ?? 0) +
			(port.inDiscards ?? 0) +
			(port.outDiscards ?? 0);

		nextPorts.set(port.index, { inOctets, outOctets, errors: errTotal });

		let rx = null;
		let tx = null;
		let errDelta = 0;
		const before = canDiff ? prev?.ports.get(port.index) : undefined;
		if (before) {
			const bits = port.counterBits ?? 64;
			const dIn = counterDelta(inOctets, before.inOctets, bits);
			const dOut = counterDelta(outOctets, before.outOctets, bits);
			if (dIn !== null) rx = dIn / elapsedSec;
			if (dOut !== null) tx = dOut / elapsedSec;
			if (errTotal >= before.errors) errDelta = errTotal - before.errors;
		}

		// RFC 3621 pethPsePortDetectionStatus : 3 = deliveringPower, 4 = fault.
		const poe = state === 'up' && port.poeStatus === 3;
		const poeFault = port.poeStatus === 4;
		if (poe) poeActivePorts += 1;

		if (state === 'up') {
			upCount += 1;
			if (rx !== null) totalRx += rx;
			if (tx !== null) totalTx += tx;
			if (errDelta > 0) errorPorts += 1;
		} else if (state === 'down' && watched) {
			watchedDown += 1;
		}

		ports.push({
			index: port.index,
			name,
			short: shortPortLabel(name, port.index, sfp),
			sfp,
			alias,
			state,
			speed,
			rx,
			tx,
			errDelta,
			errTotal,
			poe,
			poeFault,
			watched
		});
	}

	const poe =
		raw.poe && (raw.poe.usedW !== null || raw.poe.maxW !== null || poeActivePorts > 0)
			? {
					usedW: raw.poe.usedW ?? 0,
					maxW: raw.poe.maxW ?? null,
					ports: poeActivePorts
				}
			: null;

	/** @type {Record<string, string>} */
	const metrics = {
		'snmp.up': `${upCount}/${ports.length}`,
		'snmp.rate': formatSwitchBitrate(totalRx + totalTx)
	};
	if (poe) {
		metrics['snmp.poe'] =
			poe.maxW !== null
				? `${Math.round(poe.usedW)}/${Math.round(poe.maxW)} W`
				: `${Math.round(poe.usedW)} W`;
	}

	return {
		data: {
			name: (raw.sysName || opts.sourceName).trim(),
			model: cleanModel(raw.sysDescr),
			version: opts.version === '3' ? '3' : '2c',
			uptime:
				typeof raw.uptimeSeconds === 'number' && raw.uptimeSeconds >= 0 ? raw.uptimeSeconds : null,
			poe,
			summary: {
				up: upCount,
				total: ports.length,
				watchedDown,
				errors: errorPorts,
				rx: totalRx,
				tx: totalTx
			},
			ports,
			metrics,
			// Les adresses MAC apprises derrière chaque port, pour la scène du réseau : retirées de la carte (`switchCard`).
			macs: raw.fdb ?? {}
		},
		snapshot: {
			at: now,
			uptime: raw.uptimeSeconds ?? null,
			ports: nextPorts
		}
	};
}

/** Les états d'une entrée de la table d'adresses gardés : apprise (3), ou « autre » (1, souvent statique). */
const FDB_KEPT = new Set([1, 3]);

/**
 * La table d'adresses MAC d'un switch, ramenée aux ports : les adresses apprises derrière chaque ifIndex. Elle vient
 * de `dot1qTpFdbTable` (Q-BRIDGE-MIB, par VLAN) ou, à défaut, de `dot1dTpFdbTable` (BRIDGE-MIB) ; le port du pont
 * devient un ifIndex par `dot1dBasePortIfIndex`, et faute de cette table les deux se confondent, comme sur la plupart
 * des switchs. Un port qui voit plusieurs adresses mène à un autre switch ou à une borne.
 * @param {{ base?: Record<string, any>, dot1d?: Record<string, any>, dot1q?: Record<string, any> }} tables
 *   Lignes par index, colonnes par numéro (`tableColumns` de net-snmp).
 * @returns {Record<string, string[]>}
 */
export function fdbPorts({ base = {}, dot1d = {}, dot1q = {} }) {
	/** @param {number} bridgePort */
	const ifIndexOf = (bridgePort) => {
		const mapped = Number(base[String(bridgePort)]?.[2]);
		return mapped > 0 ? mapped : bridgePort;
	};
	// L'index d'une ligne finit par les six octets de l'adresse (précédés du VLAN en Q-BRIDGE).
	const rows = Object.entries(Object.keys(dot1q).length ? dot1q : dot1d);
	/** @type {Map<number, Set<string>>} */
	const byPort = new Map();
	for (const [index, row] of rows) {
		const octets = index.split('.').slice(-6).map(Number);
		const port = Number(row?.[2]);
		const status = row?.[3] === undefined ? 3 : Number(row[3]);
		if (octets.length !== 6 || octets.some((o) => !(o >= 0 && o <= 255))) continue;
		if (!(port > 0) || !FDB_KEPT.has(status)) continue;
		const mac = octets.map((o) => o.toString(16).padStart(2, '0')).join(':');
		const ifIndex = ifIndexOf(port);
		if (!byPort.has(ifIndex)) byPort.set(ifIndex, new Set());
		byPort.get(ifIndex)?.add(mac);
	}
	return Object.fromEntries(
		[...byPort].map(([ifIndex, macs]) => [String(ifIndex), [...macs].sort()])
	);
}

/**
 * Le relevé d'un switch tel que la carte SWITCH le reçoit : sans les adresses MAC, qui restent au serveur.
 * @template {{ macs?: any }} T
 * @param {T} data
 */
export function switchCard(data) {
	if (!data?.macs) return data;
	const { macs: _, ...card } = data;
	return card;
}

/**
 * Alertes des switchs SNMP : seuls les ports surveillés tombés, les erreurs actives sur un port
 * en ligne, ou un défaut PoE lèvent une alerte. Un port libre ou désactivé n'est jamais une panne.
 * @param {{ source: string, data: SwitchData, severity: import('#lib/sources/common.js').Severity }[]} switches
 * @returns {import('./alerts.js').Alert[]}
 */
export function switchAlerts(switches) {
	/** @type {import('./alerts.js').Alert[]} */
	const alerts = [];
	for (const { source, data, severity } of switches) {
		if (!data?.ports?.length) continue;
		const label = data.name || source;
		for (const port of data.ports) {
			if (port.watched && port.state === 'down') {
				alerts.push({
					id: `switch:${source}:${port.name}`,
					title: t('alert.switch.portDown', { name: label, port: port.name }),
					meta: port.alias || t('port surveillé tombé'),
					severity,
					flappy: true
				});
			} else if (port.state === 'up' && port.errDelta > 0) {
				alerts.push({
					id: `switch-err:${source}:${port.name}`,
					title: t('alert.switch.portErrors', { name: label, port: port.name }),
					meta: [port.alias, t({ one: '+{n} erreur', other: '+{n} erreurs' }, { n: port.errDelta })]
						.filter(Boolean)
						.join(' · '),
					severity: severity === 'info' ? 'info' : 'warning',
					warn: true,
					flappy: true
				});
			}
			if (port.poeFault) {
				alerts.push({
					id: `switch-poe:${source}:${port.name}`,
					title: t('alert.switch.poeFault', { name: label, port: port.name }),
					meta: port.alias || t('défaut d’alimentation PoE'),
					severity: severity === 'info' ? 'info' : 'warning',
					warn: true
				});
			}
		}
	}
	return alerts;
}
