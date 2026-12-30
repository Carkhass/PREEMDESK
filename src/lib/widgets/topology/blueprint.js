import { locale, t } from '#lib/i18n/t.js';
import { hostOfGuest } from '#lib/providers/graph.js';
import { KIND_LOGOS, logoOf } from '../services/logos.js';

/**
 * Le Plan 2D : des blocs à la taille de leur contenu, le réseau en haut, un bloc par hôte avec ses invités dedans,
 * le stockage et le réseau local à côté. Calcul pur, sans DOM : le composant et l'export dessinent ce qu'il rend.
 *
 * Le dessin se calcule pour son cadre. À l'échelle `f`, un pixel vaut `f` unités : le plus petit `f` où tout tient
 * donne donc le plus grand texte. La place de chaque bloc ne dépend que des machines, de leurs noms et de leurs
 * adresses ; états et mesures s'écrivent dans des lignes toujours réservées, pour que rien ne bouge avec eux.
 *
 * `detail` : 3, tout ; 2, les mesures des hôtes, les noms des invités et les logos des conteneurs ; 1, les noms seuls ;
 * 0, un bloc par hôte et son nombre d'invités.
 */

export const NAME = 21;
export const SEC = 15.6;
/** Chasse de JetBrains Mono : le texte se mesure sans le dessiner. */
export const CW = 0.6;
export const PX = 13;
/** Un logo devant un nom, l'écart compris, et la place de l'état au bout de la ligne. */
export const LOGO = 32;
export const NX = LOGO + 8;
const MARK = 20;
/** La case d'un logo de conteneur. */
const CASE = 38;
/** Et le logo dedans. */
export const SMALL_LOGO = 30;
/** De combien un logo grandit au plus dans une tuile qui n'a que son nom. */
const LOGO_GROW = 16;
const PY = 9;
const M = 18;
const GAP = 10;
/** L'air d'une petite carte : le strict nécessaire, pour garder le texte lisible. */
const TIGHT = {
	/** L'écart entre deux liens parallèles. */
	lane: 8,
	guest: GAP,
	under: 8,
	host: 18,
	core: 24,
	row: 26,
	g1: 36,
	alley: 52,
	side: 44,
	top: 0,
	inset: 14,
	/** La marge droite : sa largeur, puis où y passent le stockage (depuis les blocs) et le réseau local (depuis le bord). */
	rail: 24,
	store: 7,
	edge: 15,
	/** Combien d'appareils nommer par catégorie du réseau local ; les suivants se comptent. */
	names: 4
};
/** @typedef {typeof TIGHT} Air */
/**
 * L'air du plein écran, de 0 (juste un couloir entre deux blocs) à 1 (plusieurs) : l'écart entre deux liens, lui, ne
 * se réduit jamais.
 * @param {number} a @param {number} [k] Tout réduire d'autant, sur un écran trop petit. @param {number} [names] @returns {Air}
 */
const airOf = (a, k = 1, names = 4) => ({
	lane: 15 * k,
	guest: (22 + 12 * a) * k,
	under: (20 + 18 * a) * k,
	host: (38 + 30 * a) * k,
	core: (34 + 20 * a) * k,
	row: (46 + 6 * a) * k,
	g1: (46 + 28 * a) * k,
	alley: (58 + 44 * a) * k,
	side: (54 + 26 * a) * k,
	top: 4 + 12 * a,
	inset: 18 + 8 * a,
	rail: 38,
	store: 22,
	edge: 12,
	names
});
/** Les plus petits noms acceptés en plein écran pour garder de l'air entre les liens, en pixels, sur un écran 1440p. */
const AIRY_NAME_PX = 20.2;
/** Et sur n'importe quel écran. */
const SMALL_NAME_PX = 17;
export const PILL_H = 24;
const PILL_SIZE = 14.8;
/** Sous cette taille à l'écran, un nom ne se lit plus : la carte passe au détail inférieur. */
const NAME_PX = 12;
const LITE_NAME_PX = 13.5;
const SERVICES_MAX = 6;
const F_MIN = 0.6;
const F_MAX = 9;

const INK = 'var(--color-ink)';
const BRIGHT = 'var(--color-bright)';
const LABEL = 'var(--color-label)';
export const RED = 'var(--color-red)';
/** Le rouge des textes, assez clair sur un fond d'alerte. */
export const RED_TEXT = 'color-mix(in srgb, var(--color-red) 55%, #fff)';
export const ACC = 'var(--acc)';
const SECC = 'var(--sec)';
const D3 = 'var(--d3)';
const D4 = 'var(--d4)';

/** @type {Record<string, string>} */
const KIND_COLOR = {
	internet: D4,
	clients: D4,
	tunnel: SECC,
	router: SECC,
	proxy: SECC,
	dns: SECC,
	vpn: SECC,
	broker: D3,
	nas: D3,
	device: SECC
};
export const EDGE_ORDER = ['clients', 'router', 'internet', 'tunnel'];
export const CORE_KINDS = ['proxy', 'dns', 'broker', 'vpn'];

/** Un tunnel passe par Internet, un partage se monte : ni l'un ni l'autre n'est un câble. */
const TUNNEL_DASH = '9 6';
const SHARE_DASH = '3 5';

const LAN_CATEGORIES = /** @type {Record<string, () => string>} */ ({
	server: () => t('Serveurs & Bridges'),
	computer: () => t('Postes & PC'),
	tv: () => t('Télés & Médias'),
	console: () => t('Consoles'),
	home: () => t('Maison & Domotique'),
	phone: () => t('Téléphones & Tablettes'),
	network: () => t('Réseau & Wi-Fi'),
	other: () => t('Autres appareils')
});

/**
 * @typedef {{ text: string, x: number, size: number, fill: string, weight?: number, anchor?: string, role?: string }} Item
 * @typedef {{ id: string, x: number, name: string, state: string, node?: string }} Mark Le logo d'un conteneur ; `node` : la machine du graphe qu'il est aussi.
 * @typedef {{ items: Item[], h: number, logo?: string, mark?: string, dot?: string, small?: boolean, tag?: { x: number, w: number }, bars?: { x: number, y: number, w: number, h: number, pct: number }[], logos?: Mark[], base?: number, top?: number, size?: number }} Row
 * `logo` : devant le nom, `size` : sa taille s'il a grandi ; `mark` : l'état, au bout de la ligne ; `dot` : l'état, devant.
 * @typedef {{ id: string, w: number, rows: Row[], py: number, min: number, color: string, down: boolean, off?: boolean, label?: string, pick?: boolean, sub?: boolean, cell?: boolean, flat?: boolean, top?: boolean, edge?: boolean, gate?: number[] }} Tile
 * `edge` : un trait de sa couleur au bord gauche ; `top` : ses lignes partent du haut ; `flat` : sans fond ni cadre.
 * @typedef {{ x: number, y: number, w: number, h: number }} Box
 */

/** @type {Map<string, string[]>} */
const wrapped = new Map();
/**
 * Coupe en lignes sans jamais tronquer : aux espaces ou après une virgule ; un mot trop long, après une barre ou un
 * tiret, sinon net.
 * @param {string} text @param {number} max Caractères par ligne.
 */
export function wrap(text, max) {
	max = Math.max(4, Math.floor(max));
	const key = `${max}|${text}`;
	const known = wrapped.get(key);
	if (known) return known;
	/** @type {string[]} */
	const out = [];
	let line = '';
	const words = (String(text).match(/[^\s,]*,?\s*/g) ?? []).flatMap((word) =>
		word.trimEnd().length > max ? (word.match(/[^\s,/-]*[,/-]?\s*/g) ?? []) : [word]
	);
	for (let part of words) {
		if (!part) continue;
		if ((line + part).trimEnd().length <= max) {
			line += part;
			continue;
		}
		if (line.trim()) out.push(line.trim());
		while (part.trimEnd().length > max) {
			out.push(part.slice(0, max));
			part = part.slice(max);
		}
		line = part;
	}
	if (line.trim()) out.push(line.trim());
	if (wrapped.size > 5000) wrapped.clear();
	wrapped.set(key, out);
	return out;
}

/** @param {number[]} list */
const sum = (list) => list.reduce((a, b) => a + b, 0);
/** @param {string} text @param {number} [size] */
const wOf = (text, size = SEC) => text.length * size * CW;
/** @param {string} label */
export const pillWidth = (label) => wOf(label, PILL_SIZE) + 16;
/** @param {string} text @param {Partial<Item>} [o] @returns {Item} */
const txt = (text, o = {}) => ({ text, x: 0, size: SEC, fill: INK, ...o });
/** @param {Item[]} items @param {number} [h] @param {Partial<Row>} [more] @returns {Row} */
const row = (items, h = SEC * 1.4, more = {}) => ({ items, h, ...more });
/** @param {string} text @param {number} iw @param {Partial<Item>} [o] */
const lines = (text, iw, o = {}) => wrap(text, iw / (SEC * CW)).map((s) => row([txt(s, o)]));
/** Répartit la place libre. @param {number} free @param {number[]} parts */
const share = (free, parts) => {
	const total = sum(parts) || 1;
	return parts.map((p) => (Math.max(0, free) * p) / total);
};

// ---------- Ce que le plan sait du homelab ----------

/**
 * @param {{ nodes?: any[], links?: any[], lanDevices?: any, volumes?: any[], services?: any[], containers?: any[], lineMbps?: number | null }} data
 * @param {boolean} [showLan]
 * @param {boolean} [lite] La carte : un équipement qui est aussi un conteneur n'y a que son logo, chez son invité.
 */
