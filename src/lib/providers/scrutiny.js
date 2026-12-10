/**
 * Scrutiny : les disques qu'il surveille (`/api/summary`), dans la forme commune de `disks.js`.
 * `device_status` : 0 sain, 1 SMART en échec, 2 seuils de Scrutiny dépassés, 3 les deux.
 */

import { t } from '#lib/i18n/t.js';

/** @type {Record<number, string>} */
const REASONS = {
	1: 'SMART en échec',
	2: 'seuils de Scrutiny dépassés',
	3: 'SMART et seuils en échec'
};

/**
 * @param {any} body
 * @returns {import('./disks.js').Disk[]}
 */
export function mapScrutiny(body) {
	const summary = body?.data?.summary;
	/** @type {any[]} */
	const entries = summary && typeof summary === 'object' ? Object.values(summary) : [];
	// Plusieurs machines : le disque porte le nom de la sienne.
	const hosts = new Set(entries.map((entry) => entry?.device?.host_id).filter(Boolean));
	return entries
		.filter((entry) => entry?.device?.device_name)
		.map(({ device, smart }) => {
			const status = Number(device.device_status) || 0;
			const temp = Number(smart?.temp);
			return {
				name:
					hosts.size > 1 && device.host_id
						? `${device.host_id}/${device.device_name}`
						: String(device.device_name),
				model: String(device.model_name ?? '').trim(),
				health: /** @type {'ok' | 'failed'} */ (status ? 'failed' : 'ok'),
				...(status ? { reason: REASONS[status] ? t(REASONS[status]) : t('en échec') } : {}),
				temp: Number.isFinite(temp) && temp > 0 ? temp : null,
				wear: null
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
}

/**
 * @param {{ url: string, insecure?: boolean }} config
 * @param {ReturnType<typeof import('./json.js').jsonClient>} json
 */
export function createScrutiny(config, json) {
	const url = `${config.url.replace(/\/+$/, '')}/api/summary`;
	return async () => ({
		volumes: [],
		disks: mapScrutiny(await json(url, { label: 'Scrutiny', insecure: config.insecure }))
	});
}
