import { t } from '#lib/i18n/t.js';

/**
 * Utilitaires d'export SVG / PNG et d'anonymisation déterministe pour Topologie 3D, Mur 2D et Réseau local.
 */

const PRIVATE_OR_LAN_IPV4 =
	/\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b/g;
const ANY_IPV4 = /\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g;
const MAC_ADDR = /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi;
const LOCAL_DOMAIN = /\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:lan|local|home|arpa|internal|intra))\b/gi;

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
	'--down-text',
	'--font-display',
	'--font-mono'
];

/** @type {Record<string, string>} */
const ROLE_PREFIX = {
	host: 'node',
	guest: 'vm',
	nas: 'nas',
	router: 'router',
	proxy: 'proxy',
	dns: 'dns',
	vpn: 'vpn',
	tunnel: 'tunnel',
	broker: 'broker',
	device: 'device'
};

const KEEP_NAMES = new Set([
	'internet',
	'homelab',
	'maison',
	'wifi',
	'wi-fi',
	'lan',
	'wan',
	'routeur',
	'router',
	'cloudflare',
	'docker'
]);

/**
 * Crée un anonymiseur cohérent : un même hôte, IP ou appareil reçoit toujours le même pseudonyme
 * dans tout le schéma exporté (nœuds, liens, fiches, étiquettes).
 */
export function createAnonymizer() {
	/** @type {Map<string, string>} */
	const names = new Map();
	/** @type {Map<string, string>} */
	const ips = new Map();
	/** @type {Map<string, string>} */
	const macs = new Map();
	/** @type {Map<string, number>} */
	const counters = new Map();

	/**
	 * @param {string} prefix
	 * @param {Map<string, string>} store
	 * @param {string} key
	 * @param {(n: number) => string} format
	 */
	const alloc = (prefix, store, key, format) => {
		const found = store.get(key);
		if (found) return found;
		const next = (counters.get(prefix) ?? 0) + 1;
		counters.set(prefix, next);
		const value = format(next);
		store.set(key, value);
		return value;
	};

	/** @param {string} ip */
	const ip = (ip) => alloc('ip', ips, ip, (n) => `192.0.2.${((n - 1) % 250) + 1}`);

	/** @param {string} mac */
	const mac = (mac) =>
		alloc(
			'mac',
			macs,
			mac.toLowerCase(),
			(n) => `02:00:00:00:00:${n.toString(16).padStart(2, '0')}`
		);

	/**
	 * @param {string} raw
	 * @param {string} [kind]
	 */
	const name = (raw, kind = 'node') => {
		const trimmed = String(raw ?? '').trim();
		if (!trimmed) return trimmed;
		const low = trimmed.toLowerCase();
		if (KEEP_NAMES.has(low)) return trimmed;
		const prefix = ROLE_PREFIX[kind] ?? 'node';
		return alloc(
			`n:${prefix}`,
			names,
			`${prefix}:${low}`,
			(n) => `${prefix}-${String(n).padStart(2, '0')}`
		);
	};

	/**
	 * Masque IP, MAC et domaines privés dans un texte libre (statut, bande, sous-titre…).
	 * @param {string} text
	 */
	const scrub = (text) =>
		String(text ?? '')
			.replace(MAC_ADDR, (m) => mac(m))
			.replace(PRIVATE_OR_LAN_IPV4, (addr) => ip(addr))
			.replace(ANY_IPV4, (addr) => (addr.startsWith('192.0.2.') ? addr : ip(addr)))
			.replace(LOCAL_DOMAIN, (dom) => `${name(dom.split('.')[0], 'proxy')}.example.invalid`);

	return { ip, mac, name, scrub };
}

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
		'--down-text': '#ff6b6b',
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
 * Copie un `<svg>` affiché dans le DOM, résout ses couleurs CSS, ajoute un fond sombre et un cartouche
 * optionnel, et produit une chaîne SVG autonome téléchargeable ou rastérisable en PNG.
 * @param {SVGSVGElement} sourceSvg
 * @param {{
 *   background?: string,
 *   anonymized?: boolean,
 *   stampTag?: string,
 *   title?: string,
 *   extraCss?: string,
 *   pad?: number
 * }} [options]
 */