export function planModel(data, showLan = true, lite = false) {
	/** @type {Map<string, any[]>} */
	const servicesByIp = new Map();
	for (const service of data?.services ?? []) {
		if (!service?.ip) continue;
		const list = servicesByIp.get(service.ip) ?? [];
		list.push(service);
		servicesByIp.set(service.ip, list);
	}
	const nodes = (data?.nodes ?? []).map((n) => ({
		...n,
		name: String(n.name ?? n.id),
		ip: String(n.ip ?? ''),
		type: String(n.type ?? ''),
		label: String(n.label ?? ''),
		color: KIND_COLOR[n.kind] ?? ACC,
		services: servicesByIp.get(n.ip) ?? [],
		containers: /** @type {any[]} */ ([])
	}));
	const byId = new Map(nodes.map((n) => [n.id, n]));
	const links = (data?.links ?? []).filter((l) => byId.has(l.from) && byId.has(l.to));

	/** @type {Map<string, Set<string>>} */
	const related = new Map(nodes.map((n) => [n.id, new Set([n.id])]));
	/** @param {string} a @param {string} b */
	const relate = (a, b) => {
		related.get(a)?.add(b);
		related.get(b)?.add(a);
	};
	for (const l of links) relate(l.from, l.to);

	/** @param {string} kind */
	const ofKind = (kind) => nodes.filter((n) => n.kind === kind);
	const hosts = ofKind('host');
	const first = hosts.find((h) => !h.id.includes('/')) ?? hosts[0];
	/** @type {{ host: any, guests: any[] }[]} */
	const bays = hosts.map((host) => ({ host, guests: [] }));
	/** @type {any[]} */
	const loose = [];
	const drawn = [...EDGE_ORDER, ...CORE_KINDS, 'host', 'nas', 'device'];
	/** Ce qui n'a pas de bloc à soi : la machine, et le bloc où elle se voit. @type {Map<string, string>} */
	const homes = new Map();
	const containers = placeContainers(data?.containers ?? [], nodes);
	for (const c of containers.list) {
		const twin = nodes.find(
			(n) =>
				(n.kind === 'container' || (CORE_KINDS.includes(n.kind) && !n.guest)) &&
				n.name.toLowerCase() === c.name.toLowerCase()
		);
		if (!twin) continue;
		c.node = twin.id;
		if (twin.kind === 'container' || lite) homes.set(twin.id, containers.at);
	}
	/** @type {Set<string>} */
	const housed = new Set(homes.keys());
	for (const n of nodes) {
		const core = CORE_KINDS.includes(n.kind);
		if (housed.has(n.id) || (drawn.includes(n.kind) && !(core && n.guest))) continue;
		const own = n.guest ? (hostOfGuest(n) ?? first?.id) : null;
		const bay = bays.find((b) => b.host.id === own);
		if (!bay) {
			if (!core) loose.push(n);
			continue;
		}
		// Un proxy ou un DNS qui tourne dans un invité se range chez son hôte, comme les autres.
		if (core) housed.add(n.id);
		bay.guests.push(n);
		relate(bay.host.id, n.id);
	}
	// Docker posé sur l'hôte même : ses conteneurs ont leur tuile, sans machine derrière.
	const bare = bays.find((b) => b.host.id === containers.at);
	if (bare)
		bare.guests.push({
			...{
				id: `${containers.at}#docker`,
				loose: true,
				name: 'Docker',
				state: 'none',
				services: []
			},
			...{ ip: '', type: '', label: '', color: ACC, containers: containers.list }
		});
	if (loose.length)
		bays.push({
			host: { id: 'loose', loose: true, name: t('SANS HÔTE'), ip: '', state: 'none', color: ACC },
			guests: loose
		});

	const dockerHost = byId.get(containers.at);
	const dockerQuiet = dockerHost?.state === 'off' || dockerHost?.unwatched === true;
	const down = [
		...nodes.filter((n) => n.state === 'down' && !n.unwatched),
		...(dockerQuiet
			? []
			: containers.list.filter((c) => {
					if (c.state !== 'down') return false;
					const twin = c.node ? byId.get(c.node) : null;
					// Déjà compté si son nœud est en panne, ou tu si son nœud est éteint exprès / non surveillé ;
					// si le nœud reste en ligne, le conteneur tombé compte bien une fois.
					return !twin || (twin.state !== 'down' && twin.state !== 'off' && !twin.unwatched);
				}))
	];
	const nas = ofKind('nas');
	const volumes = (data?.volumes ?? []).slice(0, 8).map((v) => {
		const pct = v.pct ?? v.percent;
		return {
			name: String(v.name ?? v.id ?? ''),
			source: String(v.source ?? ''),
			value: String(v.value ?? ''),
			pct: Number.isFinite(pct) ? Math.round(pct) : null
		};
	});
	const devices = [
		...(data?.lanDevices?.list ?? []).map((/** @type {any} */ d) => ({
			name: String(d.name || t('Appareil')),
			online: d.online !== false,
			kind: d.kind in LAN_CATEGORIES ? d.kind : 'other'
		})),
		...ofKind('device').map((d) => ({ name: d.name, online: d.state !== 'down', kind: 'home' }))
	];
	const categories = Object.entries(LAN_CATEGORIES)
		.map(([kind, label]) => {
			// Par nom, pas par état : un appareil qui part ne change pas la liste écrite, seulement sa couleur.
			const list = devices
				.filter((d) => d.kind === kind)
				.sort((a, b) => a.name.localeCompare(b.name));
			return { label: label(), online: list.filter((d) => d.online).length, list };
		})
		.filter((c) => c.list.length)
		.sort((a, b) => b.list.length - a.list.length);

	return {
		nodes,
		byId,
		links,
		related,
		homes,
		dockerHost: containers.at,
		lineMbps: Number.isFinite(data?.lineMbps) ? Number(data.lineMbps) : null,
		bays,
		edge: EDGE_ORDER.flatMap(ofKind),
		core: nodes.filter((n) => CORE_KINDS.includes(n.kind) && !housed.has(n.id)),
		storage: nas.length || volumes.length ? { nas, volumes } : null,
		hasLan: devices.length > 0,
		lan:
			showLan && devices.length
				? { categories, online: devices.filter((d) => d.online).length, total: devices.length }
				: null,
		stats: {
			hosts: hosts.length,
			nodes: nodes.length,
			guests: sum(bays.map((b) => b.guests.filter((g) => !g.loose).length)),
			down
		}
	};
}
/** @typedef {Omit<ReturnType<typeof planModel>, 'edge' | 'core'> & { edge: any[], core: any[] }} Model */

/**
 * Les conteneurs, chez la machine qui porte l'adresse de leur hôte Docker. Sans elle, ils ne sont nulle part.
 * @param {any[]} list @param {any[]} nodes
 * @returns {{ at: string, list: { name: string, state: string, icon?: string, node?: string }[] }}
 */
function placeContainers(list, nodes) {
	const ip = list[0]?.ip;
	const home =
		ip && nodes.find((n) => n.ip === ip && (n.guest || ['host', 'guest'].includes(n.kind)));
	if (!home) return { at: '', list: [] };
	const own = list.map((c) => ({ name: String(c.name), state: c.state, icon: c.icon }));
	if (home.kind !== 'host') home.containers = own;
	return { at: home.id, list: own };
}

/** Le logo d'une machine : son nom, sinon ce qu'elle porte, sinon son genre. @param {any} n */
function logoFor(n) {
	const known = logoOf({ name: n.name }, '');
	if (known) return known;
	if (n.containers?.length) return 'docker';
	const only = n.services?.length === 1 && n.kind === 'guest' ? n.services[0] : null;
	return (only && logoOf(only, '')) || (KIND_LOGOS[n.kind] ?? 'service');
}

/** Sur une toute petite carte, le réseau tient en un seul bloc. @param {Model} model @returns {Model} */
function compact(model) {
	const parts = [...model.edge, ...model.core];
	if (!parts.length) return model;
	const down = parts.some((n) => n.state === 'down');
	const net = {
		id: 'net',
		kind: 'router',
		loose: true,
		parts,
		name: t('RÉSEAU'),
		color: SECC,
		state: down ? 'down' : 'up'
	};
	return { ...model, edge: [], core: [net] };
}

// ---------- Les blocs et leur texte ----------

/** L'état d'une machine, quand il remplace ses mesures. @param {any} n */
const statusOf = (n) =>
	n.unwatched
		? { text: t('NON SURVEILLÉ'), down: false }
		: n.state === 'down'
			? { text: t('HORS LIGNE'), down: true }
			: n.state === 'off'
				? { text: t('ÉTEINT'), down: false }
				: null;

/** @param {{ text: string, down: boolean }} status */
const statusRow = ({ text, down }) =>
	down
		? row([txt(text, { x: 8, weight: 700, fill: '#000' })], undefined, {
				tag: { x: 0, w: wOf(text) + 16 }
			})
		: row([txt(text, { weight: 700, fill: LABEL })]);

/** Des lignes de détail ; en panne, la première dit l'état et les autres gardent leur place. @param {any} n @param {Row[]} rows */
const withStatus = (n, rows) => {
	const status = statusOf(n);
	return status ? rows.map((r, i) => (i ? row([], r.h) : { ...statusRow(status), h: r.h })) : rows;
};

/** @param {number | null | undefined} value */
const percent = (value) => (value == null ? '—' : `${value}%`);

/** @param {any} n */
const loadRow = (n) =>
	row([
		txt('CPU'),
		txt(percent(n.cpu), { x: 34, weight: 700, fill: BRIGHT }),
		txt('RAM', { x: 87 }),
		txt(percent(n.ram), { x: 121, weight: 700, fill: BRIGHT })
	]);

