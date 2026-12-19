import { t } from '#lib/i18n/t.js';
import { TRAFFIC_POINTS, reduceSeries } from '#lib/providers/proxmox.js';
import { clock } from '#lib/widgets/traffic/time.js';
import { UPTIME_MEASURES } from './uptime.js';

/**
 * L'historique que Preemdesk garde lui-même pour une machine dont la source n'en a pas (Unraid). Comme
 * un RRD, trois niveaux de moyennes, chacun assez long pour ses durées : la minute sur 24 h sert de
 * 1 h à 24 h, la demi-heure sur 31 jours la semaine et le mois, les 6 h sur 366 jours l'année. Chaque
 * relevé compte dans les trois ; la tranche en cours se lit déjà, avec la moyenne de ce qu'elle a reçu.
 */
export const TIERS = [
	{ step: 60, keep: 1440 },
	{ step: 1800, keep: 1488 },
	{ step: 21600, keep: 1464 }
];
export const ARCHIVE_VERSION = 1;

/**
 * @typedef {{ t: number, sums: number[], counts: number[] }} OpenSlot
 * @typedef {{ step: number, points: (number | null)[][], open: OpenSlot | null }} Tier
 * @typedef {{ name?: string, note?: string }} ArchiveMeta
 * @typedef {{ version: number, names: string[], first: number | null, meta: ArchiveMeta, tiers: Tier[] }} ArchiveData
 */

/** @param {unknown} value @returns {value is number} */
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/** Un dixième de point suffit à une courbe en pourcentage, et allège le fichier. @param {number} value */
const round = (value) => Math.round(value * 10) / 10;

/**
 * Une ligne valide : une heure, puis une valeur ou rien par mesure.
 * @param {unknown} point
 * @param {number} width
 */
const validPoint = (point, width) =>
	Array.isArray(point) &&
	point.length === width &&
	isNumber(point[0]) &&
	point.slice(1).every((value) => value === null || isNumber(value));

/**
 * Un fichier relu tel quel s'il a la forme attendue ; sinon rien, et l'historique repart de zéro.
 * @param {string[]} names
 * @param {any} saved
 * @returns {ArchiveData | null}
 */
function restore(names, saved) {
	if (
		saved?.version !== ARCHIVE_VERSION ||
		!Array.isArray(saved.names) ||
		saved.names.join() !== names.join() ||
		!Array.isArray(saved.tiers) ||
		saved.tiers.length !== TIERS.length
	) {
		return null;
	}
	const width = names.length + 1;
	return {
		version: ARCHIVE_VERSION,
		names,
		first: isNumber(saved.first) ? saved.first : null,
		meta: {
			name: typeof saved.meta?.name === 'string' ? saved.meta.name : undefined,
			note: typeof saved.meta?.note === 'string' ? saved.meta.note : undefined
		},
		tiers: TIERS.map((tier, i) => {
			const kept = saved.tiers[i];
			const open = kept?.open;
			return {
				step: tier.step,
				points: Array.isArray(kept?.points)
					? kept.points.filter((/** @type {unknown} */ point) => validPoint(point, width))
					: [],
				open:
					isNumber(open?.t) &&
					Array.isArray(open.sums) &&
					Array.isArray(open.counts) &&
					open.sums.length === names.length &&
					open.counts.length === names.length &&
					[...open.sums, ...open.counts].every(isNumber)
						? { t: open.t, sums: open.sums, counts: open.counts }
						: null
			};
		})
	};
}

/**
 * Un historique vide, ou repris d'un fichier.
 * @param {string[]} names Les mesures relevées, dans l'ordre : `['cpu', 'ram']`.
 * @param {unknown} [saved] Le contenu d'un fichier écrit par `toJSON`.
 */
