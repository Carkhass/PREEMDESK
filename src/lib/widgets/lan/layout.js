/**
 * Le dessin de la scène du réseau, en fonctions pures : à gauche le câble en circuit imprimé (la box en puce, un fil par
 * port, chaque switch SNMP dessiné comme sur sa carte avec un fil par port), à droite une constellation par borne
 * Wi-Fi (la distance au centre dit le signal, l'arc la classe). Tout se place dans un repère fixe ; la carte le met à
 * l'échelle de sa place.
 */
import { locale, t } from '#lib/i18n/t.js';
import { DEVICE_KINDS } from '#lib/providers/devices.js';

/** Les classes : palette contrastée (>= 5:1 sur le fond sombre) et distincte des états et liaisons Wi-Fi. */
export const KIND_COLORS = /** @type {Record<string, string>} */ ({
	phone: '#ff5fa0',
	computer: '#c9a5ef',
	server: '#d8c88c',
	tv: '#3d7eff',
	console: '#ffb0a0',
	home: '#809126',
	network: '#e2e2e2',
	other: '#8a8a8a'
});
export const KIND_NAMES = /** @type {Record<string, () => string>} */ ({
	phone: () => t('Téléphones'),
	computer: () => t('Ordinateurs'),
	server: () => t('Serveurs'),
	tv: () => t('Télés et médias'),
	console: () => t('Consoles'),
	home: () => t('Maison'),
	network: () => t('Réseau'),
	other: () => t('Autres')
});
/** Formes courtes des classes quand la place manque à côté d'un arc Wi-Fi. */
export const KIND_SHORT = /** @type {Record<string, () => string>} */ ({
	phone: () => t('Tél.'),
	computer: () => t('Ordi'),
	server: () => t('Srv'),
	tv: () => t('Télés'),
	console: () => t('Cons.'),
	home: () => t('Mais.'),
	network: () => t('Rés.'),
	other: () => t('Aut.')
});
export { DEVICE_KINDS };

/** La couleur d'une vitesse, celle des prises de la carte SWITCH. @param {number} mbps */
export const speedColor = (mbps) =>
	mbps >= 10000
		? 'var(--sec)'
		: mbps >= 2500
			? '#9a6cff'
			: mbps >= 1000
				? 'var(--color-green)'
				: mbps > 0
					? '#62a8d8'
					: '#4b4b58';
/** La vitesse en mots courts. @param {number} mbps */
export const speedText = (mbps) =>
	mbps >= 1000
		? `${locale().startsWith('fr') ? String(mbps / 1000).replace('.', ',') : String(mbps / 1000)}G`
		: mbps > 0
			? `${mbps}M`
			: '';

/** Le Wi-Fi, ses liens et ses étoiles : la couleur secondaire du thème. */
const WAVE = 'var(--sec)';
/** Au-delà de ces débits (octets/s), un fil s'anime, plus vite, et l'appareil s'affiche avec son débit. */
export const FLOW_MIN = 20_000;
const FLOW_FAST = 500_000;
const LOUD_MIN = 100_000;

/** Le routeur, dessiné en relief : sa face gauche porte les ports, sa pointe du bas mène aux switchs. */
/** Le routeur se dessine dans un repère de 120 × 110, agrandi de `ROUTER_S`. */
const ROUTER_S = 0.85;
/** Le routeur posé à `x`, son centre, et Internet en globe au-dessus. @param {number} x */
const routerAt = (x) => ({
	CHIP: { x, y: 100, w: 120 * ROUTER_S, h: 110 * ROUTER_S },
	CHIP_CX: x + 64 * ROUTER_S,
	GLOBE: { x: x + 60 * ROUTER_S, y: 34, r: 24 }
});
const PAD_X = 24;
/** L'écart entre deux appareils dépliés ou rangés l'un sous l'autre. */
const CHILD_STEP = 32;
/** La place qu'ajoute, sous un switch, un plot déplié : les noms de ses appareils. */
const UNFOLD_W = 90;
/** L'écart entre deux ports de la box, rangés sous elle : la place d'un nom. */
const BOX_STEP = 130;
const PORT_W = 42;
const PAD_STEP = 110;
/** La largeur d'une colonne d'appareils sans port vu : le nom, puis le débit. */
const LOOSE_W = 210;
const R_OFF = 125;
const R_ARC = 136;
/** La place d'une étoile : ses arcs et les noms de ses points. */
const STAR_R = 150;
/** Le rayon d'un signal : de −45 dBm (au centre) à −85 dBm (au bord). @param {number | null} dbm */
export const radiusOf = (dbm) =>
	dbm === null ? R_OFF : 40 + Math.min(1, Math.max(0, (-45 - dbm) / 40)) * 75;

/**
 * Le cadrage de la scène dans sa carte : son échelle, et son décalage depuis le centre. `reserve`, la largeur que la
 * fiche prend à droite : la scène glisse à gauche dans l'espace libre, et ne rapetisse que si elle n'y tient pas.
 * @param {{ width: number, height: number }} scene
 * @param {{ width: number, height: number }} stage
 * @param {number} [reserve]
 */
export function frameScene(scene, stage, reserve = 0) {
	const free = stage.width - reserve;
	const scale = Math.min(2, free / scene.width, stage.height / scene.height);
	return { scale, x: Math.min(0, free - (stage.width + scene.width * scale) / 2) };
}

/** @param {number} v */
const f1 = (v) => Math.round(v * 10) / 10;
/** @param {{ x: number, y: number }} c @param {number} angle @param {number} r */
const at = (c, angle, r) => [
	f1(c.x + r * Math.cos((angle * Math.PI) / 180)),
	f1(c.y + r * Math.sin((angle * Math.PI) / 180))
];
/** Un arc de cercle, en degrés, dans le sens des aiguilles. */
const arcPath = (
	/** @type {{ x: number, y: number }} */ c,
	/** @type {number} */ a0,
	/** @type {number} */ a1,
	/** @type {number} */ r
) => {
	const p = at(c, a0, r);
	const q = at(c, a1, r);
	return `M${p.join(',')} A${f1(r)},${f1(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${q.join(',')}`;
};