/** CPU et RAM, leur barre dessous, côte à côte ou l'un sous l'autre. @param {any} n @param {number} iw */
function meterRows(n, iw) {
	const side = iw >= 170;
	const w = side ? (iw - 16) / 2 : iw;
	const h = SEC * 1.4 + 11;
	const parts = [
		['CPU', n.cpu],
		['RAM', n.ram]
	].map(([name, value], i) => {
		const x = side ? i * (w + 16) : 0;
		return {
			items: [
				txt(String(name), { x }),
				txt(percent(value), { x: x + w, anchor: 'end', fill: BRIGHT, weight: 700 })
			],
			bar: { x, y: SEC * 1.4 + 1, w, h: 6, pct: value ?? 0 }
		};
	});
	return side
		? [
				row(
					parts.flatMap((p) => p.items),
					h,
					{ bars: parts.map((p) => p.bar) }
				)
			]
		: parts.map((p) => row(p.items, h, { bars: [p.bar] }));
}

/**
 * Le logo, le nom sur autant de lignes qu'il faut, et au bout de la première l'état et ce qui tient devant lui.
 * @param {any} n @param {number} iw @param {{ right?: string, fill?: string }} [o]
 */
function nameRows(n, iw, { right = '', fill = n.state === 'off' ? LABEL : BRIGHT } = {}) {
	const cut = wrap(n.name, (iw - NX - MARK) / (NAME * CW));
	const room = iw - NX - MARK - 14 - wOf(cut[0] ?? '', NAME);
	const aside = right && wOf(right) <= room ? right : '';
	return {
		aside,
		room: cut.length > 1 ? 0 : room,
		rows: cut.map((s, i) =>
			row(
				[
					txt(s, { x: NX, size: NAME, weight: 700, fill, role: 'name' }),
					...(i === 0 && aside ? [txt(aside, { x: iw - MARK, anchor: 'end' })] : [])
				],
				NAME * 1.24,
				i === 0 ? { logo: logoFor(n), mark: n.state } : {}
			)
		)
	};
}

/** Les conteneurs en panne, nommés tant que la place le permet. @param {any[]} list @param {number} room */
function containersText(list, room) {
	const fallen = list.filter((c) => c.state === 'down').map((c) => c.name);
	if (!fallen.length) {
		const count = t({ one: '{n} conteneur', other: '{n} conteneurs' }, { n: list.length });
		return txt(wOf(count) <= room ? count : '');
	}
	const said = t('{n} en panne', { n: fallen.length });
	const choices = fallen.map((_, i) => {
		const shown = fallen.slice(0, fallen.length - i).join(', ');
		return t('{n} en panne : {names}', { n: fallen.length, names: shown + (i ? ` +${i}` : '') });
	});
	const text = [...choices, fallen[0], said].find((s) => wOf(s) <= room) ?? String(fallen.length);
	return txt(text, { weight: 700, fill: RED_TEXT });
}

/** Un logo par conteneur. @param {any[]} list @param {number} iw @returns {Row[]} */
function logoRows(list, iw) {
	const per = Math.max(1, Math.floor(iw / CASE));
	return Array.from({ length: Math.ceil(list.length / per) }, (_, r) =>
		row([], CASE, {
			logos: list.slice(r * per, (r + 1) * per).map((c, i) => ({
				id: logoOf(c),
				x: (i * iw) / per + (iw / per - SMALL_LOGO) / 2,
				name: c.name,
				state: c.state,
				node: c.node
			}))
		})
	);
}

/** @param {any} n @param {number} w @param {Row[]} rows @param {Partial<Tile>} [o] @returns {Tile} */
function tile(n, w, rows, o = {}) {
	const py = o.py ?? PY;
	const status = statusOf(n);
	return {
		id: n.id,
		w,
		rows,
		py,
		min: py * 2 + sum(rows.map((r) => r.h)),
		color: n.color ?? ACC,
		down: n.state === 'down',
		off: n.state === 'off',
		pick: !n.loose,
		label: [n.name, n.role, status?.text ?? (n.state === 'up' ? t('EN LIGNE') : ''), n.ip]
			.filter(Boolean)
			.join(', '),
		...o
	};
}

/** Équipement réseau. @param {any} n @param {number} w @param {number} detail */
function netTile(n, w, detail) {
	const iw = w - PX * 2;
	const up = n.parts?.filter((/** @type {any} */ part) => part.state !== 'down').length;
	const { rows, aside } = nameRows({ ...n, name: n.name.toUpperCase() }, iw, {
		right: n.parts
			? t('{up}/{total} en ligne', { up, total: n.parts.length })
			: detail > 1
				? n.ip
				: ''
	});
	if (detail === 3 && n.ip && !aside) rows.push(...lines(n.ip, iw));
	if (detail === 2) {
		const [first = ''] = [n.label, aside ? '' : n.ip, n.role].filter((s) => s && wOf(s) <= iw - NX);
		rows.push(...withStatus(n, [row([txt(first)])]));
		for (const item of rows[rows.length - 1].items) item.x += NX;
	}
	if (detail === 3) {
		const role = String(n.role ?? '');
		const one = [role, n.label].filter(Boolean).join(' · ');
		if (wOf(one) <= iw) rows.push(...withStatus(n, lines(one || ' ', iw)));
		else rows.push(...withStatus(n, lines(role, iw)), ...lines(n.label, iw, { fill: BRIGHT }));
		// Une mesure chiffrée garde sa ligne, même muette ; une liste (les conteneurs d'un VPN) se lit en entier.
		if (n.measure != null)
			rows.push(
				...(/^\D/.test(n.measure)
					? lines(n.measure, iw, { fill: BRIGHT })
					: [row([txt(wOf(n.measure) <= iw ? n.measure : '')])])
			);
	}
	return tile(n, w, rows, { edge: true });
}

/** Invité. @param {any} n @param {number} w @param {number} detail */
function guestTile(n, w, detail) {
	const iw = w - PX * 2;
	// Sans la place des logos, l'invité porte la croix de ses conteneurs en panne ; le pied les nomme.
	const hurt =
		detail < 2 &&
		n.state === 'up' &&
		n.containers.some((/** @type {any} */ c) => c.state === 'down');
	// Un nœud réseau hébergé dans un hôte garde la casse des invités (pas de tout-majuscules issu des blocs du haut).
	const displayName =
		CORE_KINDS.includes(n.kind) && n.name === n.name.toUpperCase() ? n.name.toLowerCase() : n.name;
	const { rows, room } = nameRows({ ...n, name: displayName }, iw, hurt ? { fill: RED_TEXT } : {});
	if (hurt) rows[0].mark = 'down';
	if (detail === 3) {
		const where = [n.type, n.ip].filter(Boolean);
		const one = where.join(' · ');
		if (one)
			rows.push(...(wOf(one) <= iw ? [row([txt(one)])] : where.flatMap((s) => lines(s, iw))));
		if (n.label) rows.push(...lines(n.label, iw));
		if (n.measure != null) rows.push(row([txt(wOf(n.measure) <= iw ? n.measure : '')]));
		if (!n.loose) rows.push(...withStatus(n, [loadRow(n)]));
	}
	if (detail > 1 && n.containers.length) {
		// À côté du nom quand la place y est, sinon sur sa ligne : jamais selon qu'il y a une panne ou non.
		if (room >= wOf('en panne : un-conteneur-nomme'))
			rows[0].items.push({
				...containersText(n.containers, room),
				x: iw - (n.state === 'none' ? 0 : MARK),
				anchor: 'end'
			});
		else rows.push(row([containersText(n.containers, iw)]));
		rows.push(...logoRows(n.containers, iw));
	} else if (detail === 3) {
		const slot = wOf('9999 ms');
		for (const s of n.services.slice(0, SERVICES_MAX)) {
			const meta = String(s.meta ?? '');
			wrap(String(s.name), (iw - NX - slot) / (SEC * CW)).forEach((text, i) =>
				rows.push(
					row(
						[
							txt(text, { x: 21, fill: BRIGHT }),
							...(i === 0 && wOf(meta) <= slot + 1 ? [txt(meta, { x: iw, anchor: 'end' })] : [])
						],
						undefined,
						i === 0 ? { dot: s.state === 'off' ? 'down' : s.state, small: true } : {}
					)
				)
			);
		}
		const more = n.services.length - SERVICES_MAX;
		if (more > 0)
			rows.push(
				row([txt(t({ one: '+{n} service', other: '+{n} services' }, { n: more }), { x: 21 })])
			);
	}
	return tile(n, w, rows, { sub: true });
}

/** @param {number} n */
const guestCount = (n) => t({ one: '{n} invité', other: '{n} invités' }, { n });

