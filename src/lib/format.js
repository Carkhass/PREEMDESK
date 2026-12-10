import { language } from '#lib/i18n/t.js';

/** Affiché à la place d'une valeur absente : jamais de `NaN` à l'écran. */
export const NO_VALUE = '—';

/**
 * Un jour en `AAAA-MM-JJ`, dans le fuseau de qui l'appelle : la clé commune des jours du calendrier.
 * @param {Date} date
 */
export const dayKey = (date) =>
	`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Le titre d'un épisode : « Série : Nom S03E12 », sans numéros « Série : Nom », sans nom « Série S03E12 ».
 * @param {string} show
 * @param {unknown} season
 * @param {unknown} episode
 * @param {string} [name]
 */
export function episodeTitle(show, season, episode, name) {
	const known = (/** @type {unknown} */ n) => n != null && n !== '' && Number.isFinite(Number(n));
	const pad = (/** @type {unknown} */ n) => String(n).padStart(2, '0');
	const code = known(season) && known(episode) ? `S${pad(season)}E${pad(episode)}` : '';
	return [name ? `${show} : ${name}` : show, code].filter(Boolean).join(' ');
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isNumber(value) {
	return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Pourcentage borné de `used` sur `total`, 0 si le calcul est impossible.
 * @param {unknown} used
 * @param {unknown} total
 */
export function ratio(used, total) {
	if (!isNumber(used) || !isNumber(total) || total <= 0) return 0;
	return Math.min(100, Math.max(0, (used / total) * 100));
}

/**
 * @param {unknown} value
 * @param {number} [digits]
 */
export function percent(value, digits = 0) {
	return isNumber(value) ? `${value.toFixed(digits)}%` : NO_VALUE;
}

/**
 * @param {unknown} value
 * @param {string} unit
 */
export function withUnit(value, unit) {
	return isNumber(value) ? `${value} ${unit}` : NO_VALUE;
}

/**
 * La moyenne d'une température sur ses dernières minutes, d'après son historique à la minute (la plus
 * récente en dernier) : « 78 °C », ou `null` sans au moins deux relevés.
 * @param {unknown[] | undefined} history
 * @param {number} [minutes]
 */
export function recentMean(history, minutes = 5) {
	const values = /** @type {number[]} */ ((history ?? []).slice(-minutes).filter(isNumber));
	return values.length < 2
		? null
		: `${Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)} °C`;
}

/**
 * Largeur CSS d'une barre, bornée à 0–100 %.
 * @param {unknown} value
 */
export function barWidth(value) {
	return `${isNumber(value) ? Math.min(100, Math.max(0, value)) : 0}%`;
}

/**
 * Tracé d'une courbe en pixels, pour qu'un élément la suive (`motionKeyframes`). Valeurs 0–100.
 * @param {unknown[]} values
 * @param {number} width
 * @param {number} height
 */
export function curvePath(values, width, height) {
	if (values.length < 2 || width <= 0 || height <= 0) return '';
	const step = width / (values.length - 1);
	// Une valeur absente n'est pas une chute à zéro : un trou ouvre un nouveau morceau (`M`), que la comète
	// rejoint d'un bond au lieu de traverser le vide.
	let gap = true;
	const parts = values.map((value, i) => {
		if (!isNumber(value)) {
			gap = true;
			return '';
		}
		const command = gap ? 'M' : 'L';
		gap = false;
		return `${command}${(i * step).toFixed(1)} ${(((100 - Math.min(100, Math.max(0, value))) / 100) * height).toFixed(1)}`;
	});
	const d = parts.join('');
	// Rien que des relevés isolés : pas de trajet.
	return d.includes('L') ? d : '';
}

/**
 * Une courbe en morceaux, valeurs 0–100 sur un repère `width` × 100 : une valeur absente coupe la courbe
 * au lieu de la faire tomber à zéro, et un relevé isolé devient un court trait à sa hauteur. `area`
 * ferme la surface sous chaque morceau.
 * @param {unknown[]} values
 * @param {number} width
 * @returns {{ line: string, area: string }}
 */
export function gapLines(values, width) {
	if (values.length < 2) return { line: '', area: '' };
	const step = width / (values.length - 1);
	/** @type {[number, number][][]} */
	const runs = [];
	values.forEach((value, i) => {
		if (!isNumber(value)) return;
		const point = /** @type {[number, number]} */ ([
			i * step,
			100 - Math.min(100, Math.max(0, value))
		]);
		const run = runs.at(-1);
		const last = run?.at(-1);
		if (run && last && Math.abs(last[0] - (i - 1) * step) < 1e-6) run.push(point);
		else runs.push([point]);
	});
	/** @param {number} n */
	const at = (n) => n.toFixed(1);
	const pieces = runs.map((run) => {
		if (run.length > 1) return run;
		const [[x, y]] = run;
		return [
			/** @type {[number, number]} */ ([Math.max(0, x - step / 2), y]),
			/** @type {[number, number]} */ ([Math.min(width, x + step / 2), y])
		];
	});
	const trace = (/** @type {[number, number][]} */ run) =>
		run.map(([x, y], i) => `${i ? 'L' : 'M'}${at(x)} ${at(y)}`).join('');
	return {
		line: pieces.map(trace).join(''),
		area: pieces
			.map(
				(run) => `M${at(run[0][0])} 100L${trace(run).slice(1)}L${at(run[run.length - 1][0])} 100Z`
			)
			.join('')
	};
}

/**
 * Points d'une courbe SVG, valeurs 0–100 sur un repère `width` × 100.
 * Une valeur absente est traitée comme 0 pour ne jamais casser le tracé.
 * @param {unknown[]} values
 * @param {number} width
 */
export function polylinePoints(values, width) {
	if (values.length < 2) return '';
	const step = width / (values.length - 1);
	return values
		.map((value, i) => {
			const y = 100 - (isNumber(value) ? Math.min(100, Math.max(0, value)) : 0);
			return `${(i * step).toFixed(1)},${y.toFixed(1)}`;
		})
		.join(' ');
}

/**
 * Points d'une petite courbe, recadrée pour montrer sa forme : un point manquant n'est pas dessiné
 * (pas de fausse chute à zéro), la courbe relie ceux qui l'entourent. `area` ferme la surface dessous.
 * @param {unknown[]} values
 * @param {number} width
 * @returns {{ line: string, area: string }}
 */
export function sparkPoints(values, width) {
	const none = { line: '', area: '' };
	if (values.length < 2) return none;
	const fitted = fitRange(values);
	const step = width / (values.length - 1);
	/** @type {[string, string][]} */
	const points = values.flatMap((value, i) =>
		isNumber(value) ? [[(i * step).toFixed(1), (100 - fitted[i]).toFixed(1)]] : []
	);
	if (points.length < 2) return none;
	const line = points.map(([x, y]) => `${x},${y}`).join(' ');
	return { line, area: `${points[0][0]},100 ${line} ${points.at(-1)?.[0]},100` };
}

/**
 * Recadre une série sur 10–90 pour en montrer la forme : la valeur exacte est affichée à
 * côté. Une amplitude sous `minSpan` reste presque plate, pour ne pas grossir du bruit.
 * @param {unknown[]} values
 * @param {number} [minSpan]
 */
export function fitRange(values, minSpan = 10) {
	const numbers = values.filter(isNumber);
	if (!numbers.length) return values.map(() => 0);
	const low = Math.min(...numbers);
	const span = Math.max(minSpan, Math.max(...numbers) - low);
	return values.map((value) => (isNumber(value) ? 10 + ((value - low) / span) * 80 : 0));
}

/**
 * Taille lisible à partir d'octets, en base 1024 comme Proxmox.
 * @param {unknown} bytes
 * @param {{ short?: boolean }} [options] `short` : « 16 G » au lieu de « 16 Go ».
 */
export function formatBytes(bytes, { short = false } = {}) {
	if (!isNumber(bytes) || bytes < 0) return NO_VALUE;
	const en = language() === 'en';
	const units = short
		? en
			? ['B', 'K', 'M', 'G', 'T', 'P']
			: ['o', 'K', 'M', 'G', 'T', 'P']
		: en
			? ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
			: ['o', 'Ko', 'Mo', 'Go', 'To', 'Po'];
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	// Number() retire le « .0 » : 31 Go plutôt que 31.0 Go.
	const shown = value < 100 && unit > 0 ? Number(value.toFixed(1)) : Math.round(value);
	return `${shown} ${units[unit]}`;
}

/**
 * Une part et son total, courts, l'unité dite une fois quand c'est la même : « 1.2/3.7 G ».
 * @param {unknown} used
 * @param {unknown} total
 */
export function formatShare(used, total) {
	const part = formatBytes(used, { short: true });
	const whole = formatBytes(total, { short: true });
	if (part === NO_VALUE || whole === NO_VALUE) return NO_VALUE;
	const [value, unit] = part.split(' ');
	return unit === whole.split(' ')[1] ? `${value}/${whole}` : `${part}/${whole}`;
}

/**
 * Débit lisible à partir d'octets par seconde.
 * @param {unknown} bytesPerSecond
 */
export function formatRate(bytesPerSecond) {
	if (!isNumber(bytesPerSecond) || bytesPerSecond < 0) return NO_VALUE;
	const units =
		language() === 'en' ? ['B/s', 'KB/s', 'MB/s', 'GB/s'] : ['o/s', 'Ko/s', 'Mo/s', 'Go/s'];
	let value = bytesPerSecond;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	return `${value.toFixed(value < 10 && unit > 0 ? 1 : 0)} ${units[unit]}`;
}

/**
 * Durée lisible à partir de secondes : « 12j 06h », « 3h 12m », « 45m ».
 * @param {unknown} seconds
 */
export function formatUptime(seconds) {
	if (!isNumber(seconds) || seconds < 0) return NO_VALUE;
	const days = Math.floor(seconds / 86400);
	const hours = Math.floor((seconds % 86400) / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const dayUnit = language() === 'en' ? 'd' : 'j';
	if (days) return `${days}${dayUnit} ${String(hours).padStart(2, '0')}h`;
	if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
	return `${minutes}m`;
}
