import { formatRate } from '#lib/format.js';
import { t } from '#lib/i18n/t.js';
import { hostOfGuest, LINK_KINDS, NODE_KINDS, roleName } from '#lib/providers/graph.js';

/**
 * L'anonymisation des exports. On ne cherche pas ce qu'il faut cacher dans le dessin : on reconstruit les données
 * avec ce qui a le droit d'apparaître (rôles, états, mesures, types), et le schéma se dessine d'après elles. Un champ
 * ajouté un jour aux données reste donc dehors tant que personne ne l'inscrit ici.
 */

/** Des mots courants, qui ne disent rien de personne. */
const COMMON = new Set('internet maison home box routeur router lan wan wifi wi-fi nas'.split(' '));

/** @type {Record<string, string>} */
const PREFIX = {
	host: 'node',
	guest: 'vm',
	container: 'app',
	nas: 'nas',
	router: 'router',
	proxy: 'proxy',
	dns: 'dns',
	vpn: 'vpn',
	tunnel: 'tunnel',
	broker: 'broker',
	device: 'device',
	switch: 'switch'
};

/** Les adresses réservées à la documentation, puis aux bancs d'essai : jamais deux machines à la même. @param {number} n */
const fakeIp = (n) => {
	const block = Math.floor((n - 1) / 254);
	const last = ((n - 1) % 254) + 1;
	const documentation = ['192.0.2', '198.51.100', '203.0.113'][block];
	return documentation ? `${documentation}.${last}` : `198.18.${block - 3}.${last}`;
};

/** Un même objet garde le même faux nom, dans tout un schéma et d'un export à l'autre tant que la page vit. */
export function createAnonymizer() {
	/** @type {Map<string, string>} */
	const known = new Map();
	/** @type {Map<string, number>} */
	const counters = new Map();
	/** @param {string} family @param {string} key @param {(n: number) => string} format */
	const alias = (family, key, format) => {
		const found = known.get(key);
		if (found) return found;
		const n = (counters.get(family) ?? 0) + 1;
		counters.set(family, n);
		const value = format(n);
		known.set(key, value);
		return value;
	};
	/** @param {string} prefix */
	const numbered = (prefix) => (/** @type {number} */ n) =>
		`${prefix}-${String(n).padStart(2, '0')}`;

	return {
		/** @param {unknown} raw */
		ip(raw) {
			const text = String(raw ?? '').trim();
			if (!text) return '';
			if (/^\d+(\.\d+){3}$/.test(text)) return alias('v4', `ip:${text}`, fakeIp);
			if (text.includes(':'))
				return alias('v6', `ip:${text.toLowerCase()}`, (n) => `2001:db8::${n.toString(16)}`);
			return alias('host', `ip:${text.toLowerCase()}`, (n) => `host-${n}.example`);
		},
		/** @param {unknown} raw @param {string} kind */
		name(raw, kind) {
			const text = String(raw ?? '').trim();
			if (!text || COMMON.has(text.toLowerCase())) return text;
			const prefix = PREFIX[kind] ?? 'device';
			// Le nom seul fait la clé : le NAS vu par la topologie et par la box reste le même.
			return alias(prefix, `name:${text.toLowerCase()}`, numbered(prefix));
		},
		/** Un nom d'une autre nature (service, volume), qui peut être aussi celui d'une machine. @param {string} family @param {unknown} raw */
		label(family, raw) {
			return alias(family, `${family}:${String(raw ?? '').toLowerCase()}`, numbered(family));
		}
	};
}
/** @typedef {ReturnType<typeof createAnonymizer>} Anonymizer */

const shared = createAnonymizer();

/** @param {unknown} value */
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
/** @param {unknown} value @param {readonly string[]} allowed @param {string} fallback */
const oneOf = (value, allowed, fallback) =>
	allowed.includes(/** @type {string} */ (value)) ? String(value) : fallback;

const UNITS = '%|ms|s|W|°C|[kKMGTP]?i?[oB]|(?:[kKMGTP]?i?[oB]|[kKMG]?b(?:its?)?)/s|req|routes';
const AMOUNT = `[\\d\\s.,]*\\d[\\d\\s.,]*(?:${UNITS})?`;
const MEASURE = new RegExp(`^${AMOUNT}(?:\\s*/\\s*${AMOUNT})?$`);
/** Une mesure : un nombre et son unité, ou deux. Tout autre texte est écarté. @param {unknown} value */
export function measureOnly(value) {
	const text = String(value ?? '').trim();
	const plain = text.replace(` ${t('bloquées')}`, '');
	return MEASURE.test(plain) ? text : '';
}