/** Le passage gardé aux liens dans l'en-tête d'un hôte. */
const GATE = 110;
/** Hôte : son logo et son nom, adresse et nombre d'invités, mesures. @param {{ host: any, guests: any[] }} bay @param {number} w @param {number} detail */
function hostTile({ host: n, guests }, w, detail) {
	const iw = w - PX * 2;
	const machines = guests.filter((g) => !g.loose || n.loose).length;
	const count = detail !== 2 && (machines || detail < 2) ? guestCount(machines) : '';
	const ip = detail === 3 ? n.ip : '';
	const both = [ip, count].filter(Boolean).join(' · ');
	const named = { ...n, name: n.name.toUpperCase(), kind: 'host' };
	const { rows, aside, room } = nameRows(named, iw, { right: both });
	const o = { py: 9, top: true, flat: true, color: ACC };
	// Assez large : les mesures suivent le nom, et les liens descendent droit entre elles et l'adresse.
	const bar = Math.min(220, (room - wOf(both) - 22 - GATE) / 2 - 78);
	if (detail === 3 && !n.loose && aside === both && bar >= 70) {
		const lead = NX + wOf(named.name, NAME) + 20;
		const status = statusOf(n);
		if (status) {
			const { items, tag } = statusRow(status);
			rows[0].items.push(...items.map((item) => ({ ...item, x: item.x + lead })));
			rows[0].tag = tag && { ...tag, x: tag.x + lead };
		} else {
			rows[0].bars = [];
			for (const [i, [name, value]] of [
				['CPU', n.cpu],
				['RAM', n.ram]
			].entries()) {
				const x = lead + i * (78 + bar + 22);
				rows[0].items.push(
					txt(name, { x }),
					txt(percent(value), { x: x + 36, fill: BRIGHT, weight: 700 })
				);
				rows[0].bars.push({ x: x + 78, y: 9, w: bar, h: 8, pct: value ?? 0 });
			}
		}
		const from = PX + lead + (78 + bar) * 2 + 22 + 6;
		return tile(n, w, rows, { ...o, gate: [from, w - PX - MARK - wOf(both) - 8] });
	}
	if (both && !aside) {
		// Trop long pour une ligne : l'adresse et le compte ont chacun la leur, plutôt qu'une coupure au milieu.
		for (const text of wOf(both) <= iw ? [both] : [ip, count])
			if (text) rows.push(...lines(text, iw));
	}
	const fallen = guests.flatMap((g) => [g, ...g.containers]).filter((g) => g.state === 'down');
	if (detail === 0) {
		// Sans invités dessinés, la ligne des mesures nomme d'abord ce qui est tombé.
		const names = fallen.map((g) => g.name).join(', ');
		const said = t({ one: '{n} hors ligne', other: '{n} hors ligne' }, { n: fallen.length });
		const alarm = wOf(names) <= iw - 21 ? names : said;
		rows.push(
			fallen.length && n.state !== 'down'
				? row([txt(alarm, { x: 21, weight: 700, fill: RED_TEXT })], undefined, {
						dot: 'down',
						small: true
					})
				: n.loose
					? row([])
					: withStatus(n, [loadRow(n)])[0]
		);
	} else if (!n.loose && detail > 1) rows.push(...withStatus(n, meterRows(n, iw)));
	return tile(n, w, rows, o);
}

/** Les noms d'une catégorie à la file, chacun à la couleur de son état. @param {any[]} list @param {number} iw @param {number} max */
function deviceRows(list, iw, max) {
	/** @type {Row[]} */
	const rows = [];
	let x = Infinity;
	const more = list.length - max;
	const words = list.slice(0, max).map((d, i, all) => ({
		text: d.name + (i < all.length - 1 ? ',' : ''),
		fill: d.online ? INK : LABEL
	}));
	if (more > 0) words.push({ text: `+${more}`, fill: INK });
	for (const { text, fill } of words) {
		wrap(text, iw / (SEC * CW)).forEach((part) => {
			if (x + wOf(part) > iw) {
				rows.push(row([]));
				x = 0;
			}
			rows[rows.length - 1].items.push(txt(part, { x, fill }));
			x += wOf(`${part} `);
		});
	}
	return rows;
}

/**
 * Les panneaux Stockage et Réseau local : un titre et des cases.
 * @param {Model} model @param {number} detail
 */
function panelsOf(model, detail) {
	const out = [];
	const { storage, lan } = model;
	if (storage) {
		const one = storage.nas.length === 1 ? storage.nas[0] : null;
		out.push({
			kind: 'storage',
			id: one?.id ?? 'storage',
			node: one,
			color: D3,
			logo: one ? logoFor(one) : 'nas',
			down: one?.state === 'down',
			title: (one?.name ?? t('STOCKAGE')).toUpperCase(),
			right: one?.state === 'down' ? t('HORS LIGNE') : (one?.ip ?? ''),
			rightMax: Math.max(t('HORS LIGNE').length, one?.ip.length ?? 0),
			cells: [
				...(one ? [] : storage.nas).map((n) => ({
					node: n,
					name: n.name,
					pct: n.full,
					text: [n.ip]
				})),
				...(one && !storage.volumes.length && one.full != null
					? [{ node: null, name: t('ESPACE'), pct: one.full, text: [one.stored ?? ''] }]
					: storage.volumes.map((v) => ({
							node: null,
							name: v.name,
							pct: v.pct,
							text: [v.source === one?.name ? '' : v.source, v.value]
						})))
			].map((cell) => ({ ...cell, bar: true, count: '', list: null }))
		});
	}
	if (lan) {
		/** @param {number} up */
		const said = (up) =>
			detail % 3 ? `${up}/${lan.total}` : t('{up}/{total} en ligne', { up, total: lan.total });
		out.push({
			kind: 'lan',
			id: 'lan',
			node: null,
			color: SECC,
			logo: 'router',
			down: false,
			title: t('RÉSEAU LOCAL'),
			right: said(lan.online),
			rightMax: said(lan.total).length,
			cells: lan.categories.map((c) => ({
				node: null,
				name: c.label,
				pct: null,
				bar: false,
				text: [t('{up}/{total} en ligne', { up: c.online, total: c.list.length })],
				count: `${c.online}/${c.list.length}`,
				list: c.list
			}))
		});
	}
	return out.map((p) => ({ ...p, cells: detail === 0 ? [] : p.cells }));
}

/** La couleur d'un taux : celle des seuils, sinon `calm`. @param {number} pct @param {string} [calm] */
export const heat = (pct, calm = 'var(--color-green)') =>
	pct >= 90 ? (calm === BRIGHT ? RED_TEXT : RED) : pct >= 75 ? 'var(--color-warn)' : calm;

const TITLE = 18;
const CELL = 17.5;
/** @param {ReturnType<typeof panelsOf>[number]} p @param {number} w @param {number} detail @param {number} names */
function panel(p, w, detail, names) {
	const cols = Math.max(1, Math.min(p.cells.length, Math.floor((w - PX * 2 + GAP) / 240)));
	const cw = (w - PX * 2 - GAP * (cols - 1)) / cols;
	const full = p.cells.length - (p.cells.length % cols);
	const cells = p.cells.map((c, i) => {
		// Une dernière rangée incomplète se partage toute la largeur.
		const rest = p.cells.length - full;
		const own = i < full ? cw : (w - PX * 2 - GAP * (rest - 1)) / rest;
		const iw = own - PX * 2;
		const pct = c.pct ?? 0;
		// En carte, combien d'appareils sont en ligne tient au bout du nom.
		const count = detail < 3 ? c.count : '';
		const end = c.bar ? wOf('100% ') : count ? wOf(`${c.list?.length}/${c.list?.length} `) : 0;
		const rows = wrap(c.name, (iw - end) / (CELL * CW)).map((s, i) =>
			row(
				[
					txt(s, { size: CELL, weight: 700, fill: BRIGHT }),
					...(c.bar && !i
						? [txt(percent(c.pct), { x: iw, anchor: 'end', weight: 700, fill: heat(pct, BRIGHT) })]
						: []),
					...(count && !i ? [txt(count, { x: iw, anchor: 'end' })] : [])
				],
				CELL * 1.3
			)
		);
		if (detail === 3) rows.push(...c.text.flatMap((s) => (s ? lines(s, iw) : [])));
		if (detail === 3 && c.list) rows.push(...deviceRows(c.list, iw, names));
		if (c.bar) rows.push(row([], 11, { bars: [{ x: 0, y: 2, w: iw, h: 7, pct }] }));
		return tile(c.node ?? { id: p.id, name: '', state: 'none' }, own, rows, {
			sub: true,
			cell: true,
			flat: c.bar && !c.node,
			py: detail < 3 ? 6 : PY,
			color: p.color,
			pick: Boolean(c.node)
		});
	});
	const titles = wrap(p.title, (w - PX * 2 - NX) / (TITLE * CW));
	const titleW = Math.max(...titles.map((s) => wOf(s, TITLE))) + PX * 2 + NX;
	const beside = titleW + p.rightMax * SEC * CW + PX <= w;
	const tabH = 16 + titles.length * 22;
	const head = tabH + (beside || !p.rightMax ? 0 : 26);
	const nr = Math.ceil(cells.length / cols);
	const rowH = Math.max(0, ...cells.map((c) => c.min));
	return {
		...p,
		w,
		cols,
		cells,
		nr,
		titles,
		tabH,
		beside,
		head,
		min: head + (nr ? GAP + nr * rowH + (nr - 1) * GAP : 0) + (nr ? PX : 6)
	};
}

// ---------- La disposition ----------

/** @param {number} W @param {number} H @param {number} f @param {Air} air */
function sheet(W, H, f, air) {
	return {
		width: W,
		height: H,
		f,
		air,
		lane: air.lane,
		holes: 0,
		free: 0,
		/** @type {(Tile & Box)[]} */ tiles: [],
		/** @type {(ReturnType<typeof panel> & Box)[]} */ panels: [],
		/** @type {(Box & { id: string, down: boolean, text: string })[]} */ blocks: [],
		/** @type {{ pts: number[][], color: string, ids: string[], net: string, dash?: string, mbps?: number, label?: string, at?: number[] }[]} */
		links: []
	};
}
/** @typedef {ReturnType<typeof sheet>} Sheet */

/** Pose un bloc et répartit ses lignes dans sa hauteur. @param {Sheet} s @param {Tile} o @param {number} x @param {number} y @param {number} h */
function put(s, o, x, y, h) {
	const n = o.rows.length;
	const free = Math.max(0, h - o.min);
	const pitch = n > 1 ? Math.min(7, free / (n + 1)) : 0;
	let cy = o.py + (o.top ? 0 : (free - pitch * (n - 1)) / 2);
	/** @param {Row | undefined} r */
	const isName = (r) => r?.items[0]?.role === 'name';
	const placed = {
		...o,
		x,
		y,
		h,
		rows: o.rows.map((r, i) => {
			const size = r.items[0]?.size ?? SEC;
			const at = { ...r, top: cy, base: cy + (Math.min(r.h, size * 1.42) + size * 0.7) / 2 };
			// Les lignes d'un même nom restent serrées, celles des logos aussi.
			const next = o.rows[i + 1];
			cy += r.h + ((isName(r) && isName(next)) || (r.logos && next?.logos) ? 0 : pitch);
			return at;
		})
	};
	s.tiles.push(placed);
	return placed;
}