export function createArchive(names, saved) {
	/** @type {ArchiveData} */
	const data = restore(names, saved) ?? {
		version: ARCHIVE_VERSION,
		names,
		first: null,
		meta: {},
		tiers: TIERS.map((tier) => ({ step: tier.step, points: [], open: null }))
	};
	let dirty = false;

	// La dispo stocke des fractions de temps entre 0 et 1. Au dixième, une panne
	// d'une minute sur une demi-heure (2 relevés sur 60) disparaîtrait.
	const uptime =
		names.length === UPTIME_MEASURES.length &&
		names.every((name, i) => name === UPTIME_MEASURES[i]);

	/**
	 * La moyenne de chaque mesure d'une tranche, précédée de son heure : `[t, cpu, ram]`.
	 * @param {OpenSlot} slot
	 */
	const closeSlot = (slot) => [
		slot.t,
		...slot.sums.map((sum, i) => {
			if (!slot.counts[i]) return null;
			const mean = sum / slot.counts[i];
			return uptime ? mean : round(mean);
		})
	];

	/**
	 * Ajoute un relevé. Un relevé d'avant la minute en cours (horloge reculée) est ignoré par les trois
	 * niveaux : ils gardent les mêmes relevés.
	 * @param {number} time En secondes.
	 * @param {Record<string, unknown>} values
	 */
	function add(time, values) {
		const row = names.map((name) => (isNumber(values[name]) ? values[name] : null));
		const minute = data.tiers[0].open;
		if (row.every((value) => value === null) || (minute && time < minute.t)) return;
		dirty = true;
		data.first ??= time;
		data.tiers.forEach((tier, i) => {
			const t = Math.floor(time / tier.step) * tier.step;
			if (tier.open && t !== tier.open.t) {
				tier.points.push(closeSlot(tier.open));
				tier.open = null;
			}
			const open = (tier.open ??= {
				t,
				sums: names.map(() => 0),
				counts: names.map(() => 0)
			});
			row.forEach((value, j) => {
				if (value === null) return;
				open.sums[j] += value;
				open.counts[j] += 1;
			});
			const oldest = t - TIERS[i].keep * tier.step;
			while (tier.points.length && /** @type {number} */ (tier.points[0][0]) <= oldest) {
				tier.points.shift();
			}
		});
	}

	/**
	 * Les courbes d'une durée, de la plus ancienne valeur à maintenant, au pas du niveau qui la couvre
	 * puis ramenées à autant de points que celles de Proxmox. Une tranche sans relevé reste vide.
	 * @param {number} hours
	 * @param {number} now En secondes.
	 * @returns {{ times: (number | null)[] } & Record<string, (number | null)[]>}
	 */
	function series(hours, now) {
		const span = hours * 3600;
		const found = TIERS.findIndex((tier) => tier.step * tier.keep >= span);
		const tier = data.tiers[found === -1 ? TIERS.length - 1 : found];
		const last = Math.floor(now / tier.step) * tier.step;
		const count = Math.ceil(span / tier.step);
		const slots = Array.from({ length: count }, (_, i) => last - (count - 1 - i) * tier.step);
		const known = new Map(tier.points.map((point) => [point[0], point]));
		if (tier.open) known.set(tier.open.t, closeSlot(tier.open));
		return /** @type {any} */ ({
			times: reduceSeries(slots, TRAFFIC_POINTS),
			...Object.fromEntries(
				names.map((name, j) => [
					name,
					reduceSeries(
						slots.map((t) => known.get(t)?.[j + 1] ?? null),
						TRAFFIC_POINTS
					)
				])
			)
		});
	}

	/**
	 * La moyenne de chaque mesure sur une durée, tranches relevées seulement, et leur nombre (`known`).
	 * @param {number} hours
	 * @param {number} now En secondes.
	 * @param {number} [before] En secondes : les tranches qui commencent ensuite n'y sont pas (un mois passé).
	 * @returns {Record<string, number> & { known: number }}
	 */
	function mean(hours, now, before = Infinity) {
		const span = hours * 3600;
		const found = TIERS.findIndex((tier) => tier.step * tier.keep >= span);
		const tier = data.tiers[found === -1 ? TIERS.length - 1 : found];
		const after = Math.floor(now / tier.step) * tier.step - span;
		const points = [...tier.points, ...(tier.open ? [closeSlot(tier.open)] : [])].filter(
			(point) =>
				/** @type {number} */ (point[0]) > after && /** @type {number} */ (point[0]) < before
		);
		/** @type {Record<string, number>} */
		const result = { known: points.length };
		names.forEach((name, j) => {
			const values = points.map((point) => point[j + 1]).filter(isNumber);
			result[name] = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
		});
		return /** @type {any} */ (result);
	}

	return {
		add,
		series,
		mean,
		/** L'heure du tout premier relevé, en secondes ; `null` sans aucun relevé. */
		since: () => data.first,
		/** Le nom et la description de la machine, gardés pour quand sa source ne répond plus. */
		get meta() {
			return data.meta;
		},
		/** @param {ArchiveMeta} meta */
		describe(meta) {
			if (meta.name === data.meta.name && meta.note === data.meta.note) return;
			data.meta = { name: meta.name, note: meta.note };
			dirty = true;
		},
		/** Vrai quand quelque chose a changé depuis le dernier enregistrement. */
		get dirty() {
			return dirty;
		},
		saved() {
			dirty = false;
		},
		toJSON: () => data
	};
}

/** @typedef {ReturnType<typeof createArchive>} Archive */

/**
 * Les courbes d'une machine relevée par Preemdesk, dans la forme de celles de Proxmox. Sans pression
 * i/o : la courbe n'est pas tracée. Tant que l'historique est plus court que la durée affichée, la
 * note dit depuis quand il existe : le début vide des courbes n'est pas une panne.
 * @param {Archive} archive
 * @param {import('#lib/widgets/traffic/time.js').Range} range
 * @param {{ name: string, kind: string }} machine Son nom tant que sa source n'en a pas donné.
 * @param {number} now En secondes.
 */
export function recordedTraffic(archive, range, machine, now) {
	const { times, cpu, ram, io } = archive.series(range.hours, now);
	const since = archive.since();
	const young = since === null || since > now - range.hours * 3600;
	return {
		range: range.id,
		name: archive.meta.name ?? machine.name.toUpperCase(),
		kind: machine.kind,
		cpu,
		ram,
		io: io ?? null,
		times,
		note: [
			archive.meta.note,
			since === null
				? t('aucun relevé encore')
				: young
					? t('relevé depuis {at}', { at: clock(since, range) })
					: null
		]
			.filter(Boolean)
			.join(' · ')
	};
}
