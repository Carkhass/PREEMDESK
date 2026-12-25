import { basicAuth } from '#lib/sources/common.js';

/**
 * Normalise la lecture d'un module Shelly (Gen2/Gen3 `/rpc/Shelly.GetStatus` ou Gen1 `/status`).
 * @param {any} payload
 * @param {string} name
 */
export function mapShellyStatus(payload, name) {
	if (!payload || typeof payload !== 'object') return null;

	/** @type {{ channel: string, watts: number, voltage: number | null, totalWh: number | null }[]} */
	const channels = [];

	// Gen2 / Gen3 : clés switch:0, pm1:0, em1:0, em:0
	for (const [key, val] of Object.entries(payload)) {
		if (!val || typeof val !== 'object') continue;
		if (/^(?:switch|pm1|em1):\d+$/.test(key)) {
			const apower =
				typeof val.apower === 'number'
					? val.apower
					: typeof val.act_power === 'number'
						? val.act_power
						: null;
			if (apower === null) continue;
			channels.push({
				channel: key,
				watts: Math.max(0, apower),
				voltage: typeof val.voltage === 'number' ? val.voltage : null,
				totalWh: typeof val.aenergy?.total === 'number' ? val.aenergy.total : null
			});
		} else if (/^em:\d+$/.test(key) && typeof val.total_act_power === 'number') {
			channels.push({
				channel: key,
				watts: Math.max(0, val.total_act_power),
				voltage: typeof val.a_voltage === 'number' ? val.a_voltage : null,
				totalWh: null
			});
		}
	}

	// Gen1 : meters[] / emeters[]
	if (!channels.length) {
		const meters = Array.isArray(payload.meters) ? payload.meters : [];
		meters.forEach((/** @type {any} */ m, /** @type {number} */ i) => {
			if (typeof m?.power === 'number') {
				channels.push({
					channel: `meter:${i}`,
					watts: Math.max(0, m.power),
					voltage: null,
					totalWh: typeof m.total === 'number' ? m.total / 60 : null
				});
			}
		});
		const emeters = Array.isArray(payload.emeters) ? payload.emeters : [];
		emeters.forEach((/** @type {any} */ m, /** @type {number} */ i) => {
			if (typeof m?.power === 'number') {
				channels.push({
					channel: `emeter:${i}`,
					watts: Math.max(0, m.power),
					voltage: typeof m.voltage === 'number' ? m.voltage : null,
					totalWh: typeof m.total === 'number' ? m.total : null
				});
			}
		});
	}

	if (!channels.length) return null;
	const watts = Math.round(channels.reduce((sum, ch) => sum + ch.watts, 0) * 10) / 10;
	const voltage = channels.find((ch) => ch.voltage !== null)?.voltage ?? null;
	return { name, watts, voltage, channels };
}

/**
 * @param {{ url: string, key?: string, insecure?: boolean }} config
 * @param {(url: string, options?: Record<string, any>) => Promise<any>} json
 */
export function createShelly(config, json) {
	const base = config.url.replace(/\/+$/, '');
	const headers = config.key ? { Authorization: basicAuth('admin', config.key) } : {};
	const insecure = Boolean(config.insecure);
	return async (name = 'shelly') => {
		try {
			const rpc = await json(`${base}/rpc/Shelly.GetStatus`, {
				headers,
				insecure,
				label: 'Shelly'
			});
			const mapped = mapShellyStatus(rpc, name);
			if (mapped) return mapped;
		} catch {
			// Repli Gen1 ci-dessous.
		}
		const gen1 = await json(`${base}/status`, { headers, insecure, label: 'Shelly' });
		return mapShellyStatus(gen1, name);
	};
}