/** @param {Sheet} s @param {ReturnType<typeof panel>} p @param {number} x @param {number} y @param {number} h */
function putPanel(s, p, x, y, h) {
	const placed = { ...p, x, y, h };
	s.panels.push(placed);
	const rh = (h - p.head - GAP - PX - (p.nr - 1) * GAP) / p.nr;
	p.cells.forEach((c, i) =>
		put(
			s,
			c,
			x + PX + (i % p.cols) * (c.w + GAP),
			y + p.head + GAP + Math.floor(i / p.cols) * (rh + GAP),
			rh
		)
	);
	return placed;
}

/**
 * Des équipements en rangées pleines, sur une seule quand la largeur le permet.
 * @param {any[]} nodes @param {number} left0 @param {number} w @param {number} gap @param {number} maxW @param {number} detail @param {Air} air
 */
function band(nodes, left0, w, gap, maxW, detail, air) {
	const minW = [150, 150, 210, 225][detail];
	const per = Math.max(1, Math.min(nodes.length, Math.floor((w + gap) / (minW + gap))));
	const count = Math.ceil(nodes.length / per) || 0;
	const rows = Array.from({ length: count }, (_, r) => {
		const from = Math.round((r * nodes.length) / count);
		const list = nodes.slice(from, Math.round(((r + 1) * nodes.length) / count));
		const cw = Math.min(maxW, (w - gap * (list.length - 1)) / list.length);
		const left = left0 + (w - cw * list.length - gap * (list.length - 1)) / 2;
		const tiles = list.map((n, i) => ({ t: netTile(n, cw, detail), x: left + i * (cw + gap) }));
		return { tiles, h: Math.max(...tiles.map((o) => o.t.min)) };
	});
	return { rows, min: sum(rows.map((r) => r.h)) + air.row * Math.max(0, count - 1) };
}

/** L'écart entre deux équipements où une vitesse s'écrit. */
const SPEED_GAP = 122;
/** @param {number} mbps */
const speedText = (mbps) =>
	`${(mbps >= 1000 ? mbps / 1000 : mbps).toLocaleString(locale(), { maximumFractionDigits: 1 })} ${mbps >= 1000 ? 'Gb/s' : 'Mb/s'}`;
/** L'épaisseur d'un câble : sa vitesse, par paliers ; fin quand rien ne l'a lue. @param {number | undefined} mbps */
export const thickness = (mbps) =>
	!mbps ? 2.4 : mbps < 1000 ? 3.6 : mbps < 2500 ? 4.8 : mbps < 10000 ? 6.2 : 8;

/** @param {any} a @param {any} b */
const edgeLabel = (a, b) => {
	const kinds = [a.kind, b.kind];
	return kinds.includes('tunnel') ? 'TUNNEL' : kinds.includes('internet') ? 'WAN' : 'LAN';
};

/** Les pistes du réseau : la chaîne de la bordure, puis le bus de la box vers le cœur et les hôtes. */
function network(
	/** @type {Sheet} */ s,
	/** @type {Model} */ model,
	/** @type {{ top: number, edge: ReturnType<typeof band>, core: ReturnType<typeof band>, xe: number, xc: number, g1: number, g2: number, rail: number }} */ g
) {
	const { lane, air } = s;
	/** Les deux pistes de la marge gauche. */
	const outer = 6;
	const inner = g.rail ? outer + lane : 12;
	/** @param {ReturnType<typeof band>} b @param {number} y @param {number} extra @param {boolean} snake */
	const lay = (b, y, extra, snake) =>
		b.rows.flatMap((r, ri) => {
			const h = r.h + extra / b.rows.length;
			// En plusieurs rangées, une sur deux se lit à rebours : la chaîne reste d'un seul tenant.
			const xs = r.tiles.map((o) => o.x);
			const placed = r.tiles.map((o, i) =>
				put(s, o.t, snake && ri % 2 ? xs[xs.length - 1 - i] : o.x, y, h)
			);
			y += h + air.row;
			return placed.map((o) => ({ ...o, ri }));
		});
	const edge = lay(g.edge, g.top, g.xe, true);
	const from = g.top + g.edge.min + g.xe;
	// Sans équipement du cœur, les pistes passent entre la bordure et les hôtes.
	const bus = from + (g.core.rows.length ? g.g1 / 2 : g.g2 * 0.45);
	const coreTop = g.core.rows.length ? from + g.g1 : from;
	const core = lay(g.core, coreTop, g.xc, false);
	const bottom = coreTop + g.core.min + g.xc;
	/** @param {string} a @param {string} b */
	const linked = (a, b) =>
		model.links.some((l) => (l.from === a && l.to === b) || (l.from === b && l.to === a));

	/** @type {Set<string>} */
	const chained = new Set();
	for (let i = 1; i < edge.length; i += 1) {
		const [a, b] = [edge[i - 1], edge[i]];
		if (!linked(a.id, b.id)) continue;
		chained.add(a.id).add(b.id);
		const kind = edgeLabel(model.edge[i - 1], model.edge[i]);
		const mbps = kind === 'WAN' ? (model.lineMbps ?? undefined) : undefined;
		const label = mbps ? speedText(mbps) : kind;
		const [l, r] = a.x < b.x ? [a, b] : [b, a];
		const y = a.y + a.h / 2;
		// À côté des descentes de la box, qui partent de son milieu.
		const x = Math.max(a.x, b.x) + Math.min(a.w, b.w) / 2 + 48;
		const flat = a.ri === b.ri;
		const room = flat && r.x - l.x - l.w > wOf(label, PILL_SIZE) + (mbps ? 30 : 40);
		s.links.push({
			pts: flat
				? [
						[l.x + l.w, y],
						[r.x, y]
					]
				: [
						[x, a.y + a.h],
						[x, b.y]
					],
			color: kind === 'WAN' ? D4 : SECC,
			dash: kind === 'TUNNEL' ? TUNNEL_DASH : undefined,
			net: `${a.id}|${b.id}`,
			ids: [a.id, b.id],
			// Une épaisseur sans son chiffre ne se vérifierait pas : l'un ne va pas sans l'autre.
			...(room ? { mbps, label, at: [(l.x + l.w + r.x) / 2, y] } : {})
		});
	}

	const router = edge.find((_, i) => model.edge[i].kind === 'router');
	const last = g.edge.rows.length - 1;
	/** Où la piste des hôtes quitte la bordure : sous la box, ou dans la marge s'il y a une rangée dessous. */
	const stem = router && router.ri === last ? router.x + router.w / 2 - 16 : inner;
	/** Du bas d'un bloc jusqu'à la hauteur `y`, par la marge s'il a une rangée dessous. @param {typeof edge[number]} o @param {number} side De quel côté du milieu : -1, 0 ou 1. @param {number} y @param {number} margin */
	const descend = (o, side, y, margin) => {
		const x = o.x + o.w / 2 + side * 16;
		const low = o.y + o.h;
		const turn = low + air.row / 2 + side * lane;
		return o.ri === last
			? [
					[x, low],
					[x, y]
				]
			: [
					[x, low],
					[x, turn],
					[margin, turn],
					[margin, y]
				];
	};
	const single = g.core.rows.length === 1;
	// Une descente du cœur ne longe pas celle des hôtes.
	const mids = core.map((o) => {
		const mid = o.x + o.w / 2;
		const near = router ? mid - (router.x + router.w / 2 - 16) : Infinity;
		return Math.abs(near) < lane ? mid - near + (near > 0 ? lane : -lane) : mid;
	});
	if (router && core.length) {
		const pts = descend(router, 0, bus, outer);
		s.links.push({ pts, color: SECC, net: 'bus', ids: [router.id] });
		const xs = [
			pts[pts.length - 1][0],
			...mids.filter((_, i) => core[i].ri === 0),
			// Les rangées suivantes se branchent dans la marge.
			...(single ? [] : [outer])
		];
		s.links.push({
			pts: [
				[Math.min(...xs), bus],
				[Math.max(...xs), bus]
			],
			color: SECC,
			net: 'bus',
			ids: [router.id]
		});
	}
	// Un tunnel branché ailleurs que sur Internet arrive par le bus.
	if (router)
		edge.forEach((o, i) => {
			if (
				chained.has(o.id) ||
				o.id === router.id ||
				!model.links.some((l) => l.from === o.id || l.to === o.id)
			)
				return;
			const pts = descend(o, 0, bus, outer);
			// Là où la box le rejoint : sous elle, ou dans la marge ; sans équipement du cœur, sur la piste des hôtes.
			const x = !core.length ? stem : router.ri === last ? router.x + router.w / 2 : outer;
			s.links.push({
				pts: [...pts, [x, bus]],
				color: SECC,
				dash: model.edge[i].kind === 'tunnel' ? TUNNEL_DASH : undefined,
				net: core.length ? 'bus' : 'feed',
				ids: [o.id]
			});
		});
	core.forEach((o, i) => {
		const y = o.ri === 0 ? bus : o.y - air.row / 2;
		if (router)
			s.links.push({
				pts: [
					...(o.ri === 0
						? []
						: [
								[outer, bus],
								[outer, y]
							]),
					[mids[i], y],
					[mids[i], o.y]
				],
				color: model.core[i].color,
				net: 'bus',
				ids: [router.id, o.id]
			});
	});
	// La piste des hôtes passe entre deux équipements du cœur, ou par la marge.
	const gaps = single ? core.slice(1).map((o, i) => (core[i].x + core[i].w + o.x) / 2) : [];
	const centre = (s.width - air.rail) / 2;
	const px = gaps.length
		? gaps.reduce((a, b) => (Math.abs(b - centre) < Math.abs(a - centre) ? b : a))
		: core.length
			? inner
			: router
				? stem
				: centre;
	const feed = bottom + g.g2 * 0.45;
	if (router && model.bays.some((b) => !b.host.loose)) {
		const pts = descend(router, -1, core.length ? bus + lane : feed, inner);
		s.links.push({
			pts: [...pts, [px, pts[pts.length - 1][1]], [px, feed]],
			color: ACC,
			net: 'feed',
			ids: [router.id]
		});
	}
	const right = s.width - s.air.edge;
	/** La piste du réseau local, par la marge droite. @type {number[][] | null} */
	let lan = null;
	if (router) {
		const pts = descend(router, 1, bus - lane, right);
		lan = [...pts, [right, bus - lane]];
	}
	return { feed, px, bottom, lan, router, inner };
}