const STATES = ['up', 'down', 'off', 'unknown'];
const DEVICE_KINDS = ['phone', 'computer', 'server', 'tv', 'console', 'home', 'network', 'other'];

/**
 * Les données de la carte Topologie, sans rien qui désigne ce homelab.
 * @param {any} data @param {Anonymizer} [mask]
 */
export function maskTopology(data, mask = shared) {
	/** @type {any[]} */
	const nodes = data?.nodes ?? [];
	const ids = new Map(nodes.map((n, i) => [n.id, `n${i + 1}`]));
	const hosts = nodes.filter((n) => n.kind === 'host');
	const first = hosts.find((h) => !h.id.includes('/')) ?? hosts[0];
	/** @param {any} n */
	const type = (n) => /^(VM|LXC|CT)\b/.exec(String(n.type ?? ''))?.[0] ?? '';
	return {
		nodes: nodes.map((n) => {
			const kind = oneOf(n.kind, NODE_KINDS, 'device');
			return {
				id: ids.get(n.id),
				kind,
				// Il n'y a qu'un Internet et qu'une maison : leur nom peut dire l'opérateur ou la famille.
				name:
					kind === 'internet'
						? 'INTERNET'
						: kind === 'clients'
							? t('MAISON')
							: mask.name(n.name ?? n.id, kind),
				role: [roleName(kind), type(n)].filter(Boolean).join(' · '),
				sub: '',
				type: type(n),
				label: '',
				measure: n.measure == null ? null : measureOnly(n.measure),
				stored: n.stored == null ? null : measureOnly(n.stored),
				ip: mask.ip(n.ip),
				state: oneOf(n.state, STATES, 'unknown'),
				unwatched: n.unwatched === true,
				switchedOff: n.switchedOff === true,
				guest: n.guest ? ids.get(n.id) : null,
				...(n.guest ? { on: ids.get(hostOfGuest(n) ?? first?.id) ?? 'none' } : {}),
				cpu: number(n.cpu),
				ram: number(n.ram),
				full: number(n.full)
			};
		}),
		links: (data?.links ?? [])
			.filter((/** @type {any} */ l) => ids.has(l.from) && ids.has(l.to))
			.map((/** @type {any} */ l) => ({
				from: ids.get(l.from),
				to: ids.get(l.to),
				kind: oneOf(l.kind, LINK_KINDS, 'other'),
				views: [],
				rate: number(l.rate),
				forward: number(l.forward),
				back: number(l.back),
				text: number(l.rate) ? formatRate(l.rate) : '',
				down: l.down === true
			})),
		services: (data?.services ?? []).map((/** @type {any} */ s) => ({
			name: mask.label('srv', s.name),
			state: oneOf(s.state, STATES, 'unknown'),
			meta: measureOnly(s.meta),
			ip: mask.ip(s.ip)
		})),
		// Sans `icon` : le logo se choisit d'après le nom, et un faux nom ne désigne aucun service.
		containers: (data?.containers ?? []).map((/** @type {any} */ c) => ({
			name: mask.name(c.name, 'container'),
			state: oneOf(c.state, STATES, 'unknown'),
			ip: mask.ip(c.ip)
		})),
		lineMbps: number(data?.lineMbps),
		volumes: (data?.volumes ?? []).map((/** @type {any} */ v) => ({
			name: mask.label('vol', v.name ?? v.id),
			source: v.source ? mask.name(v.source, 'nas') : '',
			value: measureOnly(v.value),
			pct: number(v.pct ?? v.percent)
		})),
		lanDevices: {
			list: (data?.lanDevices?.list ?? []).map((/** @type {any} */ d) => ({
				name: mask.name(d.name, 'device'),
				online: d.online !== false,
				kind: oneOf(d.kind, DEVICE_KINDS, 'other')
			}))
		}
	};
}

/**
 * Les données de la carte Réseau local. Un port garde son numéro ; un port baptisé à la main n'a plus que son rang.
 * @param {any} data @param {Anonymizer} [mask]
 */
