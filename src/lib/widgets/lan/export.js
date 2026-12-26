import { t } from '#lib/i18n/t.js';
import { createAnonymizer, resolveThemeVars, inlineCssVars } from '#lib/export/svg-export.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Génère un SVG autonome complet de la scène Réseau local (câble + switchs + Wi-Fi),
 * avec anonymisation optionnelle des IP, MAC, noms d'appareils et box.
 * @param {any} scene
 * @param {any} data
 * @param {{
 *   kindColors: Record<string, string>,
 *   speedText: (n: number) => string,
 *   shortRate: (n: number) => string,
 *   anonymized?: boolean
 * }} opts
 */
export function buildLanExportSvg(scene, data, opts) {
	const vars = resolveThemeVars();
	const anon = opts.anonymized ? createAnonymizer() : null;
	const W = Math.ceil(scene.width);
	const H = Math.ceil(scene.height + 34);

	/** @param {string} name @param {string} [kind] */
	const cleanName = (name, kind = 'device') => (anon ? anon.name(name, kind) : name);
	/** @param {string} text */
	const cleanText = (text) => (anon ? anon.scrub(text) : text);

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
	for (const lbl of scene.ringLabels ?? []) {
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
		const boxName = cleanName(data?.source ?? 'box', 'router').toUpperCase();
		const lbl = el('g', { transform: 'matrix(1 0.5 0 1 14 50)' });
		lbl.appendChild(
			el(
				'text',
				{
					fill: vars['--color-bright'],
					'font-family': vars['--font-mono'],
					'font-size': 11,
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
					'font-size': 8.5
				},
				`${data?.online ?? 0} ${t('EN LIGNE')}`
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
				`${cleanName(sw.name, 'router').toUpperCase()} · ${sw.ports.length}P`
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
	const devicesById = new Map((data?.devices ?? []).map((/** @type {any} */ d) => [d.id, d]));
	for (const pad of scene.pads ?? []) {
		const dev = devicesById.get(pad.id) ?? pad;
		const title =
			pad.kind === 'hub'
				? `HUB ×${pad.count}`
				: cleanName(dev.name ?? dev.host ?? pad.id, 'device').toUpperCase();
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
		const anchor = pad.side === 'left' ? 'end' : 'start';
		const tx = pad.side === 'left' ? pad.x - 10 : pad.x + 10;
		svg.appendChild(
			el(
				'text',
				{
					x: tx,
					y: pad.y + 3,
					'text-anchor': anchor,
					fill: pad.online !== false ? vars['--color-ink'] : vars['--color-muted'],
					'font-family': vars['--font-mono'],
					'font-size': 9.5,
					'font-weight': 600
				},
				title.slice(0, 22)
			)
		);
	}

	// Répéteurs + nœuds Wi-Fi
	for (const label of scene.labels ?? []) {
		svg.appendChild(
			el(
				'text',
				{
					x: label.x,
					y: label.y,
					'text-anchor': 'middle',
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
		const dev = devicesById.get(node.id);
		const color = opts.kindColors[node.kind] ?? vars['--sec'];
		const label = node.group
			? `${node.kind.toUpperCase()} ×${node.count}`
			: cleanName(dev?.name ?? dev?.host ?? node.id, 'device').toUpperCase();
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
					'font-family': vars['--font-mono'],
					'font-size': 9.5
				},
				cleanText(label).slice(0, 22)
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