/**
 * @param {Model} model @param {{ bays: Model['bays'][], deep: number, under: boolean, columns: boolean, detail: number }} plan `columns` : stockage et réseau local à côté des hôtes, chacun sa colonne.
 * @param {number} W @param {number} H @param {number} f
 * @param {{ head: number, foot: number, low: boolean }} room En unités ; `low` : la légende touche presque les blocs. @param {Air} air
 * @returns {Sheet | null} `null` quand le contenu ne tient pas.
 */
function lay(model, { bays: groups, deep, under, columns, detail }, W, H, f, room, air) {
	const s = sheet(W, H, f, air);
	const wide = W - M * 2 - air.rail;
	const edgeGap = detail > 1 && model.lineMbps ? SPEED_GAP : detail === 3 ? 100 : 34;
	/** @param {number} from @param {number} w */
	const bands = (from, w) => [
		band(model.edge, from, w, edgeGap, 420, detail, air),
		band(model.core, from, w, air.core, 460, detail, air)
	];
	let [edge, core] = bands(M, wide);
	// Plusieurs rangées : deux pistes descendent par la marge gauche, qui s'élargit d'un couloir.
	const rail = edge.rows.length > 1 || core.rows.length > 1 ? air.lane : 0;
	const iw = wide - rail;
	const ml = M + rail;
	const raw = panelsOf(model, detail);
	const gut = air.side;
	const between = air.host;
	const beside = raw.length && !under;
	const sideW = columns && detail < 3 ? 236 : [230, 250, 290, 350][detail];
	const left = beside
		? iw - gut - (columns ? sideW * raw.length + between * (raw.length - 1) : sideW)
		: iw;
	const x0 = ml + air.inset;
	const lw = left - air.inset;
	if (iw < 160 || lw < 160) return null;
	const nasIds = new Set(model.storage?.nas.map((n) => n.id));
	/** @param {string} id */
	const stores = (id) =>
		model.links.some(
			(l) => (l.from === id && nasIds.has(l.to)) || (l.to === id && nasIds.has(l.from))
		);
	// Un pied trop bas pour un lien et la légende : le dernier hôte rejoint le stockage tout droit, et celui qui en a un
	// autre à sa droite passe dessous, dans un couloir réservé.
	const low = beside && room.low;
	const below =
		low &&
		groups
			.at(-1)
			?.slice(0, -1)
			.some((b) => stores(b.host.id))
			? 10
			: 0;
	const foot = room.foot + below;
	const top = room.head;
	if (rail) [edge, core] = bands(ml, iw);
	const G1 = core.rows.length ? air.g1 : 0;
	const G2 = edge.rows.length || core.rows.length ? (detail > 1 ? air.alley : 36) : 0;
	const alley = detail > 1 ? air.alley : 30;
	// Ce qui dépasse déjà s'écarte avant de mesurer le reste : la recherche essaie des dizaines de dispositions.
	const fixedH = top + edge.min + G1 + core.min + G2 + foot;
	if (fixedH > H) return null;
	const gg = air.guest;

	const longest = Math.min(
		detail > 1 ? 16 : 12,
		Math.max(8, ...model.bays.flatMap((b) => b.guests.map((g) => g.name.length)))
	);
	// Là où une tuile n'a que son nom, un peu de largeur en plus laisse grandir son logo (`growLogos`).
	const guestMin = longest * NAME * CW + NX + MARK + PX * 2 + (detail === 2 ? LOGO_GROW - 2 : 1);
	const soloMin = detail > 1 ? 250 : 190;
	const rows = [];
	for (const bays of groups) {
		// Un invité à conteneurs prend toute la largeur de son hôte, sous les autres.
		const split = bays.map((b) => {
			const packs = detail > 1 ? b.guests.filter((g) => g.containers.length) : [];
			return { packs, plain: b.guests.filter((g) => !packs.includes(g)) };
		});
		const cols = split.map(({ packs, plain }) =>
			detail
				? Math.max(
						Math.ceil(plain.length / deep),
						...packs.map((g) => (g.containers.length > 12 ? 2 : 1))
					)
				: 0
		);
		const total = sum(cols);
		const fixed =
			between * (bays.length - 1) + sum(cols.map((c) => (c ? gg * (c + 1) : total ? soloMin : 0)));
		const gw = total ? (lw - fixed) / total : 0;
		const solo = total ? soloMin : (lw - fixed) / bays.length;
		if (total ? gw < guestMin : solo < soloMin) return null;
		const blocks = bays.map((bay, i) => {
			const w = cols[i] ? cols[i] * gw + gg * (cols[i] + 1) : solo;
			const plain = cols[i] ? split[i].plain : [];
			const per = Math.min(cols[i], plain.length);
			const own = per ? (w - gg * (per + 1)) / per : 0;
			const guests = plain.map((g) => guestTile(g, own, detail));
			const packs = split[i].packs.map((g) => guestTile(g, w - gg * 2, detail));
			const nr = per ? Math.ceil(guests.length / per) : 0;
			const gh = Math.max(0, ...guests.map((g) => g.min));
			const lines = nr + packs.length;
			const head = hostTile(bay, w, detail);
			return {
				bay,
				w,
				own,
				guests,
				packs,
				gh,
				lines,
				per,
				head,
				min:
					head.min + (lines ? air.under + nr * gh + sum(packs.map((g) => g.min)) + lines * gg : 0)
			};
		});
		s.holes += sum(blocks.map((b) => (b.per ? (b.per - (b.guests.length % b.per)) % b.per : 0)));
		rows.push({ blocks, min: Math.max(...blocks.map((b) => b.min)) });
	}
	const cluster = sum(rows.map((r) => r.min)) + alley * Math.max(0, rows.length - 1);
	if (fixedH + cluster > H) return null;

	// Stockage et réseau local : en colonne à droite, ou dessous.
	const flat = under && iw >= raw.length * 260 + between;
	/** @param {number[]} parts */
	const abreast = (parts) => {
		const extra = share(iw - between * (raw.length - 1) - 260 * raw.length, parts);
		return raw.map((p, i) => panel(p, 260 + extra[i], detail, air.names));
	};
	/** @param {ReturnType<typeof abreast>} list */
	const tallest = (list) => Math.max(0, ...list.map((p) => p.min));
	let panels = flat
		? abreast(raw.map(() => 1))
		: raw.map((p) => panel(p, beside ? sideW : iw, detail, air.names));
	// Côte à côte, de largeurs égales, ou selon leur nombre de cases si cela gagne de la hauteur.
	if (flat && raw.length > 1 && air !== TIGHT) {
		const uneven = abreast(raw.map((p) => p.cells.length));
		if (tallest(uneven) < tallest(panels) - 12) panels = uneven;
	}
	const stack = 20;
	const panelH =
		flat || columns
			? tallest(panels)
			: sum(panels.map((p) => p.min)) + stack * Math.max(0, panels.length - 1);
	const G3 = under && panels.length && rows.length ? alley : 0;

	const body = under ? cluster + G3 + panelH : Math.max(cluster, beside ? panelH : 0);
	s.free = H - fixedH - body;
	if (s.free < 0) return null;
	const busy = rows.length || panels.length ? 2.4 : 0;
	const [xe, xc, xr, g1, g2, ga] = share(s.free, [
		edge.rows.length ? 0.6 : 0,
		core.rows.length ? 0.6 : 0,
		busy,
		G1 ? 0.4 : 0,
		G2 ? 0.5 : 0,
		busy ? 0.4 : 0
	]);
	const net = network(s, model, { top, edge, core, xe, xc, g1: G1 + g1, g2: G2 + g2, rail });
	const start = net.bottom + G2 + g2;
	const area = H - foot - start;

	// Dessous, le reste va aux hôtes et aux panneaux selon leur contenu.
	const spare = area - body;
	const xp =
		under && panels.length ? (rows.length ? (spare * panelH) / (cluster + panelH || 1) : spare) : 0;
	const clusterH = under ? area - G3 - panelH - xp : area;
	const extraAlley = rows.length > 1 ? Math.min(ga, 24 * (rows.length - 1)) / (rows.length - 1) : 0;
	const al = alley + extraAlley;
	const add =
		(clusterH - sum(rows.map((r) => r.min)) - al * Math.max(0, rows.length - 1)) /
		Math.max(1, rows.length);

	/** @type {(ReturnType<typeof panel> & Box) | null} */
	let store = null;
	let py = under ? H - foot - panelH - xp : start;
	let pxAt = beside ? ml + left + gut : ml;
	const grow = share(
		(under ? panelH + xp : area) - panelH,
		panels.map((p) => p.cells.length + 0.5)
	);
	panels.forEach((p, i) => {
		const h = flat ? panelH + xp : columns ? area : p.min + grow[i];
		const box = putPanel(s, p, pxAt, py, h);
		if (flat || columns) pxAt += p.w + between;
		else py += h + stack;
		if (p.kind === 'storage') store = box;
		else if (net.lan && net.router) {
			const y = box.y + box.h / 2;
			s.links.push({
				pts: [...net.lan, [s.width - s.air.edge, y], [box.x + box.w, y]],
				color: SECC,
				net: 'lan',
				ids: [net.router.id]
			});
		}
	});

	const gutX = beside ? ml + left + gut / 2 : ml + iw + air.store;
	let y = start;
	rows.forEach((r, ri) => {
		const h = r.min + add;
		const lastRow = ri === rows.length - 1;
		const busY = ri === 0 ? net.feed : y - al * 0.3;
		const real = r.blocks.filter((b) => !b.bay.host.loose);
		if (ri > 0 && net.router && real.length)
			s.links.push({
				pts: [
					[net.px, net.feed],
					[net.inner, net.feed],
					[net.inner, busY],
					[x0 + 8, busY]
				],
				color: ACC,
				net: 'feed',
				ids: [net.router.id, ...real.map((b) => b.bay.host.id)]
			});
		let x = x0;
		for (const b of r.blocks) {
			const { host } = b.bay;
			const cx = x + b.w / 2;
			if (!host.loose && net.router)
				s.links.push({
					pts: [
						[ri === 0 ? net.px : x0 + 8, busY],
						[cx, busY],
						[cx, y]
					],
					color: ACC,
					net: 'feed',
					ids: [net.router.id, host.id]
				});
			s.blocks.push({
				x,
				y,
				w: b.w,
				h,
				id: host.id,
				down: host.state === 'down',
				text: detail > 1 && !b.lines ? t('AUCUN INVITÉ') : ''
			});
			const headH = b.lines || detail > 1 ? b.head.min : h;
			put(s, b.head, x, y, headH);
			const more = b.lines ? (h - b.min) / b.lines : 0;
			let gy = y + b.head.min + air.under;
			b.guests.forEach((g, k) => {
				if (k && k % b.per === 0) gy += b.gh + more + gg;
				put(s, g, x + gg + (k % b.per) * (b.own + gg), gy, b.gh + more);
			});
			if (b.guests.length) gy += b.gh + more + gg;
			for (const g of b.packs) {
				put(s, g, x + gg, gy, g.min + more);
				gy += g.min + more + gg;
			}
			if (store && stores(host.id)) {
				const box = /** @type {Box & { id: string }} */ (store);
				const sx = x + b.w * 0.8;
				const sy =
					y + h + (lastRow && !under ? (low ? below : Math.min(12, room.foot / 3)) : al * 0.34);
				const ty = box.y + box.h * (lastRow ? 0.62 : 0.38);
				const tx = box.x + box.w * 0.7;
				const side = Math.max(y + 20, Math.min(y + h - 20, ty));
				const label = t('PARTAGES MONTÉS');
				const roomy = !lastRow && detail === 3 && Math.abs(gutX - sx) > wOf(label, PILL_SIZE) + 60;
				s.links.push({
					pts: under
						? lastRow
							? [
									[sx, y + h],
									[sx, sy],
									[tx, sy],
									[tx, box.y]
								]
							: [
									[sx, y + h],
									[sx, sy],
									[gutX, sy],
									[gutX, box.y - al * 0.66],
									[tx, box.y - al * 0.66],
									[tx, box.y]
								]
						: low && lastRow && b === r.blocks[r.blocks.length - 1]
							? [
									[x + b.w, side],
									...(side === ty
										? []
										: [
												[gutX, side],
												[gutX, ty]
											]),
									[box.x, ty]
								]
							: [
									[sx, y + h],
									[sx, sy],
									[gutX, sy],
									[gutX, ty],
									[box.x, ty]
								],
					color: D3,
					dash: SHARE_DASH,
					net: 'storage',
					ids: [host.id, box.id],
					...(roomy ? { label, at: [(sx + gutX) / 2, sy] } : {})
				});
			}
			x += b.w + between;
		}
		y += h + al;
	});
	return s;
}