/**
 * Une piste de circuit : un droit, un coude à 45°, un droit. `dir` 'h' part à l'horizontale, 'v' à la verticale ;
 * `lead`, la longueur du premier droit (par défaut, les deux droits se partagent le reste).
 * @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2
 * @param {'h' | 'v'} dir @param {number} [lead]
 */
export function trace(x1, y1, x2, y2, dir, lead) {
	const h = dir === 'h';
	const along = h ? x2 - x1 : y2 - y1;
	const across = h ? y2 - y1 : x2 - x1;
	const s = Math.sign(along) || 1;
	const d = Math.abs(across);
	const first = lead ?? Math.max(0, (Math.abs(along) - d) / 2);
	/** @param {number} a @param {number} c */
	const pt = (a, c) => (h ? [x1 + s * a, y1 + c] : [x1 + c, y1 + s * a]);
	return `M${[[x1, y1], pt(first, 0), pt(first + d, across), [x2, y2]].map((p) => p.map(f1).join(',')).join(' L')}`;
}

/** Un bus sous un switch : du port, on descend, on file à son niveau, on redescend vers l'appareil (coins à 45°). */
const bus = (
	/** @type {number} */ x1,
	/** @type {number} */ y1,
	/** @type {number} */ x2,
	/** @type {number} */ y2,
	/** @type {number} */ level
) => {
	if (x1 === x2) return `M${x1},${y1} L${x2},${y2}`;
	const c = Math.min(6, Math.abs(x2 - x1) / 2);
	const s = Math.sign(x2 - x1);
	return `M${x1},${y1} L${x1},${f1(level - c)} L${f1(x1 + s * c)},${level} L${f1(x2 - s * c)},${level} L${x2},${f1(level + c)} L${x2},${y2}`;
};

/** Les angles libres d'une étoile, entre les vides que laissent ses liaisons (fusionnés s'ils se recouvrent). */
const freeRanges = (/** @type {[number, number][]} */ gaps) => {
	if (!gaps.length) return [[0, 360]];
	/** @type {[number, number][]} */
	const raw = [];
	for (const [c, w] of gaps) {
		const a = (((c - w) % 360) + 360) % 360;
		const b = a + Math.min(359, 2 * w);
		if (b <= 360) raw.push([a, b]);
		else {
			raw.push([a, 360]);
			raw.push([0, b - 360]);
		}
	}
	raw.sort((a, b) => a[0] - b[0]);
	/** @type {[number, number][]} */
	const merged = [];
	for (const [a, b] of raw) {
		const last = merged.at(-1);
		if (last && a <= last[1]) last[1] = Math.max(last[1], b);
		else merged.push([a, b]);
	}
	/** @type {[number, number][]} */
	const free = [];
	for (let i = 0; i < merged.length; i++) {
		const start = merged[i][1];
		const end = merged[(i + 1) % merged.length][0] + (i + 1 === merged.length ? 360 : 0);
		if (end - start > 1) free.push([start, end]);
	}
	return free.length ? free : [[0, 360]];
};

/** @param {number[]} a @param {number[]} b */
const rectsHit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** @param {number[]} r @param {number} cx @param {number} cy @param {number} rad */
const rectHitsCircle = ([x0, y0, x1, y1], cx, cy, rad) => {
	const dx = Math.max(x0 - cx, 0, cx - x1);
	const dy = Math.max(y0 - cy, 0, cy - y1);
	return dx * dx + dy * dy < rad * rad;
};

/** Intersection exacte segment / rectangle (Liang-Barsky). @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 @param {number[]} r */
const segHitsRect = (x1, y1, x2, y2, [rx0, ry0, rx1, ry1]) => {
	let t0 = 0;
	let t1 = 1;
	const dx = x2 - x1;
	const dy = y2 - y1;
	const clips = [
		[-dx, x1 - rx0],
		[dx, rx1 - x1],
		[-dy, y1 - ry0],
		[dy, ry1 - y1]
	];
	for (const [p, q] of clips) {
		if (p === 0) {
			if (q < 0) return false;
		} else {
			const r = q / p;
			if (p < 0) {
				if (r > t1) return false;
				if (r > t0) t0 = r;
			} else {
				if (r < t0) return false;
				if (r < t1) t1 = r;
			}
		}
	}
	return t0 <= t1;
};

/**
 * @typedef {{ wifi: boolean, wired: boolean, offline: boolean, off: Record<string, boolean>, open: Record<string, boolean> }} Filters
 * @typedef {ReturnType<typeof import('#lib/providers/lan.js').lanScene>} Scene
 */

/**
 * @param {Scene} scene
 * @param {Filters} filters
 * @param {{ limit: number, picked: string | null, unfolded?: Record<string, boolean>, open?: boolean, roomy?: boolean, aspect?: number, viewScale?: number, allNodeLabels?: boolean }} view
 *   `unfolded`, les plots partagés ouverts ou fermés à la main ; `open`, l'état des autres ; `roomy`, plus de noms affichés ; `aspect`, largeur / hauteur
 *   de la carte, que les étoiles agrandies ne dépassent pas ; `viewScale`, échelle d'affichage pour garder les étiquettes d'arcs >= 11 px ; `allNodeLabels`, vrai pour l'export SVG.
 */
