import { hoursRange, isAsleep } from '#lib/kiosk.js';
import { t } from '#lib/i18n/t.js';

/**
 * Énergie & coût électrique du homelab : résolution du tarif (entité Home Assistant prioritaire,
 * sinon tarif YAML fixe ou heures pleines / heures creuses), détection des capteurs de puissance HA,
 * et assemblage de la carte Énergie.
 *
 * @typedef {{
 *   currency?: string,
 *   pricePerKwh?: number,
 *   offPeakPrice?: number,
 *   offPeakHours?: string,
 *   tariffEntity?: string,
 *   includeUps?: boolean,
 *   includeHosts?: boolean,
 *   includeHomeAssistant?: boolean,
 *   entities?: Array<string | { entity: string, name?: string }>
 * }} EnergyConfig
 * @typedef {{
 *   id: string,
 *   name: string,
 *   kind: 'ups' | 'shelly' | 'node' | 'home',
 *   watts: number,
 *   estimated?: boolean,
 *   detail?: string
 * }} PowerItem
 */

const HA_POWER_LIMIT = 24;
const DEFAULT_CURRENCY = '€';

/** @param {unknown} value */
const num = (value) => {
	if (typeof value === 'number') return Number.isFinite(value) ? value : null;
	if (typeof value === 'string' && value.trim() !== '') {
		const n = Number(value);
		return Number.isFinite(n) ? n : null;
	}
	return null;
};

/** @param {unknown} value @param {string} unit */
function toWatts(value, unit) {
	const n = num(value);
	if (n === null || n < 0) return null;
	const u = String(unit ?? '')
		.trim()
		.toLowerCase();
	if (u === 'kw') return n * 1000;
	if (u === 'mw') return n / 1000;
	if (u === 'w' || u === '') return n;
	return null;
}

/** @param {unknown} value @param {string} unit */
function toPricePerKwh(value, unit) {
	const n = num(value);
	if (n === null || n < 0) return null;
	const u = String(unit ?? '')
		.trim()
		.toLowerCase();
	// Ex. "c€/kWh", "ct/kWh", "cents/kWh" -> divise par 100.
	if (/^(?:c€|ct|cent|cents)(?:\/|$|\s)/.test(u)) return n / 100;
	return n;
}

/**
 * Détermine le tarif €/kWh actif :
 * 1. Entité Home Assistant (`energy.tariffEntity`) si présente et numérique ;
 * 2. Sinon heures creuses (`offPeakPrice` dans la plage `offPeakHours`) ;
 * 3. Sinon tarif fixe (`pricePerKwh`).
 * @param {EnergyConfig | undefined} energyConfig
 * @param {any[] | null | undefined} haStates
 * @param {number} [now]
 * @returns {{ price: number | null, source: 'homeassistant' | 'off-peak' | 'fixed' | null, label: string, entity?: string, currency: string }}
 */
export function resolveTariff(energyConfig = {}, haStates = null, now = Date.now()) {
	const currency = String(energyConfig.currency || DEFAULT_CURRENCY);
	const entityId =
		typeof energyConfig.tariffEntity === 'string' ? energyConfig.tariffEntity.trim() : '';

	if (entityId && Array.isArray(haStates)) {
		const found = haStates.find((s) => s?.entity_id === entityId);
		if (found) {
			const unit = String(found.attributes?.unit_of_measurement ?? '');
			const price = toPricePerKwh(found.state, unit);
			if (price !== null) {
				return {
					price,
					source: 'homeassistant',
					label: String(found.attributes?.friendly_name ?? entityId),
					entity: entityId,
					currency
				};
			}
		}
	}

	if (
		typeof energyConfig.offPeakPrice === 'number' &&
		typeof energyConfig.offPeakHours === 'string' &&
		isAsleep(hoursRange(energyConfig.offPeakHours), new Date(now))
	) {
		return {
			price: energyConfig.offPeakPrice,
			source: 'off-peak',
			label: t('Heures creuses'),
			currency
		};
	}

	if (typeof energyConfig.pricePerKwh === 'number') {
		return {
			price: energyConfig.pricePerKwh,
			source: 'fixed',
			label: t('Tarif fixe'),
			currency
		};
	}

	return { price: null, source: null, label: '', currency };
}

/**
 * Extrait les capteurs de puissance (W / kW) depuis `/api/states` de Home Assistant.
 * @param {any[] | null | undefined} haStates
 * @param {EnergyConfig | undefined} energyConfig
 * @returns {PowerItem[]}
 */