/** Les hôtes en `count` rangées, dans leur ordre, de largeurs voisines. @param {Model['bays']} bays @param {number} count */
function splitBays(bays, count) {
	const weight = bays.map((b) => Math.max(1.2, b.guests.length));
	/** @type {Map<string, { cost: number, cuts: number[] }>} */
	const memo = new Map();
	/** @param {number} from @param {number} left @returns {{ cost: number, cuts: number[] }} */
	const best = (from, left) => {
		const key = `${from}:${left}`;
		const known = memo.get(key);
		if (known) return known;
		let found = { cost: Infinity, cuts: /** @type {number[]} */ ([]) };
		if (left === 1) found = { cost: sum(weight.slice(from)) ** 2, cuts: [bays.length] };
		else
			for (let to = from + 1; to <= bays.length - left + 1; to += 1) {
				const next = best(to, left - 1);
				const cost = sum(weight.slice(from, to)) ** 2 + next.cost;
				if (cost < found.cost) found = { cost, cuts: [to, ...next.cuts] };
			}
		memo.set(key, found);
		return found;
	};
	let from = 0;
	return best(0, count).cuts.map((to) => {
		const group = bays.slice(from, to);
		from = to;
		return group;
	});
}

/**
 * Une scène minuscule : une case par bloc, son nom et son état, sans les câbles qui n'y tiendraient pas.
 * @param {Model} model @param {number} W @param {number} H @param {number} f @param {{ head: number, foot: number }} room
 * @param {boolean} told Exige que chaque case dise aussi son détail (invités, panne, adresse).
 */
function chips(model, W, H, f, room, told) {
	const net = compact(model).core.find((n) => n.parts);
	/** `widest` : le plus long détail possible, pour qu'une panne ne change pas la disposition. @type {{ node: any, right: string, widest?: string, alarm?: boolean }[]} */
	const all = [
		...(net ? [{ node: net, right: '' }] : []),
		...model.bays.map(({ host, guests }) => {
			const machines = guests.filter((g) => !g.loose || host.loose).length;
			const all = guests.flatMap((g) => [g, ...g.containers]);
			const fallen = all.filter((g) => g.state === 'down').length;
			/** @param {number} n */
			const lost = (n) => t({ one: '{n} hors ligne', other: '{n} hors ligne' }, { n });
			const count = guestCount(machines);
			return {
				node: { ...host, kind: 'host', name: host.name.toUpperCase(), color: ACC },
				right: fallen ? lost(fallen) : count,
				widest: [lost(all.length), count].reduce((a, b) => (b.length > a.length ? b : a)),
				alarm: fallen > 0
			};
		}),
		...panelsOf(model, 0).map((p) => ({
			node: {
				loose: !p.node,
				state: p.down ? 'down' : 'up',
				...p.node,
				id: p.id,
				kind: p.kind === 'lan' ? 'router' : 'nas',
				// Le titre entier ferait à lui seul rapetisser toutes les cases.
				name: p.kind === 'lan' ? 'LAN' : p.title,
				color: p.color
			},
			right: p.right
		}))
	];
	const gap = 12;
	const iw = W - M * 2;
	const area = H - room.head - room.foot;
	for (let cols = 1; cols <= all.length; cols += 1) {
		const w = (iw - gap * (cols - 1)) / cols;
		// Un nom coupé en deux se lit mal dans si peu de place : une case le garde sur une ligne.
		if (all.some(({ node }) => wOf(node.name, NAME) + NX + MARK > w - PX * 2)) return null;
		if (
			told &&
			all.some(
				({ node, right, widest = right }) =>
					wOf(node.name, NAME) + NX + MARK + 14 + wOf(widest) > w - PX * 2
			)
		)
			return null;
		const count = Math.ceil(all.length / cols);
		const h = (area - gap * (count - 1)) / count;
		const made = all.map(({ node, right, alarm }) => {
			const { rows } = nameRows(node, w - PX * 2, {
				right,
				...(alarm ? { fill: RED_TEXT } : {})
			});
			if (alarm) rows[0].mark = 'down';
			return tile(node, w, rows, { py: 5, edge: true });
		});
		if (made.some((one) => one.min > h)) continue;
		const s = sheet(W, H, f, TIGHT);
		made.forEach((one, i) =>
			put(s, one, M + (i % cols) * (w + gap), room.head + Math.floor(i / cols) * (h + gap), h)
		);
		s.holes = cols * count - all.length;
		return s;
	}
	return null;
}

/**
 * Une tuile qui n'a que son nom donne sa place libre à son logo. Toutes de la même taille : celle qui va à la plus serrée.
 * @param {Sheet['tiles']} tiles
 */
function growLogos(tiles) {
	const alone = tiles.filter((o) => o.sub && !o.cell && o.rows.length === 1 && o.rows[0].logo);
	const extra = Math.min(
		LOGO_GROW,
		...alone.map((o) => {
			const [{ items }] = o.rows;
			const used = NX + wOf(items[0].text, items[0].size) + MARK + 6;
			return Math.min(o.h - 12 - LOGO, o.w - PX * 2 - used);
		})
	);
	if (extra <= 0) return;
	for (const { rows } of alone) {
		rows[0].size = LOGO + extra;
		rows[0].items = rows[0].items.map((item) => ({ ...item, x: item.x + extra }));
	}
}

/**
 * Là où un lien se branche sur le bus de son réseau : un point le dit, un croisement sans point n'est qu'un passage.
 * @param {Sheet['links']} links
 */
