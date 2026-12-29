import { t } from '#lib/i18n/t.js';

/**
 * Export SVG et PNG de la Topologie (3D et Plan 2D) et du Réseau local. Le masque des noms est dans `mask.js` : il
 * s'applique aux données, avant le dessin.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const CSS_VAR_NAMES = [
	'--acc',
	'--acc-fill',
	'--sec',
	'--d3',
	'--d4',
	'--bg',
	'--card-bg',
	'--color-bright',
	'--color-ink',
	'--color-label',
	'--color-muted',
	'--color-line',
	'--color-line-soft',
	'--color-green',
	'--color-warn',
	'--color-red',
	'--font-display',
	'--font-mono'
];

/**
 * Lit les couleurs effectives du thème actif sur le document.
 * @param {Element} [root]
 * @returns {Record<string, string>}
 */
export function resolveThemeVars(
	root = typeof document !== 'undefined'
		? (document.querySelector('.desktop') ?? document.documentElement)
		: undefined
) {
	/** @type {Record<string, string>} */
	const vars = {
		'--acc': '#ffd400',
		'--acc-fill': '#ffd400',
		'--sec': '#00f0ff',
		'--d3': '#b88aff',
		'--d4': '#ff5fa0',
		'--bg': '#06070c',
		'--card-bg': '#090b10',
		'--color-bright': '#ffffff',
		'--color-ink': '#e5e7eb',
		'--color-label': '#9ca3af',
		'--color-muted': '#71717a',
		'--color-line': '#2d323e',
		'--color-line-soft': '#1d212b',
		'--color-green': '#2ee67a',
		'--color-warn': '#ff9f1c',
		'--color-red': '#ff3b3b',
		'--font-display': "'Space Grotesk', system-ui, sans-serif",
		'--font-mono': "'JetBrains Mono', ui-monospace, monospace"
	};
	if (!root || typeof getComputedStyle !== 'function') return vars;
	const cs = getComputedStyle(root);
	for (const key of CSS_VAR_NAMES) {
		const v = cs.getPropertyValue(key).trim();
		if (v) vars[key] = v;
	}
	return vars;
}

/**
 * Remplace chaque `var(--token)` ou `var(--token, repli)` par sa valeur résolue pour un SVG autonome.
 * @param {string} text
 * @param {Record<string, string>} vars
 */
export function inlineCssVars(text, vars) {
	return text.replace(/var\((--[a-z0-9-]+)(?:,\s*([^)]+))?\)/gi, (_, name, fallback) => {
		return vars[name] || fallback?.trim() || '#e5e7eb';
	});
}

/**
 * Copie un `<svg>` rendu dans la page en un fichier autonome : couleurs résolues, styles recopiés, fond et cartouche.
 * Rien n'y reste de la page : ni attributs `data-*` ou `aria-*`, ni classes, ni commentaires.
 * @param {SVGSVGElement} sourceSvg
 * @param {{
 *   background?: string,
 *   anonymized?: boolean,
 *   title?: string,
 *   pad?: number,
 *   box?: { x: number, y: number, width: number, height: number },
 *   width?: number
 * }} [options] `box` : ce qu'on garde du dessin, par défaut tout ce qu'il contient ; `width` : la largeur du fichier.
 */
export function serializeSvgElement(sourceSvg, options = {}) {
	const vars = resolveThemeVars();
	const pad = options.pad ?? 24;
	const box = options.box ?? sourceSvg.getBBox();
	const vbX = Math.floor(box.x - pad);
	const vbY = Math.floor(box.y - pad);
	const vbW = Math.ceil(box.width + pad * 2);
	const vbH = Math.ceil(box.height + pad * 2 + 28);
	const width = options.width ?? vbW;
	const height = Math.round((vbH * width) / vbW);

	const clone = /** @type {SVGSVGElement} */ (sourceSvg.cloneNode(true));
	copyStyles(sourceSvg, clone, vars);
	strip(clone);
	clone.setAttribute('xmlns', SVG_NS);
	clone.setAttribute('viewBox', `${vbX} ${vbY} ${vbW} ${vbH}`);
	clone.setAttribute('width', String(width));
	clone.setAttribute('height', String(height));

	const backdrop = document.createElementNS(SVG_NS, 'rect');
	backdrop.setAttribute('x', String(vbX));
	backdrop.setAttribute('y', String(vbY));
	backdrop.setAttribute('width', String(vbW));
	backdrop.setAttribute('height', String(vbH));
	backdrop.setAttribute('fill', options.background ?? vars['--bg']);
	clone.insertBefore(backdrop, clone.firstChild);

	const stamp = document.createElementNS(SVG_NS, 'text');
	stamp.setAttribute('x', String(vbX + vbW - 14));
	stamp.setAttribute('y', String(vbY + vbH - 10));
	stamp.setAttribute('text-anchor', 'end');
	stamp.setAttribute('fill', vars['--color-label']);
	stamp.setAttribute('font-size', '14');
	stamp.setAttribute('font-family', vars['--font-mono']);
	stamp.textContent = [
		options.title || 'PREEMDESK // EXPORT',
		new Date().toISOString().slice(0, 10),
		options.anonymized ? t('ANONYMISÉ') : ''
	]
		.filter(Boolean)
		.join(' · ');
	clone.appendChild(stamp);

	return {
		svg: inlineCssVars(new XMLSerializer().serializeToString(clone), vars),
		width,
		height
	};
}