export function extractHaPowerItems(haStates, energyConfig = {}) {
	if (!Array.isArray(haStates) || energyConfig.includeHomeAssistant === false) return [];
	const byId = new Map(
		haStates.filter((s) => typeof s?.entity_id === 'string').map((s) => [s.entity_id, s])
	);
	const wanted = Array.isArray(energyConfig.entities) ? energyConfig.entities : null;

	/** @type {PowerItem[]} */
	const items = [];
	if (wanted?.length) {
		for (const spec of wanted) {
			const id = typeof spec === 'string' ? spec : spec?.entity;
			if (!id) continue;
			const state = byId.get(id);
			if (!state) continue;
			const unit = String(state.attributes?.unit_of_measurement ?? '');
			const watts = toWatts(state.state, unit);
			if (watts === null) continue;
			const label =
				(typeof spec === 'object' && spec?.name) || String(state.attributes?.friendly_name ?? id);
			items.push({
				id: `ha:${id}`,
				name: label,
				kind: 'home',
				watts: Math.round(watts * 10) / 10,
				detail: id
			});
		}
		return items;
	}

	for (const state of haStates) {
		if (items.length >= HA_POWER_LIMIT) break;
		const id = String(state?.entity_id ?? '');
		if (!id.startsWith('sensor.')) continue;
		const attrs = state.attributes ?? {};
		const unit = String(attrs.unit_of_measurement ?? '').trim();
		const isPower =
			attrs.device_class === 'power' || unit === 'W' || unit === 'kW' || unit === 'mW';
		if (!isPower) continue;
		const watts = toWatts(state.state, unit);
		if (watts === null) continue;
		items.push({
			id: `ha:${id}`,
			name: String(attrs.friendly_name ?? id),
			kind: 'home',
			watts: Math.round(watts * 10) / 10,
			detail: id
		});
	}
	return items;
}

/**
 * Les réglages de tarif écrits dans `energy:`, quel que soit le tarif actif : ce que la fiche de la carte montre et
 * modifie, rien d'autre.
 * @param {EnergyConfig} [energyConfig]
 */
export const tariffSettings = ({
	currency,
	pricePerKwh,
	offPeakPrice,
	offPeakHours,
	tariffEntity
} = {}) => ({ currency, pricePerKwh, offPeakPrice, offPeakHours, tariffEntity });

/**
 * Construit le payload de la carte Énergie à partir des mesures et cumuls persistés.
 * @param {{
 *   items: PowerItem[],
 *   tariff: ReturnType<typeof resolveTariff>,
 *   totals: { todayKwh: number, todayCost: number, monthKwh: number, monthCost: number },
 *   history?: (number | null)[],
 *   rangeHours?: number
 * }} input
 */
export function buildEnergyData({ items, tariff, totals, history = [], rangeHours = 24 }) {
	const sorted = [...items].sort((a, b) => b.watts - a.watts || a.name.localeCompare(b.name));
	const totalWatts = Math.round(sorted.reduce((sum, item) => sum + item.watts, 0) * 10) / 10;
	const hourlyCost = tariff.price !== null ? (totalWatts / 1000) * tariff.price : null;
	const projectedMonthlyKwh = (totalWatts / 1000) * 24 * 30;
	const projectedMonthlyCost = tariff.price !== null ? projectedMonthlyKwh * tariff.price : null;

	return {
		totalWatts,
		hourlyCost,
		currency: tariff.currency,
		tariff,
		todayKwh: Math.round(totals.todayKwh * 100) / 100,
		todayCost: tariff.price !== null ? Math.round(totals.todayCost * 100) / 100 : null,
		monthKwh: Math.round(totals.monthKwh * 100) / 100,
		monthCost: tariff.price !== null ? Math.round(totals.monthCost * 100) / 100 : null,
		projectedMonthlyKwh: Math.round(projectedMonthlyKwh * 10) / 10,
		projectedMonthlyCost:
			projectedMonthlyCost !== null ? Math.round(projectedMonthlyCost * 100) / 100 : null,
		sources: sorted.map((item) => ({
			...item,
			share: totalWatts > 0 ? Math.round((item.watts / totalWatts) * 100) : 0,
			dailyCost:
				tariff.price !== null
					? Math.round((item.watts / 1000) * 24 * tariff.price * 100) / 100
					: null
		})),
		history: { rangeHours, points: history }
	};
}
