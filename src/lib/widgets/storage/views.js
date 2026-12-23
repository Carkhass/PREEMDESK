import { formatBytes } from '#lib/format.js';

/**
 * Les vues de la carte Stockage, choisies dans sa roue crantée (`options.view`).
 * - `bars` : barres horizontales empilées (vue par défaut).
 * - `donut` : anneau par source, un secteur pondéré par partition rempli selon son occupation.
 * - `bay` : barre composite globale de la source + cartouches de volumes en grille compacte.
 * - `silos` : colonnes verticales façon spectromètre avec seuil d'alerte à 85 %.
 */
export const STORAGE_VIEWS = /** @type {const} */ (['bars', 'donut', 'bay', 'silos']);

/** @typedef {(typeof STORAGE_VIEWS)[number]} StorageView */

const VIEW_SET = new Set(/** @type {readonly string[]} */ (STORAGE_VIEWS));

const VOLUME_PALETTE = [
	'var(--acc)',
	'var(--sec)',
	'var(--color-green)',
	'var(--color-violet)',
	'var(--color-pink)'
];

/** @type {Record<string, number>} */
const UNIT_BYTES = {
	o: 1,
	b: 1,
	ko: 1024,
	kb: 1024,
	kib: 1024,
	mo: 1024 ** 2,
	mb: 1024 ** 2,
	mib: 1024 ** 2,
	go: 1024 ** 3,
	gb: 1024 ** 3,
	gib: 1024 ** 3,
	to: 1024 ** 4,
	tb: 1024 ** 4,
	tib: 1024 ** 4,
	po: 1024 ** 5,
	pb: 1024 ** 5,
	pib: 1024 ** 5
};

const SHARE_RE =
	/(\d+(?:[.,]\d+)?)\s*(ko|mo|go|to|po|kib|mib|gib|tib|pib|kb|mb|gb|tb|pb|o|b)?\s*\/\s*(\d+(?:[.,]\d+)?)\s*(ko|mo|go|to|po|kib|mib|gib|tib|pib|kb|mb|gb|tb|pb|o|b)\b/i;

/**
 * La vue active d'une carte Stockage : `bars` par défaut ou si la valeur du YAML est inconnue.
 * @param {{ view?: unknown } | undefined} options
 * @returns {StorageView}
 */
export function storageViewOf(options) {
	const raw = options?.view;
	return typeof raw === 'string' && VIEW_SET.has(raw) ? /** @type {StorageView} */ (raw) : 'bars';
}

/**
 * Couleur d'un volume dans les vues graphiques (anneau, baies, colonnes) : rouge ≥ 90 %,
 * alerte/orange ≥ 85 %, sinon palette du thème pour distinguer chaque partition.
 * @param {{ pct?: number, alert?: boolean }} volume
 * @param {number} index
 */
export function volumeColor(volume, index) {
	const pct = Number(volume?.pct ?? 0);
	if (pct >= 90) return 'var(--color-red)';
	if (volume?.alert || pct >= 85) return 'var(--color-warn)';
	return VOLUME_PALETTE[index % VOLUME_PALETTE.length];
}

/**
 * Extrait les octets utilisés et totaux d'un volume (numériques s'ils existent, sinon depuis `value`).
 * @param {{ used?: unknown, total?: unknown, value?: unknown }} volume
 * @returns {{ used: number | null, total: number | null }}
 */
export function parseVolumeBytes(volume) {
	if (
		typeof volume?.used === 'number' &&
		Number.isFinite(volume.used) &&
		typeof volume?.total === 'number' &&
		Number.isFinite(volume.total) &&
		volume.total > 0
	) {
		return { used: Math.max(0, volume.used), total: volume.total };
	}
	if (typeof volume?.value !== 'string') return { used: null, total: null };
	const match = SHARE_RE.exec(volume.value);
	if (!match) return { used: null, total: null };
	const totalUnit = UNIT_BYTES[match[4].toLowerCase()];
	const usedUnit = match[2] ? UNIT_BYTES[match[2].toLowerCase()] : totalUnit;
	if (!totalUnit || !usedUnit) return { used: null, total: null };
	const usedNum = Number(match[1].replace(',', '.'));
	const totalNum = Number(match[3].replace(',', '.'));
	if (!Number.isFinite(usedNum) || !Number.isFinite(totalNum) || totalNum <= 0) {
		return { used: null, total: null };
	}
	return { used: Math.max(0, usedNum * usedUnit), total: totalNum * totalUnit };
}