export function serializeSvgElement(sourceSvg, options = {}) {
	const vars = resolveThemeVars();
	const bg = options.background ?? vars['--bg'] ?? '#06070c';
	const pad = options.pad ?? 24;

	let box = { x: 0, y: 0, width: 1200, height: 720 };
	try {
		const b = sourceSvg.getBBox();
		if (b.width > 10 && b.height > 10) box = b;
	} catch {
		const vb = sourceSvg.viewBox?.baseVal;
		if (vb && vb.width > 10 && vb.height > 10) {
			box = { x: vb.x, y: vb.y, width: vb.width, height: vb.height };
		}
	}

	const vbX = Math.floor(box.x - pad);
	const vbY = Math.floor(box.y - pad);
	const vbW = Math.ceil(box.width + pad * 2);
	const vbH = Math.ceil(box.height + pad * 2 + 28);

	const clone = /** @type {SVGSVGElement} */ (sourceSvg.cloneNode(true));
	clone.removeAttribute('style');
	clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
	clone.setAttribute('viewBox', `${vbX} ${vbY} ${vbW} ${vbH}`);
	clone.setAttribute('width', String(vbW));
	clone.setAttribute('height', String(vbH));

	// Capture les styles calculés des formes pour que les classes CSS externes restent fidèles.
	const rules = collectInlineStyles(sourceSvg, clone, vars);

	if (options.anonymized) {
		const anon = createAnonymizer();
		for (const node of clone.querySelectorAll('text, tspan')) {
			if (node.children.length === 0 && node.textContent) {
				node.textContent = anon.scrub(node.textContent);
				// Les cartouches courtes (noms simples sans IP) : pseudonymisation si non générique.
				const trimmed = node.textContent.trim();
				if (
					trimmed &&
					trimmed.length <= 28 &&
					!/[:/%]|ms$|^\d+$|^0\d \/\//.test(trimmed) &&
					!/\b(NOMINAL|ONLINE|OFFLINE|NŒUD|NODES|BORDURE|STOCKAGE|VPN|HYPERVISEURS|INTERNET|FREEBOX|RÉPÉTEUR)\b/i.test(
						trimmed
					)
				) {
					node.textContent = anon.name(trimmed, 'node').toUpperCase();
				}
			}
		}
	}

	const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
	const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
	style.textContent = inlineCssVars(
		`text { font-family: ${vars['--font-mono']}; } .title { font-family: ${vars['--font-display']}; } ${options.extraCss ?? ''} ${rules}`,
		vars
	);
	defs.appendChild(style);
	clone.insertBefore(defs, clone.firstChild);

	const backdrop = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
	backdrop.setAttribute('x', String(vbX));
	backdrop.setAttribute('y', String(vbY));
	backdrop.setAttribute('width', String(vbW));
	backdrop.setAttribute('height', String(vbH));
	backdrop.setAttribute('fill', bg);
	defs.after(backdrop);

	const stamp = document.createElementNS('http://www.w3.org/2000/svg', 'text');
	stamp.setAttribute('x', String(vbX + vbW - 14));
	stamp.setAttribute('y', String(vbY + vbH - 10));
	stamp.setAttribute('text-anchor', 'end');
	stamp.setAttribute('fill', vars['--color-label']);
	stamp.setAttribute('font-size', '10');
	stamp.setAttribute('font-family', vars['--font-mono']);
	stamp.textContent = [
		options.title || 'PREEMDESK // EXPORT',
		new Date().toISOString().slice(0, 10),
		options.anonymized ? t('ANONYMISÉ') : options.stampTag || ''
	]
		.filter(Boolean)
		.join(' · ');
	clone.appendChild(stamp);

	const rawXml = new XMLSerializer().serializeToString(clone);
	return {
		svg: inlineCssVars(rawXml, vars),
		width: vbW,
		height: vbH
	};
}

/**
 * Recopie `fill`, `stroke`, `stroke-width`, `stroke-dasharray`, `opacity`, `font-size`, `font-weight`
 * calculés sur les nœuds SVG vivants vers le clone exporté.
 * @param {SVGSVGElement} src
 * @param {SVGSVGElement} dst
 * @param {Record<string, string>} vars
 */
function collectInlineStyles(src, dst, vars) {
	if (typeof getComputedStyle !== 'function') return '';
	const srcNodes = src.querySelectorAll('*');
	const dstNodes = dst.querySelectorAll('*');
	const PROPS = [
		'fill',
		'fill-opacity',
		'stroke',
		'stroke-width',
		'stroke-opacity',
		'stroke-dasharray',
		'opacity',
		'font-size',
		'font-weight',
		'font-family',
		'letter-spacing',
		'text-anchor',
		'dominant-baseline'
	];
	for (let i = 0; i < srcNodes.length && i < dstNodes.length; i += 1) {
		const s = srcNodes[i];
		const d = /** @type {SVGElement} */ (dstNodes[i]);
		const cs = getComputedStyle(s);
		if (cs.display === 'none' || cs.visibility === 'hidden') {
			d.setAttribute('display', 'none');
			continue;
		}
		for (const p of PROPS) {
			const val = cs.getPropertyValue(p);
			if (!val) continue;
			if (p === 'opacity' && val === '1') continue;
			if (p === 'stroke' && val === 'none' && !d.hasAttribute('stroke')) continue;
			d.style.setProperty(p, inlineCssVars(val, vars));
		}
	}
	return '';
}

/**
 * Télécharge un fichier texte/SVG dans le navigateur.
 * @param {string} filename
 * @param {string} content
 * @param {string} mime
 */
export function triggerDownload(filename, content, mime = 'image/svg+xml;charset=utf-8') {
	const blob = new Blob([content], { type: mime });
	downloadBlob(filename, blob);
}

/**
 * @param {string} filename
 * @param {Blob} blob
 */
export function downloadBlob(filename, blob) {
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
export async function downloadSvgAsPng(filename, svgString, width, height) {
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