export function layoutScene(
	scene,
	filters,
	{
		limit,
		picked,
		unfolded = {},
		open = false,
		roomy = false,
		aspect = 0,
		viewScale = 1,
		allNodeLabels = false
	}
) {
	const devices = scene.devices ?? [];
	const byId = new Map(devices.map((device) => [device.id, device]));
	const wired = (/** @type {any} */ d) => d.link !== 'wifi';
	const visible = (/** @type {any} */ d) =>
		Boolean(d) &&
		(wired(d) ? filters.wired : filters.wifi) &&
		(d.online || filters.offline) &&
		!filters.off[d.kind];
	const traffic = (/** @type {any} */ d) => (d?.down ?? 0) + (d?.up ?? 0);
	const shown = devices.filter(visible);
	const isOpen = (/** @type {string} */ id) => unfolded[id] ?? open;

	// La rangée des ports de la box, avant de la poser : un plot par port, ses appareils dépliés dessous, et la colonne
	// des appareils sans port vu au bout. La box se place juste après, plus loin quand un plot se déplie.
	const boxPorts = scene.box?.ports ?? [];
	const switchPorts = boxPorts.filter((port) => port.kind === 'switch');
	const side = boxPorts
		.map((port) => {
			const id = `box:${port.label}`;
			if (port.kind === 'device') {
				const d = byId.get(/** @type {string} */ (port.device));
				return visible(d) ? { port, id, d, behind: [], opened: false } : null;
			}
			if (port.kind !== 'hub' || !filters.wired) return null;
			const behind = port.behind.filter((/** @type {string} */ k) => visible(byId.get(k)));
			return { port, id, d: null, behind, opened: behind.length > 0 && isOpen(id) };
		})
		.filter((entry) => entry !== null);
	const loose = shown.filter((d) => wired(d) && d.online && d.place?.type === 'unknown');
	let nextX = 70;
	const slotX = side.map((entry) => {
		const x = nextX;
		nextX += BOX_STEP + (entry.opened ? UNFOLD_W : 0);
		return x;
	});
	const slotsEnd = Math.max(0, ...side.map((entry, i) => slotX[i] + (entry.opened ? 180 : 65)));
	const looseX = slotsEnd + 20;
	// Les sans-port s'équilibrent en colonnes compactes au lieu de s'étirer en ruban plat.
	const looseRows = Math.max(
		4,
		Math.ceil(Math.sqrt(loose.length * 1.6)),
		...side.map((entry) => (entry.opened ? entry.behind.length : 0))
	);
	const looseCols = Math.ceil(loose.length / looseRows);
	const rowEnd = loose.length ? looseX + looseCols * LOOSE_W - 20 : slotsEnd;
	const { CHIP, CHIP_CX, GLOBE } = routerAt(Math.max(260, rowEnd + 40 + side.length * 8));

	/** @type {any[]} */ const traces = [];
	/** @type {any[]} */ const flows = [];
	/** @type {any[]} */ const labels = [];
	/** @type {any[]} */ const pads = [];
	/** @type {any[]} */ const strips = [];
	let bottom = CHIP.y + CHIP.h;
	let right = GLOBE.x + 290;
	/** Ce que le câble occupe, pour poser les étoiles Wi-Fi au plus près sans rien couvrir. @type {number[][]} */
	const blocks = [
		// Le routeur, avec la place des noms des points Wi-Fi qui viendraient s'en approcher.
		[CHIP.x - 6, GLOBE.y - GLOBE.r, CHIP.x + CHIP.w + 90, CHIP.y + CHIP.h + 6],
		[GLOBE.x + GLOBE.r, 14, GLOBE.x + 290, 56]
	];

	/**
	 * Un fil, sous un nom stable : il glisse vers sa nouvelle place quand la scène bouge.
	 * @param {string} id @param {string} d @param {string} color @param {number} flow
	 * @param {{ ex?: number, ey?: number, dash?: string | null }} [end]
	 */
	const wire = (id, d, color, flow, end = {}) => {
		traces.push({ id, d, color, ex: end.ex ?? null, ey: end.ey ?? null, dash: end.dash ?? null });
		if (flow >= FLOW_MIN)
			flows.push({ id, d, color, fast: flow >= FLOW_FAST, wave: Boolean(end.dash) });
	};
	/** La largeur où passe à la ligne le nom d'un plot de rangée : l'écart avec son voisin, moins une marge. */
	let wrap = BOX_STEP - 12;
	/** Un plot du câble : un appareil, ou plusieurs derrière un même port. */
	const pad = (/** @type {any} */ p) => {
		pads.push({ ...p, wrap, picked: picked === p.id });
		const rightEdge = p.side === 'below' ? p.x + 50 : p.x + wrap + 66;
		blocks.push(
			p.side === 'below'
				? [p.x - 50, p.y - 12, p.x + 50, p.y + 40]
				: p.side === 'right'
					? [p.x - 12, p.y - 12, rightEdge, p.y + 12]
					: [p.x - 12, p.y - 22, rightEdge, p.y + 12]
		);
		bottom = Math.max(bottom, p.y + (p.side === 'below' ? 40 : 14));
		right = Math.max(right, p.side === 'below' ? p.x + 60 : rightEdge + 12);
	};
	const devicePad = (
		/** @type {any} */ d,
		/** @type {number} */ x,
		/** @type {number} */ y,
		/** @type {'above' | 'below' | 'right'} */ side,
		/** @type {number | null} */ k = null
	) =>
		pad({
			id: d.id,
			x,
			y,
			side,
			k,
			kind: 'device',
			name: d.name,
			deviceKind: d.kind,
			online: d.online,
			rate: d.online && (d.down !== null || d.up !== null) ? traffic(d) : null,
			lively: traffic(d) >= FLOW_MIN
		});
	const hubPad = (
		/** @type {string} */ id,
		/** @type {string[]} */ behind,
		/** @type {number} */ count,
		/** @type {number} */ x,
		/** @type {number} */ y,
		/** @type {'above' | 'below' | 'right'} */ side,
		/** @type {number | null} */ rate
	) =>
		pad({
			id,
			x,
			y,
			side,
			kind: 'hub',
			count: Math.max(count, behind.length),
			behind,
			rate,
			open: behind.length > 0 && isOpen(id),
			lively: (rate ?? 0) >= FLOW_MIN
		});
	/**
	 * Les appareils d'un plot déplié, l'un sous l'autre, le long d'un fil qui part de lui. Rend la hauteur prise.
	 * `k` donne à chacun son rang : le fil se trace, puis les appareils paraissent l'un après l'autre.
	 * @param {string} hub @param {string} color @param {string[]} ids @param {number} fromX @param {number} fromY
	 * @param {number} spineX @param {number} startY
	 */
	const unfold = (hub, color, ids, fromX, fromY, spineX, startY) => {
		ids.forEach((id, k) => {
			const cy = startY + k * CHILD_STEP;
			traces.push({
				id: `child:${hub}:${id}`,
				d: `M${fromX},${fromY} L${spineX},${fromY} L${spineX},${cy} L${spineX + 18},${cy}`,
				color,
				ex: null,
				ey: null,
				dash: null,
				faint: true,
				k
			});
			devicePad(byId.get(id), spineX + 26, cy, 'right', k);
		});
		return ids.length * CHILD_STEP;
	};

	// La box : Internet au-dessus, ses ports en rangée sous elle et à sa gauche, son Wi-Fi à droite, ses switchs dessous.
	const internetFlow = (scene.internet?.down ?? 0) + (scene.internet?.up ?? 0);
	if (scene.internet)
		wire(
			'internet',
			`M${GLOBE.x},${GLOBE.y + GLOBE.r + 4} L${GLOBE.x},${CHIP.y + 28 * ROUTER_S}`,
			'var(--acc)',
			internetFlow
		);
	/** Les prises allumées sur la face du routeur, dans son repère. @type {{ y: number, color: string }[]} */
	const leds = [];
	const n = side.length;
	// Les fils partent de la face gauche, tournent, descendent à leur niveau et filent vers leur plot. Le port le plus
	// haut tourne le plus loin, descend le moins bas et va au plot le plus à gauche : aucun fil n'en croise un autre.
	const padY = CHIP.y + CHIP.h + 34 + n * 12;
	side.forEach((entry, i) => {
		const { port } = entry;
		const pin = CHIP.y + (n <= 4 ? 36 + i * 12 : 33 + (i * 42) / Math.max(1, n - 1)) * ROUTER_S;
		const turn = CHIP.x - 14 - (n - 1 - i) * 8;
		const level = CHIP.y + CHIP.h + 18 + i * 12;
		const x = slotX[i];
		const route = `M${CHIP.x},${f1(pin)} L${turn},${f1(pin)} L${turn},${level - 6} L${turn - 6},${level} L${x + 6},${level} L${x},${level + 6} L${x},${padY}`;
		const color = speedColor(port.speed);
		const flow = (port.down ?? 0) + (port.up ?? 0);
		leds.push({ y: (pin - CHIP.y) / ROUTER_S, color });
		wire(entry.id, route, color, flow, { ex: x, ey: padY });
		if (entry.d) devicePad(entry.d, x, padY, 'below');
		else {
			hubPad(entry.id, entry.behind, port.count, x, padY, 'below', flow);
			if (entry.opened) unfold(entry.id, color, entry.behind, x - 11, padY, x - 40, padY + 62);
		}
	});
	// Câblés et en ligne, mais vus sur aucun port : une colonne au bout de la rangée, sans fil, sous le dernier
	// niveau des fils qui la traversent pour gagner leur plot.
	if (loose.length) {
		const savedLooseWrap = wrap;
		wrap = LOOSE_W - 70;
		strips.push({ label: 'loose', x: looseX - 10, y: padY - 14 });
		loose.forEach((d, i) =>
			devicePad(
				d,
				looseX + Math.floor(i / looseRows) * LOOSE_W,
				padY + 16 + (i % looseRows) * CHILD_STEP,
				'right'
			)
		);
		wrap = savedLooseWrap;
	}
	wrap = PAD_STEP - 12;

	// Les switchs SNMP, l'un sous l'autre : un fil par port, vers l'appareil vu derrière.
	/** @type {any[]} */
	const switches = [];
	let top = Math.max(272, bottom + 40);
	/** Le bord droit des switchs déjà posés : le fil d'un switch plus bas passe à sa droite. */
	let shelf = -Infinity;
	for (const [k, sw] of (scene.switches ?? []).entries()) {
		const many = sw.ports.length > 12;
		const ports = sw.ports.filter(
			(p) => !many || p.uplink || p.speed > 0 || p.device || p.behind.length
		);
		const fed = ports.filter((p) => {
			if (p.uplink) return false;
			if (p.device) return visible(byId.get(p.device));
			return filters.wired && p.behind.length > 0;
		});
		const facade = ports.map((port, i) => {
			const x = 22 + i * PORT_W;
			const color = speedColor(port.speed);
			const id = port.device ?? `switch:${sw.id}:${port.name}`;
			return {
				id,
				name: port.name,
				x,
				color,
				speed: port.speed,
				sfp: port.sfp,
				live: port.speed > 0,
				poe: port.poe,
				uplink: port.uplink,
				load:
					port.speed > 0
						? Math.min(
								100,
								Math.max(6, (((port.down ?? 0) + (port.up ?? 0)) * 8 * 100) / (port.speed * 1e6))
							)
						: 0,
				picked: picked === id
			};
		});
		let swBottom = top + 90;
		let swRight = Math.max(120, ports.length * PORT_W + 16);
		// Au-delà de 8 ports alimentés, ranger les appareils en colonnes verticales sous la façade évite d'étirer la
		// scène sur 2000+ px et garde les noms lisibles.
		if (fed.length > 8) {
			const cols = Math.min(4, Math.max(2, Math.ceil(fed.length / 6)));
			const perCol = Math.ceil(fed.length / cols);
			const startY = top + 84 + fed.length * 6 + 18;
			let colX = 24;
			const savedWrap = wrap;
			wrap = 112;
			for (let c = 0; c < cols; c++) {
				const slice = fed.slice(c * perCol, (c + 1) * perCol);
				if (!slice.length) continue;
				const railStep = 6;
				const padX = colX + slice.length * railStep + 14;
				let curY = startY;
				let hasOpened = false;
				slice.forEach((port, r) => {
					const slot = c * perCol + r;
					const x = facade[ports.indexOf(port)].x + 19;
					const id = `switch:${sw.id}:${port.name}`;
					const behind = port.behind.filter((/** @type {string} */ bid) => visible(byId.get(bid)));
					const opened = !port.device && filters.wired && behind.length > 0 && isOpen(id);
					if (opened) hasOpened = true;
					const color = speedColor(port.speed);
					const flow = (port.down ?? 0) + (port.up ?? 0);
					const railX = colX + (slice.length - 1 - r) * railStep;
					const level = top + 82 + (fed.length - 1 - slot) * 6;
					const cy = curY;
					const turn = Math.min(5, Math.abs(railX - x) / 2);
					const s = Math.sign(railX - x);
					const path =
						x === railX
							? `M${x},${top + 70} L${railX},${cy - 5} L${railX + 5},${cy} L${padX},${cy}`
							: `M${x},${top + 70} L${x},${f1(level - turn)} L${f1(x + s * turn)},${level} L${f1(railX - s * turn)},${level} L${railX},${f1(level + turn)} L${railX},${cy - 5} L${railX + 5},${cy} L${padX},${cy}`;
					wire(id, path, color, flow, { ex: padX, ey: cy });
					if (port.device) {
						devicePad(byId.get(port.device), padX, cy, 'right');
						curY += CHILD_STEP;
					} else {
						hubPad(id, behind, port.count, padX, cy, 'right', flow);
						curY += CHILD_STEP;
						if (opened) {
							behind.forEach((/** @type {string} */ bid, bk) => {
								const childY = curY;
								traces.push({
									id: `child:${id}:${bid}`,
									d: `M${padX},${cy + 11} L${padX},${childY} L${padX + 18},${childY}`,
									color,
									ex: null,
									ey: null,
									dash: null,
									faint: true,
									k: bk
								});
								devicePad(byId.get(bid), padX + 26, childY, 'right', bk);
								curY += CHILD_STEP;
							});
						}
					}
				});
				swBottom = Math.max(swBottom, curY + 8);
				const colEnd = padX + (hasOpened ? 26 : 0) + wrap + 68;
				swRight = Math.max(swRight, colEnd - 14);
				colX = colEnd + 16;
			}
			wrap = savedWrap;
		} else {
			const padY = top + 110 + fed.length * 12;
			let below = 0;
			// Un plot déplié élargit sa colonne, pour les noms de ses appareils.
			let nextX = 56;
			fed.forEach((port, slot) => {
				const x = facade[ports.indexOf(port)].x + 19;
				const padX = nextX;
				const id = `switch:${sw.id}:${port.name}`;
				const behind = port.behind.filter((/** @type {string} */ bid) => visible(byId.get(bid)));
				const opened = !port.device && filters.wired && behind.length > 0 && isOpen(id);
				nextX += PAD_STEP + (opened ? UNFOLD_W : 0);
				const color = speedColor(port.speed);
				const flow = (port.down ?? 0) + (port.up ?? 0);
				const path = bus(x, top + 70, padX, padY, top + 86 + (fed.length - 1 - slot) * 12);
				if (port.device) {
					const d = byId.get(port.device);
					if (!visible(d)) return;
					wire(id, path, color, flow, { ex: padX, ey: padY });
					devicePad(d, padX, padY, 'below');
				} else if (filters.wired) {
					wire(id, path, color, flow, { ex: padX, ey: padY });
					hubPad(id, behind, port.count, padX, padY, 'below', flow);
					if (opened)
						below = Math.max(
							below,
							unfold(id, color, behind, padX - 11, padY, padX - 40, padY + 62) + 12
						);
				}
			});
			swBottom = Math.max(swBottom, padY + 40 + below);
			swRight = Math.max(swRight, nextX - 41);
		}
		const width = swRight;
		right = Math.max(right, 14 + width);
		shelf = Math.max(shelf, 30 + width);
		const facadeWidth = Math.max(120, ports.length * PORT_W + 16);
		blocks.push([14, top, 14 + facadeWidth, top + 78]);
		// Le fil de la box descend vers la prise qui remonte vers elle.
		const uplink = facade.find((p) => p.uplink);
		const boxPort = switchPorts.find((p) => p.switch === sw.id);
		if (boxPort) {
			const toX = uplink ? uplink.x + 19 : 22 + 19;
			const [sx, sy, level] = [
				CHIP_CX + k * 14,
				CHIP.y + CHIP.h - k * 7,
				top - 12 - Math.min(k, 2) * 8
			];
			// Sous le premier switch, le fil d'un autre ne descend pas à travers ses appareils : il file d'abord vers un
			// couloir à leur droite (le suivant plus à droite et plus haut, sans croiser le précédent).
			const lane = k > 0 ? Math.max(sx + 12, shelf + k * 8) : sx;
			const jog = CHIP.y + CHIP.h + 40 - k * 8;
			if (lane !== sx) {
				blocks.push([Math.min(sx, lane) - 4, jog - 4, Math.max(sx, lane) + 4, jog + 4]);
				blocks.push([lane - 4, jog, lane + 4, level]);
				right = Math.max(right, lane + 10);
			}
			wire(
				`uplink:${sw.id}`,
				lane === sx
					? bus(sx, sy, toX, top + 24, level)
					: `M${sx},${sy} L${sx},${jog - 6} L${sx + 6},${jog} L${lane - 6},${jog} L${lane},${jog + 6} L${lane},${level - 6} L${lane - 6},${level} L${toX + 6},${level} L${toX},${level + 6} L${toX},${top + 24}`,
				speedColor(boxPort.speed),
				(boxPort.down ?? 0) + (boxPort.up ?? 0)
			);
		}
		switches.push({
			id: sw.id,
			name: sw.name,
			model: sw.model,
			top,
			width: facadeWidth,
			ports: facade,
			boxPort: sw.boxPort,
			picked: picked === `switch:${sw.id}`
		});
		top = swBottom + 36 + Math.min(k + 1, 2) * 8;
		bottom = Math.max(bottom, swBottom);
	}

	// Les étoiles Wi-Fi, en colonne à droite, au plus près du câble sans en couvrir un morceau. Celle qu'on a choisie
	// (ou celle de l'appareil choisi) grandit, les autres rapetissent. Masquées quand le filtre WI-FI est coupé.
	const list = filters.wifi ? (scene.stars ?? []) : [];
	const chosen = picked?.startsWith('star:')
		? picked.slice(5)
		: picked?.startsWith('group:')
			? picked.split(':')[1]
			: (byId.get(picked ?? '')?.star ?? null);
	const focus = list.some((star) => star.id === chosen) ? chosen : null;
	const wiredH = bottom + 40;
	/** Les étoiles à l'échelle `k` : la choisie à `k`, les autres à 0,55 k. @param {number} k */
	const place = (k) => {
		const sizes = list.map((star) => (focus && star.id !== focus ? 0.55 * k : k));
		/** @param {number} x @param {number} y @param {number} r */
		const clear = (x, y, r) =>
			blocks.every(([x0, y0, x1, y1]) => {
				const dx = Math.max(x0 - x, 0, x - x1);
				const dy = Math.max(y0 - y, 0, y - y1);
				return dx * dx + dy * dy >= r * r;
			});
		const total = sizes.reduce((s, z) => s + 2 * STAR_R * z + 30, 0);
		let y = Math.max(20, (wiredH - total) / 2) + 15;
		const ys = sizes.map((z) => {
			const at = y + STAR_R * z;
			y += 2 * STAR_R * z + 30;
			return at;
		});
		let x = CHIP.x + CHIP.w + STAR_R * Math.max(...sizes, 0);
		while (!ys.every((cy, i) => clear(x, cy, STAR_R * sizes[i]))) x += 10;
		return list.map((star, i) => ({ ...star, x, y: ys[i], sz: sizes[i] }));
	};
	/** @param {ReturnType<typeof place>} st */
	const dims = (st) => [
		Math.max(right + 40, ...st.map((s) => s.x + 210 * s.sz)),
		Math.max(bottom + 40, ...st.map((s) => s.y + 170 * s.sz))
	];
	// La plus grande échelle (de ×1,6 à ×0,7) qui ne rend la scène ni plus haute que le câble, ni plus large que la carte
	// ne le permet à cette hauteur.
	let stars = place(0.7);
	for (let k = 1.6; k > 0.701; k -= 0.05) {
		const st = place(k);
		const [w, h] = dims(st);
		if (h <= wiredH + 1 && (!aspect || w <= aspect * h)) {
			stars = st;
			break;
		}
	}
	const boxStar = stars.find((star) => star.kind === 'box');
	/** @type {Map<string, [number, number][]>} */
	const gaps = new Map(stars.map((star) => [star.id, []]));
	/** @param {{ x: number, y: number }} from @param {{ x: number, y: number }} to */
	const angle = (from, to) => (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
	const radioY = CHIP.y + 55 * ROUTER_S;
	if (boxStar) {
		const radio = trace(CHIP.x + CHIP.w + 6, radioY, boxStar.x, boxStar.y, 'h');
		wire('radio', radio, WAVE, 0, { dash: '3 4' });
		flows.push({ id: 'radio', d: radio, color: WAVE, fast: false, wave: true });
		// Le tracé horizontal arrive sur la borne par la gauche (180°).
		gaps.get(boxStar.id)?.push([180, 18]);
	}
	let relayRight = 0;
	stars
		.filter((s) => s.kind === 'repeater')
		.forEach((star, ri) => {
			const from = boxStar ?? { x: CHIP.x + CHIP.w, y: radioY };
			const wiredLink = Boolean(star.link?.wired);
			// Premier répéteur en ligne directe ; les suivants contournent par la droite sans traverser les précédents.
			let path;
			let lx;
			let ly;
			if (ri === 0 || !boxStar) {
				path = `M${from.x},${from.y} L${star.x},${star.y}`;
				lx = f1((from.x + star.x) / 2 + 14);
				ly = f1((from.y + star.y) / 2);
				if (boxStar) gaps.get(boxStar.id)?.push([angle(boxStar, star), 18]);
				gaps.get(star.id)?.push([angle(star, from), 18]);
			} else {
				const maxR = Math.max(...stars.map((s) => STAR_R * s.sz));
				const railX = f1(from.x + maxR + 26 + (ri - 1) * 16);
				relayRight = Math.max(relayRight, railX + 24);
				path = `M${from.x},${from.y} L${railX - 8},${from.y} L${railX},${from.y + 8} L${railX},${star.y - 8} L${railX - 8},${star.y} L${star.x},${star.y}`;
				lx = f1(railX + 8);
				ly = f1((from.y + star.y) / 2);
				gaps.get(boxStar.id)?.push([0, 18]);
				gaps.get(star.id)?.push([0, 18]);
			}
			// Un répéteur relié par câble garde un fil plein ; par le Wi-Fi, un pointillé.
			traces.push({
				id: `relay:${star.id}`,
				d: path,
				color: WAVE,
				ex: null,
				ey: null,
				dash: wiredLink ? null : '3 4',
				faint: !star.link
			});
			if (star.link)
				flows.push({ id: `relay:${star.id}`, d: path, color: WAVE, fast: false, wave: !wiredLink });
			if (star.link)
				labels.push({
					x: lx,
					y: ly,
					star: star.id,
					signal: star.link.signal,
					wired: wiredLink
				});
		});

	const wifiShown = shown.filter((d) => d.link === 'wifi');
	const loud = wifiShown
		.filter((d) => d.online && traffic(d) >= LOUD_MIN)
		.sort((a, b) => traffic(b) - traffic(a))
		.slice(0, roomy ? 5 : 2)
		.map((d) => d.id);
	/** @type {any[]} */ const rings = [];
	/** @type {any[]} */ const ringLabels = [];
	/** @type {any[]} */ const arcs = [];
	/** @type {any[]} */ const arcRequests = [];
	/** @type {any[]} */ const links = [];
	/** @type {any[]} */ const nodes = [];
	/** @type {Record<string, { star: string, kind: string, ids: string[] }>} */
	const groups = {};
	stars.forEach((star, si) => {
		const sz = star.sz;
		// Une étoile rapetissée replie ses classes plus tôt.
		const most = Math.max(2, Math.round(limit * Math.min(1, sz)));
		const ranges = freeRanges(/** @type {[number, number][]} */ (gaps.get(star.id)));
		const span = ranges.reduce((s, [a, b]) => s + b - a, 0);
		/** L'angle réel d'une position sur l'axe des angles libres. @param {number} v */
		const real = (v) => {
			for (const [a, b] of ranges) {
				if (v <= b - a) return a + v;
				v -= b - a;
			}
			return ranges[ranges.length - 1][1];
		};
		/** Les intervalles angulaires réels [a0, a1] d'une plage sur l'axe libre. @param {number} v0 @param {number} v1 */
		const segmentsOf = (v0, v1) => {
			/** @type {[number, number][]} */
			const out = [];
			let o = 0;
			for (const [a, b] of ranges) {
				const lo = Math.max(v0, o);
				const hi = Math.min(v1, o + b - a);
				if (hi - lo > 0.5) out.push([a + lo - o, a + hi - o]);
				o += b - a;
			}
			return out;
		};
		/** @param {number} v0 @param {number} v1 @param {number} r */
		const arcsOf = (v0, v1, r) => segmentsOf(v0, v1).map(([a0, a1]) => arcPath(star, a0, a1, r));
		for (const dbm of [-50, -65, -80]) {
			for (const d of arcsOf(0, span, sz * radiusOf(dbm))) rings.push({ d });
			if (si === 0) {
				const [x, y] = at(star, 41, sz * radiusOf(dbm));
				ringLabels.push({ x, y: f1(y - 2), text: String(dbm).replace('-', '−') });
			}
		}
		const mine = wifiShown.filter((d) => d.star === star.id);
		const classes = DEVICE_KINDS.map((kind) => {
			const items = mine.filter((d) => d.kind === kind);
			if (!items.length) return null;
			const key = `${star.id}:${kind}`;
			groups[key] = { star: star.id, kind, ids: items.map((d) => d.id) };
			const grouped = items.length > most && !filters.open[key];
			const live = items
				.filter((d) => d.online)
				.sort((a, b) => (b.signal ?? -99) - (a.signal ?? -99));
			const off = items.filter((d) => !d.online);
			const need = grouped ? 32 : Math.max(live.length * 10, off.length * 7) + 6;
			return { kind, key, items, grouped, live, off, need };
		}).filter((c) => c !== null);
		const total = classes.reduce((s, c) => s + c.need, 0);
		const scale = total ? span / total : 1;
		let v = 0;
		for (const c of classes) {
			const v0 = v;
			const v1 = v + c.need * scale;
			v = v1;
			const color = KIND_COLORS[c.kind];
			const segs = segmentsOf(v0 + 1.5, v1 - 1.5);
			for (const [a0, a1] of segs)
				arcs.push({ d: arcPath(star, a0, a1, sz * R_ARC), color, kind: c.kind, star: star.id });
			if (segs.length)
				arcRequests.push({
					id: `${star.id}:${c.kind}`,
					star,
					kind: c.kind,
					count: c.items.length,
					color,
					segs,
					spanDeg: segs.reduce((s, [a0, a1]) => s + (a1 - a0), 0)
				});
			if (c.grouped) {
				const r = c.live.length
					? c.live.reduce((s, d) => s + sz * radiusOf(d.signal), 0) / c.live.length
					: sz * R_OFF;
				const [x, y] = at(star, real((v0 + v1) / 2), r);
				const id = `group:${c.key}`;
				const flow = c.live.reduce((s, d) => s + traffic(d), 0);
				if (c.live.length) links.push({ id, x1: star.x, y1: star.y, x2: x, y2: y, w: 2.5, flow });
				nodes.push({
					id,
					x,
					y,
					group: true,
					kind: c.kind,
					count: c.items.length,
					online: c.live.length > 0,
					loud: false,
					picked: picked === id,
					side: ''
				});
				continue;
			}
			/** @param {any[]} list @param {(d: any) => number} rOf */
			const spread = (list, rOf) =>
				list.forEach((d, i) => {
					const [x, y] = at(star, real(v0 + ((i + 0.5) / list.length) * (v1 - v0)), rOf(d));
					if (d.online)
						links.push({
							id: d.id,
							x1: star.x,
							y1: star.y,
							x2: x,
							y2: y,
							w: 1 + Math.min(2, traffic(d) / 750_000),
							flow: traffic(d)
						});
					nodes.push({
						id: d.id,
						x,
						y,
						group: false,
						kind: d.kind,
						name: d.name,
						online: d.online,
						rate: loud.includes(d.id) ? traffic(d) : null,
						loud: loud.includes(d.id),
						picked: picked === d.id,
						side: x < star.x ? 'left' : 'right'
					});
				});
			spread(c.live, (d) => sz * radiusOf(d.signal));
			spread(c.off, () => sz * R_OFF);
		}
	});

	const [rawWidth, rawHeight] = dims(stars);
	let width = Math.max(rawWidth, relayRight);
	let height = rawHeight;

	// Étiquettes d'arcs Wi-Fi : type et nombre (ex. « ORDINATEURS · 8 ») placés à l'extérieur de chaque arc sans
	// jamais toucher un point, un lien, un fil, un repère dBm, une autre étiquette, une étoile ni sortir de la scène.
	const effScale = Math.max(0.35, Math.min(1, viewScale || 1));
	const labelSize = Math.max(12, Math.ceil(12 / effScale));
	const allowGrow = (viewScale || 1) >= 0.75;
	const maxWidth = width + (allowGrow ? 115 : 0);
	const maxHeight = height + (allowGrow ? 20 : 0);
	/** @type {number[][]} */
	const obsRects = [
		...blocks.map(([x0, y0, x1, y1]) => [x0 - 4, y0 - 4, x1 + 4, y1 + 4]),
		...strips.map((s) => [s.x - 4, s.y - 4, s.x + 98, s.y + 16]),
		...ringLabels.map((rl) => [rl.x - 22, rl.y - 14, rl.x + 22, rl.y + 6]),
		...labels.map((l) => [l.x - 6, l.y - 14, l.x + 90, l.y + 24]),
		...stars.map((s) => [s.x - 28, s.y - 28, s.x + 28, s.y + 28])
	];
	for (const n of nodes) {
		const rDot = n.group ? 18 : 10;
		obsRects.push([n.x - rDot, n.y - rDot, n.x + rDot, n.y + rDot]);
		if (n.group) {
			const w = (KIND_NAMES[n.kind]?.().length ?? 8) * 7.6 + 18;
			obsRects.push([n.x - w / 2, n.y + 15, n.x + w / 2, n.y + 38]);
		} else if (n.loud || allNodeLabels) {
			const text = String(n.name || KIND_NAMES[n.kind]?.() || '');
			const w = Math.max(text.length * 7.6, n.rate ? 58 : 0) + 18;
			const halfH = n.rate ? 17 : 11;
			obsRects.push(
				n.side === 'left'
					? [n.x - 10 - w, n.y - halfH, n.x - 8, n.y + halfH]
					: [n.x + 8, n.y - halfH, n.x + 10 + w, n.y + halfH]
			);
		}
	}
	const obsCircles = stars.map((s) => ({ x: s.x, y: s.y, r: s.sz * R_ARC + 4 }));
	/** @type {[number, number, number, number][]} */
	const obsSegs = [];
	for (const tr of traces) {
		const pts = [...tr.d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);
		for (let i = 0; i < pts.length - 1; i++)
			obsSegs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
	}
	for (const l of links) obsSegs.push([l.x1, l.y1, l.x2, l.y2]);

	/** @type {any[]} */
	const arcLabels = [];
	/** @param {number[]} box */
	const boxClear = (box) => {
		if (box[0] < 4 || box[1] < 4 || box[2] > maxWidth - 4 || box[3] > maxHeight - 4) return false;
		for (const c of obsCircles) if (rectHitsCircle(box, c.x, c.y, c.r)) return false;
		for (const r of obsRects) if (rectsHit(box, r)) return false;
		const padded = [box[0] - 4, box[1] - 4, box[2] + 4, box[3] + 4];
		for (const [x1, y1, x2, y2] of obsSegs) if (segHitsRect(x1, y1, x2, y2, padded)) return false;
		for (const prev of arcLabels) {
			const pb = prev.box;
			if (rectsHit(box, [pb[0] - 5, pb[1] - 3, pb[2] + 5, pb[3] + 3])) return false;
		}
		return true;
	};
	// Les arcs les plus grands choisissent leur place naturelle d'abord ; les plus courts raccourcissent ou s'effacent.
	arcRequests.sort((a, b) => b.spanDeg - a.spanDeg);
	const charW = labelSize * 0.66;
	const labelH = Math.ceil(labelSize * 1.25) + 2;
	for (const req of arcRequests) {
		const fullName = (KIND_NAMES[req.kind]?.() ?? req.kind).toUpperCase();
		const shortName = (KIND_SHORT[req.kind]?.() ?? fullName).toUpperCase();
		const full = `${fullName} · ${req.count}`;
		const short = `${shortName} · ${req.count}`;
		const variants = short !== full && short.length < full.length ? [full, short] : [full];
		const segs = [...req.segs].sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
		const rArc = req.star.sz * R_ARC;
		let placed = null;
		for (const text of variants) {
			const w = text.length * charW + 6;
			for (const [a0, a1] of segs) {
				const mid = (a0 + a1) / 2;
				const half = Math.max(0, (a1 - a0) / 2 - 2);
				const factors = half > 2 ? [0, -0.3, 0.3, -0.6, 0.6, -0.85, 0.85] : [0];
				for (const gap of [9, 15]) {
					for (const f of factors) {
						const deg = mid + f * half;
						const rad = (deg * Math.PI) / 180;
						const ca = Math.cos(rad);
						const sa = Math.sin(rad);
						/** @type {'start' | 'end' | 'middle'} */
						const anchor = ca > 0.32 ? 'start' : ca < -0.32 ? 'end' : 'middle';
						const bx = req.star.x + (rArc + gap) * ca;
						const by = req.star.y + (rArc + gap) * sa;
						for (const nudge of [0, -7, 7]) {
							let x = bx;
							let y = by;
							/** @type {number[]} */
							let box;
							if (anchor === 'start') {
								y = by + nudge;
								box = [x, y - labelH / 2, x + w, y + labelH / 2];
							} else if (anchor === 'end') {
								y = by + nudge;
								box = [x - w, y - labelH / 2, x, y + labelH / 2];
							} else {
								x = bx + nudge;
								y = sa < 0 ? by - labelH / 2 : by + labelH / 2;
								box = [x - w / 2, y - labelH / 2, x + w / 2, y + labelH / 2];
							}
							if (boxClear(box)) {
								placed = {
									id: req.id,
									star: req.star.id,
									kind: req.kind,
									count: req.count,
									text,
									short: text !== full,
									color: req.color,
									x: f1(x),
									y: f1(y),
									anchor,
									size: labelSize,
									box: box.map(f1)
								};
								break;
							}
						}
						if (placed) break;
					}
					if (placed) break;
				}
				if (placed) break;
			}
			if (placed) break;
		}
		if (placed) {
			arcLabels.push(placed);
			width = Math.max(width, placed.box[2] + 8);
			height = Math.max(height, placed.box[3] + 8);
		}
	}

	return {
		width: Math.ceil(width),
		height: Math.ceil(height),
		chip: { ...CHIP, s: ROUTER_S, internet: scene.internet },
		globe: GLOBE,
		leds,
		traces,
		flows,
		labels,
		pads,
		strips,
		switches,
		stars,
		rings,
		ringLabels,
		arcs,
		arcLabels,
		links,
		nodes,
		groups,
		shown: shown.length
	};
}