export function maskLan(data, mask = shared) {
	const ids = new Map(
		(data?.devices ?? []).map((/** @type {any} */ d, /** @type {number} */ i) => [
			d.id,
			`d${i + 1}`
		])
	);
	const stars = new Map(
		(data?.stars ?? []).map((/** @type {any} */ s, /** @type {number} */ i) => [
			s.id,
			s.id === 'box' ? 'box' : `r${i + 1}`
		])
	);
	/** @type {any[]} */
	const switches = data?.switches ?? [];
	const switchIds = new Map(switches.map((s, i) => [s.id, `s${i + 1}`]));
	/** @param {string[]} names */
	const portNames = (names) =>
		new Map(
			names.map((name, i) => [
				name,
				/^(?:(?:LAN|WAN|SFP\+?|ETH|GE|TE|PORT|P)[ -]?)?\d{1,3}(?:\/\d{1,3}){0,2}$/i.test(name)
					? name
					: `P${i + 1}`
			])
		);
	const boxPorts = portNames(
		(data?.box?.ports ?? []).map((/** @type {any} */ p) => String(p.label))
	);
	const portsOf = new Map(
		switches.map((s) => [s.id, portNames(s.ports.map((/** @type {any} */ p) => String(p.name)))])
	);
	/** @param {string} sw @param {string} name */
	const portOf = (sw, name) => portsOf.get(sw)?.get(String(name)) ?? '';
	/** `box:LAN 1` ou `switch:s0:4`. @param {string} holder */
	const holderOf = (holder) => {
		if (holder.startsWith('box:')) return `box:${boxPorts.get(holder.slice(4)) ?? ''}`;
		const [, sw, ...port] = holder.split(':');
		return `switch:${switchIds.get(sw) ?? ''}:${portOf(sw, port.join(':'))}`;
	};
	/** @param {any} place */
	const placeOf = (place) => {
		if (place?.type === 'switch')
			return {
				type: 'switch',
				switch: switchIds.get(place.switch),
				port: portOf(place.switch, place.port)
			};
		if (place?.type === 'behind') return { type: 'behind', holder: holderOf(place.holder) };
		if (place?.type === 'box') return { type: 'box', port: boxPorts.get(String(place.port)) };
		return place ? { type: 'unknown' } : null;
	};
	/** @param {any} p */
	const port = (p) => ({
		sfp: p.sfp === true,
		speed: number(p.speed) ?? 0,
		poe: p.poe === true,
		load: number(p.load) ?? 0,
		down: number(p.down),
		up: number(p.up),
		uplink: p.uplink === true,
		device: ids.get(p.device) ?? null,
		behind: (p.behind ?? []).flatMap((/** @type {string} */ id) => ids.get(id) ?? []),
		count: number(p.count) ?? 0
	});
	const { internet, box } = data ?? {};
	return {
		source: mask.name(data?.source ?? 'box', 'router'),
		internet: internet
			? {
					state: oneOf(internet.state, STATES, 'down'),
					down: number(internet.down),
					up: number(internet.up)
				}
			: null,
		box: box
			? {
					ports: box.ports.map((/** @type {any} */ p) => ({
						...port(p),
						label: boxPorts.get(String(p.label)),
						kind: oneOf(p.kind, ['switch', 'device', 'hub', 'empty', 'off'], 'off'),
						switch: switchIds.get(p.switch) ?? null
					}))
				}
			: null,
		switches: switches.map((s) => ({
			id: switchIds.get(s.id),
			name: mask.name(s.name, 'switch'),
			model: '',
			boxPort: s.boxPort == null ? null : (boxPorts.get(String(s.boxPort)) ?? null),
			ports: s.ports.map((/** @type {any} */ p) => ({ ...port(p), name: portOf(s.id, p.name) }))
		})),
		stars: (data?.stars ?? []).map((/** @type {any} */ s) => ({
			id: stars.get(s.id),
			kind: s.kind === 'box' ? 'box' : 'repeater',
			link: s.link
				? {
						signal: number(s.link.signal),
						wired: s.link.wired === true,
						down: number(s.link.down),
						up: number(s.link.up)
					}
				: null
		})),
		devices: (data?.devices ?? []).map((/** @type {any} */ d) => ({
			id: ids.get(d.id),
			name: mask.name(d.name, 'device'),
			kind: oneOf(d.kind, DEVICE_KINDS, 'other'),
			link: oneOf(d.link, ['wifi', 'wired'], 'wired'),
			online: d.online === true,
			signal: number(d.signal),
			down: number(d.down),
			up: number(d.up),
			star: stars.get(d.star) ?? null,
			place: placeOf(d.place)
		})),
		online: number(data?.online) ?? 0,
		known: number(data?.known) ?? 0
	};
}
