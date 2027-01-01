import { t } from '#lib/i18n/t.js';
import { resolveThemeVars, inlineCssVars } from '#lib/export/svg-export.js';
import { wrap } from '../topology/blueprint.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Génère un SVG autonome complet de la scène Réseau local (câble, switchs, Wi-Fi). Pour l'anonymiser, on lui donne
 * une scène et des données déjà masquées (`maskLan`).
 * @param {any} scene
 * @param {any} data
 * @param {{
 *   kindColors: Record<string, string>,
 *   kindName: (kind: string) => string,
 *   anonymized?: boolean
 * }} opts
 */
export function buildLanExportSvg(scene, data, opts) {
	const vars = resolveThemeVars();
	const W = Math.ceil(scene.width);
	const H = Math.ceil(scene.height + 34);
	/** Le nom d'un appareil, sinon son genre. @param {any} d */
	const nameOf = (d) => String(d?.name || opts.kindName(d?.kind ?? 'other')).toUpperCase();

	const devicesById = new Map((data?.devices ?? []).map((/** @type {any} */ d) => [d.id, d]));
	/** @param {any} node Un point Wi-Fi, ou un groupe. */
	const labelOf = (node) =>
		node.group
			? `${opts.kindName(node.kind).toUpperCase()} ×${node.count}`
			: nameOf(devicesById.get(node.id) ?? node);

	const svg = document.createElementNS(SVG_NS, 'svg');
	svg.setAttribute('xmlns', SVG_NS);
	svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
	svg.setAttribute('width', String(W));
	svg.setAttribute('height', String(H));

	/** @param {string} tag @param {Record<string, string | number>} attrs @param {string} [text] */
	const el = (tag, attrs, text) => {
		const node = document.createElementNS(SVG_NS, tag);
		for (const [k, v] of Object.entries(attrs)) {
			if (v !== undefined && v !== null) node.setAttribute(k, inlineCssVars(String(v), vars));
		}
		if (text !== undefined) node.textContent = text;
		return node;
	};

	const defs = el('defs', {});
	const grad = el('radialGradient', { id: 'lan-exp-halo' });
	grad.appendChild(
		el('stop', { offset: '0', 'stop-color': vars['--sec'], 'stop-opacity': '0.24' })
	);
	grad.appendChild(el('stop', { offset: '1', 'stop-color': vars['--sec'], 'stop-opacity': '0' }));
	defs.appendChild(grad);
	svg.appendChild(defs);

	// Fond & cadre
	svg.appendChild(el('rect', { x: 0, y: 0, width: W, height: H, fill: vars['--bg'] }));
	svg.appendChild(
		el('rect', {
			x: 1,
			y: 1,
			width: W - 2,
			height: H - 2,
			fill: 'none',
			stroke: vars['--color-line'],
			'stroke-width': 1
		})
	);

	// Halos Wi-Fi
	for (const star of scene.stars ?? []) {
		svg.appendChild(
			el('circle', {
				cx: star.x,
				cy: star.y,
				r: 90 * star.sz,
				fill: 'url(#lan-exp-halo)'
			})
		);
	}

	// Anneaux Wi-Fi & libellés
	for (const ring of scene.rings ?? []) {
		svg.appendChild(
			el('path', {
				d: ring.d,
				fill: 'none',
				stroke: vars['--color-line-soft'],
				'stroke-width': 1,
				'stroke-dasharray': '3 4'
			})
		);
	}
	/** Un repère d'anneau s'efface devant le nom d'un appareil. @param {{ x: number, y: number }} at */
	const covered = (at) =>
		(scene.nodes ?? []).some((/** @type {any} */ node) => {
			const width = labelOf(node).length * 5.8 + 16;
			const left = node.side === 'left' ? node.x - width : node.x;
			return Math.abs(node.y - at.y + 3) < 12 && at.x + 22 > left && at.x < left + width;
		});
	for (const lbl of scene.ringLabels ?? []) {
		if (covered(lbl)) continue;
		svg.appendChild(
			el(
				'text',
				{
					x: lbl.x,
					y: lbl.y,
					fill: vars['--color-label'],
					'font-family': vars['--font-mono'],
					'font-size': 10
				},
				lbl.text
			)
		);
	}
	for (const arc of scene.arcs ?? []) {
		svg.appendChild(
			el('path', {
				d: arc.d,
				fill: 'none',
				stroke: arc.color,
				'stroke-width': 1.5,
				opacity: 0.75
			})
		);
	}
	// Étiquettes d'arcs (classe + nombre) : conservées en export anonyme, une classe n'est pas une donnée privée.
	for (const lbl of scene.arcLabels ?? []) {
		svg.appendChild(
			el(
				'text',
				{
					x: lbl.x,
					y: lbl.y,
					'text-anchor': lbl.anchor,
					'dominant-baseline': 'central',
					fill: lbl.color,
					stroke: vars['--bg'],
					'stroke-width': 3,
					'stroke-linejoin': 'round',
					'paint-order': 'stroke',
					'font-family': vars['--font-mono'],
					'font-size': lbl.size ?? 12,
					'font-weight': 700,
					'letter-spacing': '0.04em'
				},
				lbl.text
			)
		);
	}

	// Pistes PCB
	for (const tr of scene.traces ?? []) {
		svg.appendChild(
			el('path', {
				d: tr.d,
				fill: 'none',
				stroke: tr.color,
				'stroke-width': 1.6,
				opacity: tr.faint ? 0.35 : 0.85,
				...(tr.dash ? { 'stroke-dasharray': tr.dash } : {})
			})
		);
		if (tr.ex !== null && tr.ex !== undefined) {
			svg.appendChild(
				el('circle', {
					cx: tr.ex,
					cy: tr.ey,
					r: 3,
					fill: vars['--bg'],
					stroke: tr.color,
					'stroke-width': 1.5
				})
			);
		}
	}

	// Liens Wi-Fi
	for (const link of scene.links ?? []) {
		svg.appendChild(
			el('line', {
				x1: link.x1,
				y1: link.y1,
				x2: link.x2,
				y2: link.y2,
				stroke: link.picked ? vars['--acc'] : vars['--sec'],
				'stroke-opacity': 0.55,
				'stroke-width': link.w ?? 1
			})
		);
	}

	// Globe Internet
	if (scene.chip?.internet) {
		const g = scene.globe;
		const gg = el('g', { transform: `translate(${g.x},${g.y})` });
		const gColor = scene.chip.internet.state === 'up' ? vars['--sec'] : vars['--color-red'];
		gg.appendChild(el('circle', { r: g.r, fill: '#0b0e14', stroke: gColor, 'stroke-width': 1.4 }));
		gg.appendChild(
			el('ellipse', {
				rx: g.r * 0.4,
				ry: g.r,
				fill: 'none',
				stroke: gColor,
				'stroke-opacity': 0.45,
				'stroke-width': 1
			})
		);
		gg.appendChild(
			el('line', {
				x1: -g.r,
				y1: 0,
				x2: g.r,
				y2: 0,
				stroke: gColor,
				'stroke-opacity': 0.45,
				'stroke-width': 1
			})
		);
		svg.appendChild(gg);
		svg.appendChild(
			el(
				'text',
				{
					x: g.x + g.r * 1.8,
					y: g.y - 4,
					fill: vars['--color-bright'],
					'font-family': vars['--font-mono'],
					'font-size': 11,
					'font-weight': 700
				},
				'INTERNET'
			)
		);
	}

	// Routeur / Box isométrique
	if (scene.chip) {
		const rg = el('g', {
			transform: `translate(${scene.chip.x},${scene.chip.y}) scale(${scene.chip.s})`
		});
		rg.appendChild(
			el('polygon', {
				points: '0,30 64,62 64,110 0,78',
				fill: '#121622',
				stroke: vars['--sec'],
				'stroke-width': 1.2
			})
		);
		rg.appendChild(
			el('polygon', {
				points: '64,62 120,34 120,82 64,110',
				fill: '#0c0f18',
				stroke: vars['--sec'],
				'stroke-width': 1.2
			})
		);
		rg.appendChild(
			el('polygon', {
				points: '0,30 56,2 120,34 64,62',
				fill: '#171c2b',
				stroke: vars['--sec'],
				'stroke-width': 1.2
			})
		);
		/** Le texte de la face avant, à sa largeur. @param {string} text @param {number} size */
		const facing = (text, size) => Math.min(size, 47 / (text.length * 0.6));
		const boxName = String(data?.source ?? 'box').toUpperCase();
		const online = `${data?.online ?? 0} ${t('EN LIGNE')}`;
		const lbl = el('g', { transform: 'matrix(1 0.5 0 1 14 50)' });
		lbl.appendChild(
			el(
				'text',
				{
					fill: vars['--color-bright'],
					'font-family': vars['--font-mono'],
					'font-size': facing(boxName, 11),
					'font-weight': 700
				},
				boxName
			)
		);
		lbl.appendChild(
			el(
				'text',
				{
					y: 11,
					fill: vars['--color-green'],
					'font-family': vars['--font-mono'],
					'font-size': facing(online, 8.5)
				},
				online
			)
		);
		rg.appendChild(lbl);
		svg.appendChild(rg);
	}

	// Switchs SNMP + ports
	for (const sw of scene.switches ?? []) {
		svg.appendChild(
			el('rect', {
				x: 18,
				y: sw.top,
				width: sw.width,
				height: 62,
				fill: '#0e1118',
				stroke: vars['--color-line'],
				'stroke-width': 1
			})
		);
		svg.appendChild(
			el(
				'text',
				{
					x: 26,
					y: sw.top + 16,
					fill: vars['--color-bright'],
					'font-family': vars['--font-mono'],
					'font-size': 10,
					'font-weight': 700
				},
				`${sw.name.toUpperCase()} · ${sw.ports.length}P`
			)
		);
		for (const port of sw.ports ?? []) {
			svg.appendChild(
				el('rect', {
					x: port.x,
					y: sw.top + 25,
					width: 34,
					height: 24,
					rx: 2,
					fill: '#06070c',
					stroke: port.live ? port.color : vars['--color-line'],
					'stroke-width': 1.2
				})
			);
			svg.appendChild(
				el(
					'text',
					{
						x: port.x + 17,
						y: sw.top + 41,
						'text-anchor': 'middle',
						fill: port.live ? vars['--color-bright'] : vars['--color-label'],
						'font-family': vars['--font-mono'],
						'font-size': 9
					},
					port.uplink ? '↑' : String(port.name)
				)
			);
		}
	}

	// Appareils câblés (pads)
	for (const pad of scene.pads ?? []) {
		const dev = devicesById.get(pad.id) ?? pad;
		const title = pad.kind === 'hub' ? `HUB ×${pad.count}` : nameOf(dev);
		svg.appendChild(
			el('circle', {
				cx: pad.x,
				cy: pad.y,
				r: pad.kind === 'hub' ? 8 : 5,
				fill: pad.online !== false ? vars['--color-green'] : vars['--color-label'],
				stroke: '#06070c',
				'stroke-width': 1.5
			})
		);
		// Comme sur la carte : sous le plot, centré, ou à sa droite ; un nom long passe à la ligne.
		const below = pad.side === 'below';
		const lines = wrap(title, pad.wrap / (9.5 * 0.62));
		lines.forEach((line, i) =>
			svg.appendChild(
				el(
					'text',
					{
						x: below ? pad.x : pad.x + 12,
						y: below ? pad.y + 20 + i * 11 : pad.y + 3 + (i - (lines.length - 1) / 2) * 10,
						'text-anchor': below ? 'middle' : 'start',
						fill: pad.online !== false ? vars['--color-ink'] : vars['--color-label'],
						'font-family': vars['--font-mono'],
						'font-size': 9.5,
						'font-weight': 700
					},
					line
				)
			)
		);
	}

	// Répéteurs + nœuds Wi-Fi
	for (const label of scene.labels ?? []) {
		svg.appendChild(
			el(
				'text',
				{
					x: label.x + 4,
					y: label.y,
					fill: vars['--sec'],
					'font-family': vars['--font-mono'],
					'font-size': 9.5,
					'font-weight': 700
				},
				t('RÉPÉTEUR{signal}', { signal: label.signal !== null ? ` · ${label.signal} dBm` : '' })
			)
		);
	}

	for (const node of scene.nodes ?? []) {
		const color = opts.kindColors[node.kind] ?? vars['--sec'];
		const label = labelOf(node);
		svg.appendChild(
			el('circle', {
				cx: node.x,
				cy: node.y,
				r: node.group ? 9 : 4.8,
				fill: color,
				opacity: node.online === false ? 0.35 : 0.95,
				stroke: '#06070c',
				'stroke-width': 1.4
			})
		);
		const anchor = node.side === 'left' ? 'end' : 'start';
		const tx = node.side === 'left' ? node.x - 10 : node.x + 10;
		svg.appendChild(
			el(
				'text',
				{
					x: tx,
					y: node.y + 3,
					'text-anchor': anchor,
					fill: vars['--color-ink'],
					stroke: vars['--bg'],
					'stroke-width': 3,
					'paint-order': 'stroke',
					'font-family': vars['--font-mono'],
					'font-size': 9.5
				},
				label
			)
		);
	}

	// Cartouche pied
	svg.appendChild(
		el(
			'text',
			{
				x: W - 16,
				y: H - 10,
				'text-anchor': 'end',
				fill: vars['--color-label'],
				'font-family': vars['--font-mono'],
				'font-size': 10
			},
			[
				`PREEMDESK // ${t('RÉSEAU LOCAL')}`,
				`${data?.online ?? 0}/${data?.known ?? 0} ${t('EN LIGNE')}`,
				new Date().toISOString().slice(0, 10),
				opts.anonymized ? t('ANONYMISÉ') : ''
			]
				.filter(Boolean)
				.join(' · ')
		)
	);

	const xml = new XMLSerializer().serializeToString(svg);
	return { svg: inlineCssVars(xml, vars), width: W, height: H };
}