/**
 * Résumé agrégé d'une liste de volumes pour l'en-tête d'un socle ou le centre d'un anneau.
 * @param {any[]} volumes
 */
export function summarizeVolumes(volumes) {
	let usedBytes = 0;
	let totalBytes = 0;
	let pctSum = 0;
	let pctCount = 0;
	const parsed = volumes.map((volume, index) => {
		const { used, total } = parseVolumeBytes(volume);
		if (used !== null && total !== null) {
			usedBytes += used;
			totalBytes += total;
		}
		const pct = Math.max(0, Math.min(100, Math.round(Number(volume?.pct ?? 0))));
		pctSum += pct;
		pctCount += 1;
		return {
			volume,
			used,
			total,
			pct,
			color: volumeColor(volume, index),
			totalLabel: total !== null ? formatBytes(total, { short: true }) : null,
			usedLabel: used !== null ? formatBytes(used, { short: true }) : null
		};
	});
	const hasBytes = totalBytes > 0;
	const pct = hasBytes
		? Math.min(100, Math.round((usedBytes / totalBytes) * 100))
		: pctCount
			? Math.round(pctSum / pctCount)
			: 0;
	return {
		items: parsed,
		usedBytes,
		totalBytes,
		hasBytes,
		pct,
		usedLabel: hasBytes ? formatBytes(usedBytes, { short: true }) : null,
		totalLabel: hasBytes ? formatBytes(totalBytes, { short: true }) : null
	};
}

/**
 * Coordonnées polaires (0° en haut, sens horaire) pour les arcs SVG de la vue anneau.
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 * @param {number} deg
 */
function polar(cx, cy, r, deg) {
	const rad = ((deg - 90) * Math.PI) / 180;
	return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

/**
 * Chemin d'arc SVG de `startDeg` à `endDeg` (borné à 359,9° pour qu'un cercle complet reste dessiné).
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 * @param {number} startDeg
 * @param {number} endDeg
 */
export function arcPath(cx, cy, r, startDeg, endDeg) {
	const span = Math.max(0.5, Math.min(359.9, endDeg - startDeg));
	const [x1, y1] = polar(cx, cy, r, startDeg);
	const [x2, y2] = polar(cx, cy, r, startDeg + span);
	const large = span > 180 ? 1 : 0;
	return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/**
 * Secteurs d'un anneau : pondération en `total^0.45` quand les tailles sont connues afin qu'une petite
 * partition système (ex. 100 Go) reste lisible à côté d'un NAS de 20 To.
 * @param {ReturnType<typeof summarizeVolumes>['items']} items
 */
export function donutSectors(items) {
	if (!items.length) return [];
	const weights = items.map((item) => (item.total ? Math.pow(item.total, 0.45) : 1));
	const sum = weights.reduce((a, b) => a + b, 0) || 1;
	const gap = items.length > 1 ? 5 : 0;
	const avail = 360 - gap * items.length;
	let cursor = 0;
	return items.map((item, i) => {
		const span = (weights[i] / sum) * avail;
		const start = cursor;
		const end = cursor + span;
		cursor = end + gap;
		const usedSpan = item.pct > 0 ? Math.max(1.2, span * (item.pct / 100)) : 0;
		return {
			...item,
			start,
			end,
			usedEnd: start + usedSpan,
			trackPath: arcPath(80, 80, 62, start, end),
			usedPath: usedSpan > 0 ? arcPath(80, 80, 62, start, start + usedSpan) : '',
			tickPath: arcPath(80, 80, 73, start, end)
		};
	});
}

/**
 * Parts de chaque volume dans la barre composite globale d'une source (vue baies).
 * @param {ReturnType<typeof summarizeVolumes>} summary
 */
export function compositeParts(summary) {
	const { items, totalBytes, hasBytes } = summary;
	if (!items.length) return [];
	if (hasBytes) {
		return items.map((item) => ({
			...item,
			share:
				item.used !== null ? Math.max(item.pct > 0 ? 1.5 : 0, (item.used / totalBytes) * 100) : 0
		}));
	}
	const each = 100 / items.length;
	return items.map((item) => ({
		...item,
		share: (each * item.pct) / 100
	}));
}