function jointsOf(links) {
	/** @type {{ x: number, y: number, color: string }[]} */
	const joints = [];
	for (const { net, pts, color } of links)
		for (const [x, y] of pts) {
			/** @type {Set<string>} */
			const ways = new Set();
			for (const other of links)
				if (other.net === net)
					other.pts.slice(1).forEach(([bx, by], i) => {
						const [ax, ay] = other.pts[i];
						if (
							Math.abs(ax - x) + Math.abs(bx - x) < 0.5 &&
							y >= Math.min(ay, by) &&
							y <= Math.max(ay, by)
						) {
							if (Math.min(ay, by) < y - 1) ways.add('haut');
							if (Math.max(ay, by) > y + 1) ways.add('bas');
						}
						if (
							Math.abs(ay - y) + Math.abs(by - y) < 0.5 &&
							x >= Math.min(ax, bx) &&
							x <= Math.max(ax, bx)
						) {
							if (Math.min(ax, bx) < x - 1) ways.add('gauche');
							if (Math.max(ax, bx) > x + 1) ways.add('droite');
						}
					});
			if (ways.size > 2 && !joints.some((j) => Math.abs(j.x - x) + Math.abs(j.y - y) < 1))
				joints.push({ x, y, color });
		}
	return joints;
}

/**
 * @param {any} data
 * @param {{
 *   width: number, height: number, showLan?: boolean, lite?: boolean,
 *   foot?: number, tools?: number
 * }} o `foot` : la hauteur du pied, où se posent les boutons ; `tools` : la largeur qu'ils y prennent. En pixels.
 */
export function layoutPlan(
	data,
	{ width, height, showLan = true, lite = false, foot = 40, tools = 0 }
) {
	const model = planModel(data, showLan, lite);
	const max = Math.max(1, ...model.bays.map((b) => b.guests.length));
	const splits = model.bays.length
		? Array.from({ length: Math.min(8, model.bays.length) }, (_, i) => splitBays(model.bays, i + 1))
		: [[]];
	/** @param {number} detail */
	const plansOf = (detail) =>
		splits.flatMap((bays) =>
			(detail ? [1, 2, 3, 4, 5, 6, 8, 10] : [1])
				.filter((deep) => deep === 1 || deep <= max)
				.flatMap((deep) => [
					{ bays, deep, under: false, columns: false, detail },
					{ bays, deep, under: true, columns: false, detail },
					...(lite && model.storage && model.lan
						? [{ bays, deep, under: false, columns: true, detail }]
						: [])
				])
		);
	/** @param {ReturnType<typeof plansOf>} plans @param {number} f @param {Model} shown @param {Air} air */
	const at = (plans, f, shown, air) => {
		/** @type {Sheet | null} */
		let best = null;
		const room = {
			head: lite ? 10 * f : 60 + air.top,
			foot: foot * f + (lite ? 6 : 12),
			low: foot * f < (lite ? 52 : 36)
		};
		for (const plan of plans) {
			const s = lay(shown, plan, width * f, height * f, f, room, air);
			if (s && (!best || s.holes < best.holes || (s.holes === best.holes && s.free < best.free)))
				best = s;
		}
		return best;
	};
	/** @param {number} detail @param {number} limit La plus petite taille de nom acceptée, en pixels. */
	const fit = (detail, limit, shown = model, air = TIGHT, deep = Infinity) => {
		const plans = plansOf(detail).filter((p) => p.deep <= deep);
		let lo = F_MIN;
		let hi = Math.min(F_MAX, NAME / limit);
		let best = at(plans, hi, shown, air);
		if (!best) return null;
		for (let i = 0; i < 9; i += 1) {
			const f = (lo + hi) / 2;
			const s = at(plans, f, shown, air);
			if (s) {
				best = s;
				hi = f;
			} else lo = f;
		}
		// 3 % de texte en moins, si cela évite des cases vides.
		const calm = best.holes ? at(plans, Math.min(hi * 1.03, NAME / limit), shown, air) : null;
		return { detail, sheet: calm && calm.holes < best.holes ? calm : best };
	};
	/** Rien ne tient à la bonne taille : les cases seules, ou le plan simplifié s'il écrit plus gros. */
	const small = () => {
		const plan = fit(0, NAME / F_MAX, compact(model));
		for (const [told, limit] of /** @type {const} */ ([
			[true, NAME / NAME_PX],
			[false, plan?.sheet.f ?? F_MAX]
		]))
			for (let f = 1; f <= limit; f *= 1.03) {
				const room = { head: 8 * f, foot: foot * f + 4 };
				const s = chips(model, width * f, height * f, f, room, told);
				if (s) return { detail: 0, sheet: s };
			}
		return plan;
	};
	/** Le plein écran préfère de l'air entre les liens à un texte plus gros, tant que les noms restent lisibles. */
	const airy = () => {
		const limit = Math.max(SMALL_NAME_PX, Math.min(1.5, width / 1951) * AIRY_NAME_PX);
		// Un réseau local très peuplé nomme moins d'appareils avant de rapetisser tout le plan. Des invités sur une seule
		// rangée se joignent tout droit ; sur plusieurs, leurs liens se faufilent.
		for (const names of [4, 2])
			for (const deep of [1, Infinity])
				for (const a of [1, 0.75, 0.5, 0.25, 0]) {
					const made = fit(3, limit, model, airOf(a, 1, names), deep);
					if (made) return made;
				}
		// Trop de machines ou un petit écran : le texte cède d'abord, puis les couloirs.
		for (const k of [1, 0.85, 0.7]) {
			const made = fit(3, SMALL_NAME_PX, model, airOf(0, k));
			if (made) return made;
		}
		return fit(3, NAME / F_MAX, model, airOf(0, 0.7)) ?? fit(3, NAME / F_MAX);
	};
	const found = lite
		? (fit(3, LITE_NAME_PX) ??
			fit(2, LITE_NAME_PX) ??
			fit(1, NAME_PX) ??
			fit(0, NAME_PX) ??
			fit(0, NAME_PX, compact(model)) ??
			small())
		: airy();
	if (!found) return null;
	const { sheet: s, detail } = found;
	growLogos(s.tiles);
	const footY = s.height - (foot * s.f) / 2 - 4;
	const hasSpeed = s.links.some((l) => Boolean(l.mbps));
	const footText = footOf(model, lite, s.width - tools * s.f - M * 2, hasSpeed);
	const last = footText.at(-1);
	return {
		...s,
		joints: jointsOf(s.links),
		detail,
		lite,
		model,
		/** La taille d'un nom à l'écran, sans zoom. */
		namePx: NAME / s.f,
		/** Entre quelles hauteurs passent les pistes d'une machine isolée. */
		top: lite ? 4 : 54,
		bottom: s.height - foot * s.f - (lite ? 2 : 10),
		footY,
		footText,
		/** Le titre avec l'état du système, et la légende : ni lien ni pastille dessus. @type {(Box & { id: string })[]} */
		signs: [
			...(lite ? [] : [{ id: 'title', x: M, y: 18, w: s.width - M * 2, h: 32 }]),
			...(last
				? [{ id: 'legend', x: M, y: footY - 9, w: last.x + last.mark + wOf(last.text) - M, h: 18 }]
				: [])
		]
	};
}
/** @typedef {NonNullable<ReturnType<typeof layoutPlan>>} Plan */

/**
 * Le pied : la légende en plein écran ; sur la carte, l'état, puis ce que dit l'épaisseur d'un lien si une vitesse est lue.
 * Seulement ce qui tient.
 * @param {Model} model @param {boolean} lite @param {number} w @param {boolean} hasSpeed
 */
function footOf({ stats }, lite, w, hasSpeed) {
	const { down } = stats;
	const hosts = t({ one: '{n} hôte', other: '{n} hôtes' }, { n: stats.hosts });
	const count = t({ one: '{n} hors ligne', other: '{n} hors ligne' }, { n: down.length });
	/** @typedef {{ text: string, color: string, dot?: string, dash?: string, wedge?: boolean }} Sign */
	/** @param {string} text @returns {Sign} */
	const cable = (text) => ({ text, color: INK, wedge: true });
	const long = cable(t('Épaisseur : vitesse du câble (fin : non lue)'));
	const short = cable(t('Épaisseur : vitesse'));
	/** @param {string} text @returns {Sign} */
	const fallen = (text) => ({ text, color: RED_TEXT, dot: 'down' });
	/** @param {string} text @returns {Sign} */
	const calm = (text) => ({ text, color: INK });
	/** @type {Sign[]} */
	const states = [
		{ text: t('En ligne'), color: INK, dot: 'up' },
		{ text: t('Hors ligne'), color: INK, dot: 'down' }
	];
	/** @type {Sign[]} */
	const families = [
		{ text: t('Bordure / WAN'), color: D4 },
		{ text: t('Réseau / Proxy / DNS'), color: SECC },
		{ text: t('Hyperviseurs / VMs'), color: ACC },
		{ text: t('Tunnel'), color: SECC, dash: TUNNEL_DASH },
		{ text: t('Partages montés'), color: D3, dash: SHARE_DASH }
	];
	const names = down.map((n) => n.name).join(', ');
	const named = fallen(t('{n} hors ligne : {names}', { n: down.length, names }));
	const both = calm(`${hosts} · ${guestCount(stats.guests)}`);
	/** @type {Sign[][]} */
	const choices = !lite
		? hasSpeed
			? [
					[...families, ...states, long],
					[...families, ...states, short],
					[...states, long],
					[short]
				]
			: [[...families, ...states], [...states]]
		: down.length
			? hasSpeed
				? [[named, long], [named, short], [named], [fallen(count), short], [fallen(count)]]
				: [[named], [fallen(count)]]
			: hasSpeed
				? [[both, long], [both, short], [calm(hosts), short], [both], [calm(hosts)]]
				: [[both], [calm(hosts)]];
	for (const list of choices) {
		let x = M;
		const placed = list.map((item) => {
			const mark = item.dot ? 20 : lite && !item.wedge ? 0 : 36;
			const at = { ...item, x, mark };
			x += mark + wOf(item.text) + 26;
			return at;
		});
		if (x - 26 <= w) return placed;
	}
	return [];
}
