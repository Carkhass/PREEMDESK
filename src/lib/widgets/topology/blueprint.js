import { t } from '#lib/i18n/t.js';
import { createAnonymizer } from '#lib/export/svg-export.js';
import { hostOfGuest } from '#lib/providers/graph.js';

/**
 * Plan 2D architectural en arbre horizontal (inspiré de Homelable, style Preemdesk Cyber-Sharp) :
 * - Tous les hyperviseurs côte à côte sur une rangée horizontale dans un périmètre Cluster translucide.
 * - Les VMs/LXC s'accrochent en arbre sous leur hôte le long d'un tronc central, exposant leurs bords
 *   extérieurs vers de larges allées verticales libres (`BAY_GAP = 104 px`).
 * - Au survol/clic, les pistes ciblées sortent par ces bords exposés et passent au-dessus de la scène,
 *   jamais sous un châssis ni au travers d'une autre carte.
 */

const PAD_X = 76;
const BAY_GAP = 112;
const CLUSTER_PAD_X = 68;
const CLUSTER_PAD_TOP = 42;
const CLUSTER_PAD_BOT = 36;

/** @type {Record<string, string>} */
const KIND_COLOR = {
	internet: 'var(--d4)',
	clients: 'var(--d4)',
	tunnel: 'var(--sec)',
	router: 'var(--sec)',
	proxy: 'var(--sec)',
	dns: 'var(--sec)',
	vpn: 'var(--sec)',
	broker: 'var(--d3)',
	nas: 'var(--d3)',
	host: 'var(--acc)',
	guest: 'var(--acc)',
	device: 'var(--d3)'
};

const LAN_CATEGORY_LABELS = /** @type {Record<string, string>} */ ({
	server: 'Serveurs & Bridges',
	computer: 'Postes & PC',
	tv: 'Télés & Médias',
	console: 'Consoles',
	home: 'Maison & Domotique',
	phone: 'Téléphones & Tablettes',
	network: 'Réseau & Wi-Fi',
	other: 'Autres appareils'
});

/** Nettoie un badge VM/LXC (`VM 100 · .200` -> `VM 100`). @param {string} sub */
const cleanBadge = (sub) =>
	String(sub ?? '')
		.replace(/\s*·\s*\.\d+\s*$/, '')
		.trim();

/** Évite les doublons du type `DNS · invité 104 · invité 104`. @param {string} role @param {string} sub */
export function cleanRoleLine(role, sub) {
	const r = String(role ?? '').trim();
	const s = String(sub ?? '').trim();
	if (!s || r.toLowerCase().includes(s.toLowerCase())) return r;
	return [r, s].filter(Boolean).join(' · ');
}

/**
 * Centre une rangée de cartes horizontalement autour de `centerX`.
 * @param {any[]} items
 * @param {number} centerX
 * @param {number} maxAreaW
 * @param {number} gap
 * @param {number} maxW
 */
function centerRow(items, centerX, maxAreaW, gap, maxW) {
	const n = items.length;
	if (!n) return [];
	const cardW = Math.min(maxW, (maxAreaW - Math.max(0, n - 1) * gap) / n);
	const totalW = n * cardW + Math.max(0, n - 1) * gap;
	let x = centerX - totalW / 2;
	return items.map((item) => {
		const placed = { item, x, w: cardW };
		x += cardW + gap;
		return placed;
	});
}

/**
 * Choisit une allée verticale libre la plus proche d'un point médian.
 * @param {number[]} alleys
 * @param {number} targetX
 */
function nearestAlley(alleys, targetX) {
	if (!alleys.length) return targetX;
	let best = alleys[0];
	let dist = Math.abs(best - targetX);
	for (const a of alleys) {
		const d = Math.abs(a - targetX);
		if (d < dist) {
			best = a;
			dist = d;
		}
	}
	return best;
}

/**
 * Place une pilule sans chevaucher ni les pilules existantes ni aucune boîte/carte du schéma.
 * @param {string} label
 * @param {{ x: number, y: number }[]} candidates
 * @param {{ x1: number, y1: number, x2: number, y2: number }[]} placedPills
 * @param {{ x1: number, y1: number, x2: number, y2: number }[]} obstacles
 * @param {number} canvasW
 * @returns {{ lx: number, ly: number }}
 */
