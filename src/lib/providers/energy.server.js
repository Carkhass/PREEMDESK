import { t } from '#lib/i18n/t.js';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HISTORY_DIR } from '#lib/history/recorder.server.js';

const TOTALS_PATH = join(HISTORY_DIR, 'energy-totals.json');
const SAVE_MS = 5 * 60_000;
const MAX_STEP_MS = 15 * 60_000;

/**
 * Cumuls journaliers et mensuels d'énergie (kWh et coût) gardés dans `/data/history/energy-totals.json`.
 * @type {{ __preemdeskEnergy?: { state: any, loaded: boolean, lastSave: number } }}
 */
const holder = /** @type {any} */ (globalThis);

/** @param {number} ts */
const dayOf = (ts) => {
	const d = new Date(ts);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** @param {number} ts */
const monthOf = (ts) => dayOf(ts).slice(0, 7);

function loadState(now = Date.now()) {
	const box = (holder.__preemdeskEnergy ??= { state: null, loaded: false, lastSave: 0 });
	if (box.loaded && box.state) return box.state;
	box.loaded = true;
	try {
		const raw = JSON.parse(readFileSync(TOTALS_PATH, 'utf8'));
		if (raw && typeof raw === 'object') {
			box.state = raw;
			return box.state;
		}
	} catch {
		// Premier démarrage ou pas encore d'historique.
	}
	box.state = {
		dayKey: dayOf(now),
		monthKey: monthOf(now),
		todayKwh: 0,
		todayCost: 0,
		monthKwh: 0,
		monthCost: 0,
		lastAt: null
	};
	return box.state;
}

/** @param {any} state @param {number} [now] */
function rollover(state, now = Date.now()) {
	const dKey = dayOf(now);
	const mKey = monthOf(now);
	if (state.dayKey !== dKey) {
		state.dayKey = dKey;
		state.todayKwh = 0;
		state.todayCost = 0;
	}
	if (state.monthKey !== mKey) {
		state.monthKey = mKey;
		state.monthKwh = 0;
		state.monthCost = 0;
	}
}

export function saveEnergyTotals(force = false, now = Date.now()) {
	const box = holder.__preemdeskEnergy;
	if (!box?.state) return;
	if (!force && now - box.lastSave < SAVE_MS) return;
	box.lastSave = now;
	try {
		mkdirSync(HISTORY_DIR, { recursive: true });
		writeFileSync(`${TOTALS_PATH}.tmp`, JSON.stringify(box.state));
		renameSync(`${TOTALS_PATH}.tmp`, TOTALS_PATH);
	} catch (error) {
		console.error(
			t('[preemdesk] énergie : écriture impossible ({error})', {
				error: error instanceof Error ? error.message : error
			})
		);
	}
}

/**
 * Ajoute l'intervalle écoulé depuis la dernière mesure (borné à 15 min pour éviter tout saut après redémarrage).
 * @param {number} watts
 * @param {number | null} pricePerKwh
 * @param {number} [now]
 */
export function recordEnergySample(watts, pricePerKwh, now = Date.now()) {
	const state = loadState(now);
	rollover(state, now);
	if (
		typeof state.lastAt === 'number' &&
		now > state.lastAt &&
		Number.isFinite(watts) &&
		watts >= 0
	) {
		const dtMs = Math.min(MAX_STEP_MS, now - state.lastAt);
		const kwh = (watts / 1000) * (dtMs / 3_600_000);
		state.todayKwh += kwh;
		state.monthKwh += kwh;
		if (typeof pricePerKwh === 'number' && Number.isFinite(pricePerKwh) && pricePerKwh >= 0) {
			const cost = kwh * pricePerKwh;
			state.todayCost += cost;
			state.monthCost += cost;
		}
	}
	state.lastAt = now;
	saveEnergyTotals(false, now);
	return {
		todayKwh: state.todayKwh,
		todayCost: state.todayCost,
		monthKwh: state.monthKwh,
		monthCost: state.monthCost
	};
}

/** @param {number} [now] */
export function readEnergyTotals(now = Date.now()) {
	const state = loadState(now);
	rollover(state, now);
	return {
		todayKwh: state.todayKwh,
		todayCost: state.todayCost,
		monthKwh: state.monthKwh,
		monthCost: state.monthCost
	};
}