const STYLES = [
	'fill',
	'fill-opacity',
	'stroke',
	'stroke-width',
	'stroke-opacity',
	'stroke-dasharray',
	'stroke-linecap',
	'stroke-linejoin',
	'paint-order',
	'opacity',
	'font-size',
	'font-weight',
	'font-family',
	'letter-spacing',
	'text-anchor',
	'dominant-baseline'
];

/** `color(srgb …)`, que rend un `color-mix()`, ne se lit pas hors des navigateurs récents. @param {string} value */
export const plainColor = (value) =>
	value.replace(
		/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/g,
		(_, r, g, b, a) => {
			const rgb = [r, g, b].map((v) => Math.round(Number(v) * 255)).join(', ');
			return a === undefined ? `rgb(${rgb})` : `rgba(${rgb}, ${a})`;
		}
	);

/**
 * Recopie les styles calculés des formes affichées, et retire du clone celles qui ne se voient pas.
 * @param {SVGSVGElement} src @param {SVGSVGElement} dst @param {Record<string, string>} vars
 */
function copyStyles(src, dst, vars) {
	const from = [...src.querySelectorAll('*')];
	const to = /** @type {SVGElement[]} */ ([...dst.querySelectorAll('*')]);
	/** @type {SVGElement[]} */
	const hidden = [];
	from.forEach((node, i) => {
		const style = getComputedStyle(node);
		if (style.display === 'none' && !node.closest('defs')) {
			hidden.push(to[i]);
			return;
		}
		const css = STYLES.flatMap((name) => {
			const value = style.getPropertyValue(name);
			return value ? [`${name}:${plainColor(inlineCssVars(value, vars))}`] : [];
		});
		to[i].setAttribute('style', css.join(';'));
	});
	for (const node of hidden) node.remove();
}

/** @param {SVGSVGElement} svg */
function strip(svg) {
	for (const node of [svg, ...svg.querySelectorAll('*')]) {
		for (const { name } of [...node.attributes]) {
			if (/^(data-|aria-)|^(class|role|tabindex)$/.test(name)) node.removeAttribute(name);
		}
	}
	svg.removeAttribute('style');
	const comments = document.createTreeWalker(svg, NodeFilter.SHOW_COMMENT);
	/** @type {Node[]} */
	const list = [];
	while (comments.nextNode()) list.push(comments.currentNode);
	for (const comment of list) comment.parentNode?.removeChild(comment);
}

/**
 * Télécharge un fichier texte/SVG dans le navigateur.
 * @param {string} filename
 * @param {string} content
 * @param {string} mime
 */
function triggerDownload(filename, content, mime = 'image/svg+xml;charset=utf-8') {
	const blob = new Blob([content], { type: mime });
	downloadBlob(filename, blob);
}

/**
 * @param {string} filename
 * @param {Blob} blob
 */
function downloadBlob(filename, blob) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Convertit un SVG autonome en PNG haute résolution (2×) puis le télécharge.
 * @param {string} filename
 * @param {string} svgString
 * @param {number} width
 * @param {number} height
 */
async function downloadSvgAsPng(filename, svgString, width, height) {
	const scale = 2;
	const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
	const url = URL.createObjectURL(svgBlob);
	try {
		const img = await new Promise((resolve, reject) => {
			const el = new Image();
			el.onload = () => resolve(el);
			el.onerror = reject;
			el.src = url;
		});
		// WebKit rend une première fois sans les polices embarquées : on lui laisse le temps de les décoder.
		await /** @type {HTMLImageElement} */ (img).decode().catch(() => {});
		await new Promise((resolve) => setTimeout(resolve, 120));
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(width * scale));
		canvas.height = Math.max(1, Math.round(height * scale));
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error(t('Canvas 2D indisponible'));
		ctx.scale(scale, scale);
		ctx.drawImage(/** @type {HTMLImageElement} */ (img), 0, 0, width, height);
		const pngBlob = await new Promise((resolve, reject) =>
			canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t('PNG vide')))), 'image/png')
		);
		downloadBlob(filename, /** @type {Blob} */ (pngBlob));
	} finally {
		URL.revokeObjectURL(url);
	}
}

/**
 * Enregistre un schéma, polices comprises : le fichier se lit pareil hors de l'app, et sur une machine qui ne les a pas.
 * @param {string} name Sans date ni extension.
 * @param {'svg' | 'png'} format
 * @param {{ svg: string, width: number, height: number }} out
 */
export async function saveExport(name, format, out) {
	const { fontFaces } = await import('./fonts.js');
	const svg = out.svg.replace(/^(<svg[^>]*>)/, `$1<style>${await fontFaces()}</style>`);
	const file = `${name}-${new Date().toISOString().slice(0, 10)}.${format}`;
	if (format === 'svg') triggerDownload(file, svg);
	else await downloadSvgAsPng(file, svg, out.width, out.height);
}