function placePillFree(label, candidates, placedPills, obstacles, canvasW) {
	if (!label) {
		const pt = candidates[0];
		return { lx: pt?.x ?? canvasW / 2, ly: pt?.y ?? 0 };
	}
	const halfW = (label.length * 9.2 + 26) / 2;
	const halfH = 13.5;
	const padX = 9;
	const padY = 6;

	/** @param {number} cx @param {number} cy */
	const collides = (cx, cy) => {
		const x1 = cx - halfW - padX;
		const x2 = cx + halfW + padX;
		const y1 = cy - halfH - padY;
		const y2 = cy + halfH + padY;
		for (const p of placedPills) {
			if (x1 < p.x2 && x2 > p.x1 && y1 < p.y2 && y2 > p.y1) return true;
		}
		for (const o of obstacles) {
			if (x1 < o.x2 && x2 > o.x1 && y1 < o.y2 && y2 > o.y1) return true;
		}
		return false;
	};

	const clampX = (/** @type {number} */ x) =>
		Math.max(PAD_X + halfW + 4, Math.min(canvasW - PAD_X - halfW - 4, x));

	for (const pt of candidates) {
		const cx = clampX(pt.x);
		if (!collides(cx, pt.y)) {
			placedPills.push({ x1: cx - halfW, y1: pt.y - halfH, x2: cx + halfW, y2: pt.y + halfH });
			return { lx: cx, ly: pt.y };
		}
	}

	const base = candidates[0] ?? { x: canvasW / 2, y: 180 };
	const cx = clampX(base.x);
	for (let step = 1; step <= 8; step += 1) {
		for (const dir of [-1, 1]) {
			const ny = base.y + dir * step * 22;
			if (ny < 92) continue;
			if (!collides(cx, ny)) {
				placedPills.push({ x1: cx - halfW, y1: ny - halfH, x2: cx + halfW, y2: ny + halfH });
				return { lx: cx, ly: ny };
			}
		}
	}
	placedPills.push({ x1: cx - halfW, y1: base.y - halfH, x2: cx + halfW, y2: base.y + halfH });
	return { lx: cx, ly: base.y };
}

/**
 * @param {{ nodes?: any[], links?: any[], lanDevices?: any, volumes?: any[], services?: any[] }} data
 * @param {{ anonymized?: boolean, showLan?: boolean }} [options]
 */
export function layoutBlueprint(data, options = {}) {
	const anonymized = options.anonymized === true;
	const showLan = options.showLan !== false;
	const anon = anonymized ? createAnonymizer() : null;

	const rawNodes = data?.nodes ?? [];
	const rawLinks = data?.links ?? [];

	const rawServices = data?.services ?? [];
	/** @type {Map<string, { name: string, state: string, meta: string }[]>} */
	const servicesByIp = new Map();
	rawServices.forEach((srv, idx) => {
		if (!srv?.ip) return;
		const name = anon ? `srv-${String(idx + 1).padStart(2, '0')}` : String(srv.name ?? '');
		const meta = anon ? '' : String(srv.meta ?? '');
		const list = servicesByIp.get(srv.ip) ?? [];
		list.push({ name, state: srv.state ?? 'unknown', meta });
		servicesByIp.set(srv.ip, list);
	});

	const nodes = rawNodes.map((n) => {
		const origIp = String(n.ip ?? '');
		const name = anon ? anon.name(n.name ?? n.id, n.kind) : String(n.name ?? n.id);
		const ip = origIp ? (anon ? anon.ip(origIp) : origIp) : '';
		const sub = cleanBadge(n.sub ? (anon ? anon.scrub(n.sub) : n.sub) : '');
		const rawSvcText =
			typeof n.services === 'string' && !/^\d+$/.test(n.services.trim()) ? n.services : '';
		const services = rawSvcText
			? anonymized
				? rawSvcText
						.split(',')
						.map((/** @type {string} */ _, /** @type {number} */ i) => `srv-${i + 1}`)
						.join(', ')
				: rawSvcText
			: '';

		const fromIp = origIp ? (servicesByIp.get(origIp) ?? []) : [];
		/** @type {{ name: string, state: string, meta: string }[]} */
		const bulletServices = fromIp.length
			? fromIp
			: services
				? services
						.split(',')
						.map((/** @type {string} */ s) => s.trim())
						.filter(Boolean)
						.map((/** @type {string} */ s) => ({
							name: s,
							state: n.state === 'down' ? 'off' : 'up',
							meta: ''
						}))
				: [];

		return {
			...n,
			name,
			ip,
			sub,
			services,
			displayName: name,
			displayIp: ip,
			displaySub: sub,
			roleLine: cleanRoleLine(n.role, sub),
			displayServices: services,
			bulletServices,
			color: KIND_COLOR[n.kind] ?? 'var(--acc)'
		};
	});

	/** @type {Map<string, any>} */
	const byId = new Map(nodes.map((n) => [n.id, n]));
	/** @type {Map<string, Set<string>>} */
	const related = new Map();
	/** @param {string} a @param {string} b */
	const linkRelation = (a, b) => {
		if (!a || !b) return;
		if (!related.has(a)) related.set(a, new Set([a]));
		if (!related.has(b)) related.set(b, new Set([b]));
		related.get(a)?.add(b);
		related.get(b)?.add(a);
	};
	for (const l of rawLinks) linkRelation(l.from, l.to);

	// ---------- PRÉ-CALCUL DES SOUS-ARBRES COMPUTE POUR DIMENSIONS DU CANEVAS ----------
	const hosts = nodes.filter((n) => n.kind === 'host');
	const guests = nodes.filter((n) => n.kind === 'guest');
	const orphans = nodes.filter(
		(n) =>
			![
				'internet',
				'tunnel',
				'router',
				'clients',
				'vpn',
				'proxy',
				'dns',
				'broker',
				'nas',
				'host',
				'guest',
				'device'
			].includes(n.kind)
	);

	const firstHost = hosts.find((h) => !h.id.includes('/')) ?? hosts[0];
	/** @type {{ host: any | null, guests: any[], guestCols: number, subtreeW: number, hostW: number }[]} */
	const bays = hosts.map((host) => {
		const children = guests.filter((g) => {
			const own = hostOfGuest(g.guest);
			return own ? own === host.id : host === firstHost;
		});
		for (const g of children) linkRelation(host.id, g.id);
		const guestCols = children.length >= 2 ? 2 : children.length === 1 ? 1 : 0;
		const subtreeW = guestCols === 2 ? 664 : guestCols === 1 ? 368 : 336;
		const hostW = guestCols === 2 ? 408 : 336;
		return { host, guests: children, guestCols, subtreeW, hostW };
	});
	const attachedIds = new Set(bays.flatMap((b) => b.guests.map((g) => g.id)));
	const looseGuests = [...guests.filter((g) => !attachedIds.has(g.id)), ...orphans];
	if (looseGuests.length) {
		const guestCols = looseGuests.length >= 2 ? 2 : 1;
		const subtreeW = guestCols === 2 ? 664 : 368;
		bays.push({ host: null, guests: looseGuests, guestCols, subtreeW, hostW: subtreeW });
	}

	const clusterInnerW = bays.length
		? bays.reduce((sum, b) => sum + b.subtreeW, 0) + (bays.length - 1) * BAY_GAP
		: 960;
	const clusterOuterW = clusterInnerW + CLUSTER_PAD_X * 2;

	const edgeKinds = new Set(['clients', 'internet', 'router', 'tunnel']);
	const edgeNodes = nodes.filter((n) => edgeKinds.has(n.kind));
	const edgeOrder = { clients: 0, internet: 1, router: 2, tunnel: 3 };
	edgeNodes.sort(
		(a, b) =>
			(edgeOrder[/** @type {keyof typeof edgeOrder} */ (a.kind)] ?? 9) -
			(edgeOrder[/** @type {keyof typeof edgeOrder} */ (b.kind)] ?? 9)
	);

	const coreNodes = nodes.filter((n) => ['dns', 'proxy', 'broker', 'vpn'].includes(n.kind));

	const minEdgeW = edgeNodes.length * 410;
	const minCoreW = coreNodes.length * 410;
	const W = Math.max(2480, clusterOuterW + PAD_X * 2, minEdgeW + PAD_X * 2, minCoreW + PAD_X * 2);
	const INNER_W = W - PAD_X * 2;
	const SPINE_X = W / 2;

	/**
	 * Boîte géométrique de chaque nœud pour le routage sans traversée.
	 * @type {Map<string, { id: string, kind: string, x: number, y: number, w: number, h: number, tier: number, rowY: number, outerSide?: 'left' | 'right', outerAlleyX?: number }>}
	 */
	const boxes = new Map();

	/** @type {any[]} */
	const topCards = [];
	/** @type {any[]} */
	const coreCards = [];
	/** @type {any[]} */
	const hostCards = [];
	/** @type {any[]} */
	const vmCards = [];
	/** @type {any[]} */
	const treeBranches = [];
	/** @type {any[]} */
	const busLines = [];
	/** @type {{ id: string, label: string, y: number, color: string }[]} */
	const sections = [];
	/** @type {{ x: number, y: number, color: string }[]} */
	const junctions = [];
	/** @type {number[]} */
	const midAlleys = [];

	let y = 122;
	/** @type {number | null} */
	let spineTopY = null;

	// ---------- 01 // BORDURE WAN · ROUTEUR · TUNNEL ----------
	/** @type {any} */
	let routerBox = null;
	let tier1BusY = 0;
	if (edgeNodes.length) {
		sections.push({
			id: 'sec-edge',
			label: t('01 // BORDURE WAN & CŒUR RÉSEAU'),
			y: y - 24,
			color: 'var(--sec)'
		});

		const cardH = 120;
		const placed = centerRow(edgeNodes, SPINE_X, INNER_W, 88, 350);
		for (const { item: n, x, w } of placed) {
			const rect = { id: n.id, kind: n.kind, x, y, w, h: cardH, tier: 1, rowY: y };
			boxes.set(n.id, rect);
			topCards.push({ ...n, ...rect });
			if (n.kind === 'router') routerBox = rect;
		}
		if (!routerBox) routerBox = topCards[Math.floor(topCards.length / 2)];

		for (let i = 0; i < topCards.length - 1; i += 1) {
			const a = topCards[i];
			const b = topCards[i + 1];
			const hasReal = rawLinks.some(
				(l) => (l.from === a.id && l.to === b.id) || (l.from === b.id && l.to === a.id)
			);
			if (!hasReal) continue;
			const isTunnel = b.kind === 'tunnel' || a.kind === 'tunnel';
			const isWan = a.kind === 'internet' || b.kind === 'internet';
			busLines.push({
				id: `edge-${a.id}-${b.id}`,
				from: a.id,
				to: b.id,
				d: `M${a.x + a.w},${y + cardH / 2} L${b.x},${y + cardH / 2}`,
				color: isWan ? 'var(--d4)' : 'var(--sec)',
				dashed: isTunnel,
				label: a.kind === 'internet' && b.kind === 'router' ? 'WAN' : isTunnel ? 'TUNNEL' : 'LAN',
				lx: (a.x + a.w + b.x) / 2,
				ly: y + cardH / 2
			});
		}

		tier1BusY = y + cardH + 60;
		if (routerBox) {
			const rCx = routerBox.x + routerBox.w / 2;
			busLines.push({
				id: 'router-to-spine',
				from: routerBox.id,
				to: routerBox.id,
				d: `M${rCx},${routerBox.y + routerBox.h} L${rCx},${tier1BusY} L${SPINE_X},${tier1BusY}`,
				color: 'var(--sec)',
				dashed: false,
				label: '',
				lx: rCx,
				ly: tier1BusY
			});
			junctions.push({ x: SPINE_X, y: tier1BusY, color: 'var(--sec)' });
			spineTopY = tier1BusY;
		}

		for (const card of topCards) {
			if (card.kind !== 'tunnel') continue;
			const connectedHoriz = busLines.some(
				(b) => b.id.startsWith('edge-') && (b.from === card.id || b.to === card.id)
			);
			if (connectedHoriz) continue;
			const cx = card.x + card.w / 2;
			busLines.push({
				id: `tunnel-to-spine-${card.id}`,
				from: routerBox?.id ?? card.id,
				to: card.id,
				d: `M${cx},${card.y + cardH} L${cx},${tier1BusY} L${SPINE_X},${tier1BusY}`,
				color: 'var(--sec)',
				dashed: true,
				label: 'TUNNEL',
				lx: cx,
				ly: card.y + cardH + 22
			});
		}

		y += cardH + 140;
	}

	// ---------- 01b // CŒUR RÉSEAU & VPN ----------
	if (coreNodes.length) {
		const cardH = 112;
		const placed = centerRow(coreNodes, SPINE_X, INNER_W, 68, 358);
		const anchorY = tier1BusY || y - 54;
		if (spineTopY === null) spineTopY = anchorY;

		for (const { item: n, x, w } of placed) {
			const rect = { id: n.id, kind: n.kind, x, y, w, h: cardH, tier: 2, rowY: y };
			boxes.set(n.id, rect);
			coreCards.push({ ...n, ...rect });
			const cx = x + w / 2;
			if (routerBox) {
				linkRelation(routerBox.id, n.id);
				busLines.push({
					id: `core-drop-${n.id}`,
					from: routerBox.id,
					to: n.id,
					d: `M${SPINE_X},${anchorY} L${cx},${anchorY} L${cx},${y}`,
					color:
						n.kind === 'proxy' ? 'var(--acc)' : n.kind === 'broker' ? 'var(--d3)' : 'var(--sec)',
					dashed: n.kind === 'dns' || n.kind === 'vpn',
					label:
						n.kind === 'proxy'
							? 'PROXY'
							: n.kind === 'dns'
								? 'DNS'
								: n.kind === 'vpn'
									? 'VPN'
									: 'MQTT',
					lx: cx,
					ly: y - 22
				});
			}
		}

		y += cardH + 168;
	}

	// ---------- 02 // CLUSTER PROXMOX EN ARBRE HORIZONTAL (TOUS HÔTES CÔTE À CÔTE) ----------
	const trunkSource = routerBox ?? coreCards[0];
	/** @type {{ x: number, y: number, w: number, h: number, label: string } | null} */
	let clusterFrame = null;
	let clusterBottomY = y;

	const vmHeight = (/** @type {any} */ vm) => {
		const lines = Math.min(6, vm.bulletServices?.length ?? 0);
		return lines > 0 ? 68 + lines * 23 + 14 : 76;
	};

	if (bays.length) {
		sections.push({
			id: 'sec-compute',
			label: t('02 // CLUSTER COMPUTE & INVITÉS (ARBRE HORIZONTAL)'),
			y: y - 24,
			color: 'var(--acc)'
		});

		const clusterX = SPINE_X - clusterOuterW / 2;
		const clusterY = y;
		const hostY = clusterY + CLUSTER_PAD_TOP;
		const hostH = 102;
		const computeBusY = clusterY - 40;
		if (spineTopY === null) spineTopY = computeBusY;
		junctions.push({ x: SPINE_X, y: computeBusY, color: 'var(--acc)' });

		// Descente verticale depuis l'allée au-dessus (tier 1/2 -> computeBusY)
		if (trunkSource) {
			busLines.push({
				id: 'spine-to-cluster',
				from: trunkSource.id,
				to: trunkSource.id,
				d: `M${SPINE_X},${spineTopY} L${SPINE_X},${computeBusY}`,
				color: 'var(--acc)',
				dashed: false,
				label: '',
				lx: SPINE_X,
				ly: computeBusY
			});
		}

		let curBayX = clusterX + CLUSTER_PAD_X;
		midAlleys.push(curBayX - 46);
		let maxSubtreeBottom = hostY + hostH;

		bays.forEach((bay, bayIdx) => {
			const bayX = curBayX;
			const hx = bayX + (bay.subtreeW - bay.hostW) / 2;
			const guestW = bay.guestCols === 2 ? 296 : 316;
			const trunkGap = 56;
			const leftColX = bayX + 8;
			const trunkX = bay.guestCols === 2 ? leftColX + guestW + trunkGap / 2 : bayX + 18;
			const rightColX = bay.guestCols === 2 ? leftColX + guestW + trunkGap : bayX + 42;

			const leftAlleyX = bayIdx === 0 ? bayX - 36 : bayX - 34;
			const rightAlleyX =
				bayIdx === bays.length - 1 ? bayX + bay.subtreeW + 36 : bayX + bay.subtreeW + 34;

			if (bay.host) {
				const hRect = {
					id: bay.host.id,
					kind: 'host',
					x: hx,
					y: hostY,
					w: bay.hostW,
					h: hostH,
					tier: 3,
					rowY: hostY
				};
				boxes.set(bay.host.id, hRect);
				hostCards.push({
					...bay.host,
					...hRect,
					guestsCount: bay.guests.length
				});

				const hCx = hx + bay.hostW / 2;
				if (trunkSource) linkRelation(trunkSource.id, bay.host.id);
				busLines.push({
					id: `compute-bus-${bay.host.id}`,
					from: trunkSource?.id ?? bay.host.id,
					to: bay.host.id,
					d: `M${SPINE_X},${computeBusY} L${hCx},${computeBusY} L${hCx},${hostY}`,
					color: 'var(--acc)',
					dashed: false,
					label: bayIdx === 0 ? 'GbE LAN' : '',
					lx: (SPINE_X + hCx) / 2,
					ly: computeBusY
				});
			}

			// Sous-arbre vertical des VMs / LXC sous cet hôte (aucune boîte englobante opaque !)
			if (bay.guests.length) {
				let curY = hostY + hostH + 50;
				const rowGap = 24;
				let lastBranchY = curY;

				for (let gi = 0; gi < bay.guests.length; gi += Math.max(1, bay.guestCols)) {
					const chunk = bay.guests.slice(gi, gi + Math.max(1, bay.guestCols));
					const chunkH = Math.max(60, ...chunk.map(vmHeight));

					chunk.forEach((vm, ci) => {
						const isLeft = bay.guestCols === 2 && ci === 0;
						const vx = bay.guestCols === 1 ? rightColX : isLeft ? leftColX : rightColX;
						const rect = {
							id: vm.id,
							kind: vm.kind,
							x: vx,
							y: curY,
							w: guestW,
							h: chunkH,
							tier: 3,
							rowY: curY,
							outerSide: /** @type {'left' | 'right'} */ (isLeft ? 'left' : 'right'),
							outerAlleyX: isLeft ? leftAlleyX : rightAlleyX
						};
						boxes.set(vm.id, rect);
						vmCards.push({ ...vm, ...rect });

						const innerX = isLeft ? vx + guestW : vx;
						const midY = curY + chunkH / 2;
						lastBranchY = Math.max(lastBranchY, midY);

						if (bay.host) {
							treeBranches.push({
								id: `branch-${bay.host.id}-${vm.id}`,
								from: bay.host.id,
								to: vm.id,
								d: `M${trunkX},${midY} L${innerX},${midY}`,
								jx: trunkX,
								jy: midY,
								ex: innerX,
								ey: midY,
								down: vm.state === 'down'
							});
						}
					});

					curY += chunkH + rowGap;
				}

				if (bay.host) {
					treeBranches.unshift({
						id: `trunk-${bay.host.id}`,
						from: bay.host.id,
						to: bay.host.id,
						d: `M${trunkX},${hostY + hostH} L${trunkX},${lastBranchY}`,
						jx: trunkX,
						jy: hostY + hostH,
						ex: null,
						ey: null,
						down: bay.host.state === 'down'
					});
				}

				maxSubtreeBottom = Math.max(maxSubtreeBottom, curY - rowGap);
			}

			curBayX += bay.subtreeW;
			if (bayIdx < bays.length - 1) {
				midAlleys.push(curBayX + BAY_GAP / 2);
				curBayX += BAY_GAP;
			} else {
				midAlleys.push(curBayX + 46);
			}
		});

		const clusterH = maxSubtreeBottom - clusterY + CLUSTER_PAD_BOT;
		clusterFrame = {
			x: clusterX,
			y: clusterY,
			w: clusterOuterW,
			h: clusterH,
			label: t(
				{ one: 'CLUSTER PROXMOX · {n} HÔTE', other: 'CLUSTER PROXMOX · {n} HÔTES' },
				{ n: hosts.length }
			)
		};
		clusterBottomY = clusterY + clusterH;
		y = clusterBottomY + 128;
	}

	// ---------- 03 // STOCKAGE / NAS + PÉRIPHÉRIE LAN & WI-FI ----------
	const nasNodes = nodes.filter((n) => n.kind === 'nas');
	const volumesRaw = (data?.volumes ?? [])
		.slice(0, 8)
		.map((/** @type {any} */ vol, /** @type {number} */ i) => {
			const pctVal = vol.pct ?? vol.percent;
			return {
				name: anon ? `vol-${i + 1}` : String(vol.name ?? vol.id ?? `vol-${i + 1}`),
				source: anon ? 'nas-01' : String(vol.source ?? ''),
				percent: Number.isFinite(pctVal) ? Math.round(pctVal) : null,
				value: anon
					? ''
					: String(vol.value ?? (vol.used && vol.total ? `${vol.used} / ${vol.total}` : ''))
			};
		});

	const devicesTier = nodes.filter((n) => n.kind === 'device');
	const lanList = showLan
		? [
				...(data?.lanDevices?.list ?? []).map((/** @type {any} */ d) => ({
					id: `lan:${d.mac ?? d.id ?? d.name}`,
					name: anon ? anon.name(d.name || 'device', 'device') : String(d.name || 'Appareil'),
					link: d.link === 'wifi' ? 'wifi' : 'wired',
					online: d.online !== false,
					ip: d.ip ? (anon ? anon.ip(d.ip) : d.ip) : '',
					kind: d.kind ?? 'other'
				})),
				...devicesTier.map((d) => ({
					id: d.id,
					name: d.displayName,
					link: 'wired',
					online: d.state !== 'down',
					ip: d.displayIp,
					kind: 'home'
				}))
			]
		: [];

	const hasStorage = nasNodes.length > 0 || volumesRaw.length > 0;
	const hasLan = lanList.length > 0;

	/** @type {any} */
	let storagePanel = null;
	/** @type {any} */
	let lanPanel = null;

	// Allée de descente verticale dégagée vers le bas (évite de traverser le cluster)
	const clusterPassAlleyX = midAlleys.length ? nearestAlley(midAlleys, SPINE_X) : SPINE_X;

	if (hasStorage || hasLan) {
		sections.push({
			id: 'sec-storage-lan',
			label: t('03 // STOCKAGE & PÉRIPHÉRIE LAN'),
			y: y - 54,
			color: 'var(--d3)'
		});

		const split = hasStorage && hasLan;
		const panelGap = 112;
		const spanW = Math.min(INNER_W, 2120);
		const leftX = SPINE_X - spanW / 2;
		const leftW = split ? (spanW - panelGap) / 2 : spanW;
		const rightW = split ? spanW - panelGap - leftW : spanW;

		/** @type {{ kind: string, label: string, online: number, total: number, names: string[] }[]} */
		let categories = [];
		if (hasLan) {
			/** @type {Map<string, any[]>} */
			const byKind = new Map();
			for (const d of lanList) {
				const k = d.kind in LAN_CATEGORY_LABELS ? d.kind : 'other';
				const arr = byKind.get(k) ?? [];
				arr.push(d);
				byKind.set(k, arr);
			}
			categories = [...byKind.entries()]
				.map(([kind, items]) => ({
					kind,
					label: t(LAN_CATEGORY_LABELS[kind] ?? kind),
					online: items.filter((d) => d.online).length,
					total: items.length,
					names: items
						.filter((d) => d.online)
						.slice(0, 4)
						.map((d) => d.name)
				}))
				.sort((a, b) => b.total - a.total);
		}

		const volCols = split ? 3 : 5;
		const volRows = Math.max(1, Math.ceil(Math.max(volumesRaw.length, nasNodes.length) / volCols));
		const catCols = split ? 3 : 4;
		const catRows = Math.max(1, Math.ceil(categories.length / catCols));

		const panelH = Math.max(
			196,
			hasStorage ? 68 + volRows * 90 : 0,
			hasLan ? 68 + catRows * 86 : 0
		);

		const bottomBusY = y - 36;
		if (clusterFrame) {
			const topFeedY = clusterFrame.y - 38;
			busLines.push({
				id: 'cluster-pass-alley',
				from: trunkSource?.id ?? 'spine',
				to: trunkSource?.id ?? 'spine',
				d: `M${clusterPassAlleyX},${topFeedY} L${clusterPassAlleyX},${bottomBusY}`,
				color: 'var(--d3)',
				dashed: true,
				label: '',
				lx: clusterPassAlleyX,
				ly: bottomBusY
			});
			junctions.push({ x: clusterPassAlleyX, y: topFeedY, color: 'var(--d3)' });
			junctions.push({ x: clusterPassAlleyX, y: bottomBusY, color: 'var(--d3)' });
		}

		if (hasStorage) {
			storagePanel = {
				x: leftX,
				y,
				w: leftW,
				h: panelH,
				nas: nasNodes,
				volumes: volumesRaw,
				cols: volCols
			};
			nasNodes.forEach((n) =>
				boxes.set(n.id, {
					id: n.id,
					kind: 'nas',
					x: leftX,
					y,
					w: leftW,
					h: panelH,
					tier: 4,
					rowY: y
				})
			);
			const dstX = leftX + leftW / 2;
			const srcId = hostCards[0]?.id ?? trunkSource?.id ?? 'storage';
			if (nasNodes[0]) linkRelation(srcId, nasNodes[0].id);
			busLines.push({
				id: 'bus-compute-storage',
				from: srcId,
				to: nasNodes[0]?.id ?? 'storage',
				d: `M${clusterPassAlleyX},${bottomBusY} L${dstX},${bottomBusY} L${dstX},${y}`,
				color: 'var(--d3)',
				dashed: false,
				label: t('STOCKAGE / NFS / BACKUP'),
				lx: (clusterPassAlleyX + dstX) / 2,
				ly: bottomBusY
			});
		}

		if (hasLan) {
			const lx = hasStorage ? leftX + leftW + panelGap : leftX;
			lanPanel = {
				x: lx,
				y,
				w: rightW,
				h: panelH,
				categories,
				cols: catCols,
				onlineCount: lanList.filter((d) => d.online).length,
				totalCount: lanList.length
			};
			const dstX = lx + rightW / 2;
			busLines.push({
				id: 'bus-compute-lan',
				from: routerBox?.id ?? 'router',
				to: 'lan',
				d: `M${clusterPassAlleyX},${bottomBusY} L${dstX},${bottomBusY} L${dstX},${y}`,
				color: 'var(--d3)',
				dashed: true,
				label: 'LAN / WI-FI',
				lx: (clusterPassAlleyX + dstX) / 2,
				ly: bottomBusY
			});
		}

		y += panelH + 48;
	}

	// ---------- OBSTACLES & PISTES D'ISOLATION EXTÉRIEURES SANS OCCLUSION ----------
	/** @type {{ x1: number, y1: number, x2: number, y2: number }[]} */
	const cardObstacles = [];
	for (const b of boxes.values()) {
		cardObstacles.push({ x1: b.x - 4, y1: b.y - 4, x2: b.x + b.w + 4, y2: b.y + b.h + 4 });
	}
	if (lanPanel) {
		cardObstacles.push({
			x1: lanPanel.x - 4,
			y1: lanPanel.y - 4,
			x2: lanPanel.x + lanPanel.w + 4,
			y2: lanPanel.y + lanPanel.h + 4
		});
	}

	/**
	 * Trace toutes les pistes du nœud ciblé au-dessus de la scène, en passant par les bords
	 * exposés des invités et les allées libres entre hôtes -> 100 % lisible, 0 trait caché.
	 * @param {string} focusId
	 */
	const focusLinksOf = (focusId) => {
		const touching = rawLinks.filter((l) => l.from === focusId || l.to === focusId);
		/** @type {Map<string, { a: string, b: string, labels: string[], down: boolean, color: string }>} */
		const merged = new Map();
		for (const l of touching) {
			const other = l.from === focusId ? l.to : l.from;
			if (!boxes.has(other) || !boxes.has(focusId)) continue;
			const key = focusId < other ? `${focusId}|${other}` : `${other}|${focusId}`;
			const existing = merged.get(key);
			const text = anon ? anon.scrub(l.text ?? '') : String(l.text ?? '');
			const arrow = l.from === focusId ? '→' : '←';
			const piece = text ? `${arrow} ${text}` : '';
			const color = l.down
				? 'var(--color-red)'
				: (KIND_COLOR[byId.get(other)?.kind] ?? 'var(--acc)');
			if (!existing) {
				merged.set(key, {
					a: focusId,
					b: other,
					labels: piece ? [piece] : [],
					down: Boolean(l.down),
					color
				});
			} else {
				if (piece && !existing.labels.includes(piece)) existing.labels.push(piece);
				if (l.down) existing.down = true;
			}
		}

		const list = [...merged.values()];
		/** @type {{ x1: number, y1: number, x2: number, y2: number }[]} */
		const placedPills = [];

		const highwayTopBase = (clusterFrame?.y ?? 550) - 28;
		const highwayBotBase = clusterBottomY + 26;

		return list.map((item, idx) => {
			const boxA = /** @type {any} */ (boxes.get(item.a));
			const boxB = /** @type {any} */ (boxes.get(item.b));
			const lane = idx;
			const portJitterY = ((lane % 5) - 2) * 8;
			const portJitterX = ((lane % 5) - 2) * 10;
			const alleyJitter = (lane - (list.length - 1) / 2) * 7;

			const isGuestA = boxA.kind === 'guest' && boxA.outerAlleyX != null;
			const isGuestB = boxB.kind === 'guest' && boxB.outerAlleyX != null;

			let d = '';
			let sx = 0;
			let sy = 0;
			let tx = 0;
			let ty = 0;
			/** @type {{ x: number, y: number }[]} */
			let pillCandidates = [];

			if (isGuestA && isGuestB && boxA.outerAlleyX === boxB.outerAlleyX) {
				// Deux invités dans la même allée verticale : simple C-bracket propre dans l'allée libre
				sx = boxA.outerSide === 'left' ? boxA.x : boxA.x + boxA.w;
				sy = boxA.y + boxA.h / 2 + portJitterY;
				tx = boxB.outerSide === 'left' ? boxB.x : boxB.x + boxB.w;
				ty = boxB.y + boxB.h / 2 + portJitterY;
				const ax = boxA.outerAlleyX + alleyJitter;
				d = `M${sx},${sy} L${ax},${sy} L${ax},${ty} L${tx},${ty}`;
				pillCandidates = [{ x: ax, y: (sy + ty) / 2 }];
			} else if (isGuestA || isGuestB) {
				const guest = isGuestA ? boxA : boxB;
				const other = isGuestA ? boxB : boxA;
				const gPx = guest.outerSide === 'left' ? guest.x : guest.x + guest.w;
				const gPy = guest.y + guest.h / 2 + portJitterY;
				const gAx = guest.outerAlleyX + alleyJitter;

				const oCx = other.x + other.w / 2 + portJitterX;
				const goBottom = other.tier === 4;
				const oPy = goBottom ? other.y : other.y + other.h;
				const highwayY = goBottom ? highwayBotBase + lane * 22 : highwayTopBase - lane * 24;

				sx = isGuestA ? gPx : oCx;
				sy = isGuestA ? gPy : oPy;
				tx = isGuestA ? oCx : gPx;
				ty = isGuestA ? oPy : gPy;

				if (other.kind === 'host' && oCx >= guest.x - 180 && oCx <= guest.x + guest.w + 180) {
					// Invité relié directement à son hôte juste au-dessus -> contourne proprement sur le côté
					const hPy = other.y + other.h;
					const midHwy = other.y + other.h + 20 + (lane % 2) * 14;
					d = `M${gPx},${gPy} L${gAx},${gPy} L${gAx},${midHwy} L${oCx},${midHwy} L${oCx},${hPy}`;
					pillCandidates = [{ x: (gAx + oCx) / 2, y: midHwy }];
				} else {
					d = `M${gPx},${gPy} L${gAx},${gPy} L${gAx},${highwayY} L${oCx},${highwayY} L${oCx},${oPy}`;
					pillCandidates = [
						{ x: oCx + (gAx - oCx) * 0.46, y: highwayY },
						{ x: oCx + (gAx - oCx) * 0.25, y: highwayY },
						{ x: oCx + (gAx - oCx) * 0.75, y: highwayY }
					];
				}
			} else if (boxA.tier === boxB.tier && boxA.rowY === boxB.rowY) {
				// Même rangée (couche 1 en dessous, couche 2 ou hôtes au-dessus)
				const goBelow = boxA.tier === 1;
				const laneY = goBelow ? boxA.y + boxA.h + 22 + lane * 24 : boxA.y - 24 - lane * 24;
				sx = boxA.x + boxA.w / 2 + portJitterX;
				sy = goBelow ? boxA.y + boxA.h : boxA.y;
				tx = boxB.x + boxB.w / 2 + portJitterX;
				ty = goBelow ? boxB.y + boxB.h : boxB.y;
				d = `M${sx},${sy} L${sx},${laneY} L${tx},${laneY} L${tx},${ty}`;
				pillCandidates = [
					{ x: (sx + tx) / 2, y: laneY },
					{ x: sx + (tx - sx) * 0.3, y: laneY },
					{ x: sx + (tx - sx) * 0.7, y: laneY }
				];
			} else {
				const upper = boxA.rowY <= boxB.rowY ? boxA : boxB;
				const lower = boxA.rowY <= boxB.rowY ? boxB : boxA;
				const ux = upper.x + upper.w / 2 + portJitterX;
				const uBottom = upper.y + upper.h;
				const dx = lower.x + lower.w / 2 + portJitterX;

				sx = upper === boxA ? ux : dx;
				sy = upper === boxA ? uBottom : lower.y;
				tx = upper === boxA ? dx : ux;
				ty = upper === boxA ? lower.y : uBottom;

				const crossesCluster = upper.tier < 3 && lower.tier === 4 && clusterFrame;
				if (crossesCluster) {
					const passX = nearestAlley(midAlleys, (ux + dx) / 2) + alleyJitter;
					const cTop = clusterFrame ? clusterFrame.y - 30 - lane * 22 : uBottom + 24;
					const cBot = clusterBottomY + 26 + lane * 22;
					d = `M${ux},${uBottom} L${ux},${cTop} L${passX},${cTop} L${passX},${cBot} L${dx},${cBot} L${dx},${lower.y}`;
					pillCandidates = [
						{ x: (passX + dx) / 2, y: cBot },
						{ x: (ux + passX) / 2, y: cTop }
					];
				} else {
					const cY = uBottom + 24 + lane * 24;
					d = `M${ux},${uBottom} L${ux},${cY} L${dx},${cY} L${dx},${lower.y}`;
					pillCandidates = [
						{ x: ux + (dx - ux) * 0.5, y: cY },
						{ x: ux + (dx - ux) * 0.28, y: cY },
						{ x: ux + (dx - ux) * 0.72, y: cY }
					];
				}
			}

			const label = item.labels.slice(0, 2).join(' · ');
			const { lx, ly } = placePillFree(label, pillCandidates, placedPills, cardObstacles, W);

			return {
				id: `focus-${item.a}-${item.b}`,
				from: item.a,
				to: item.b,
				color: item.color,
				d,
				sx,
				sy,
				tx,
				ty,
				label,
				lx,
				ly
			};
		});
	};

	const legendY = y;
	const totalH = legendY + 62;

	return {
		width: W,
		height: totalH,
		sections,
		junctions,
		clusterFrame,
		topCards,
		coreCards,
		chassis: hostCards,
		vmCards,
		treeBranches,
		storagePanel,
		lanPanel,
		busLines,
		focusLinksOf,
		related,
		byId,
		legendY,
		stats: {
			nodes: nodes.length,
			anomalies: nodes.filter((n) => n.state === 'down').length,
			lanOnline: lanPanel?.onlineCount ?? 0,
			lanTotal: lanPanel?.totalCount ?? 0,
			hosts: hostCards.length
		}
	};
}
