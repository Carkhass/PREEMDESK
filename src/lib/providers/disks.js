import { t } from '#lib/i18n/t.js';
/**
 * Les disques physiques de la carte Stockage, de quelque source qu'ils viennent, sous une forme commune :
 * `{ name, model, health, reason, temp, wear }`. `health` vaut `ok`, `failed`, ou `null` quand la source ne
 * le dit pas ; `wear`, l'usure d'un SSD en % de sa durée de vie, `null` pour un disque dur ; `temp` en °C.
 *
 * @typedef {{ name: string, model: string, health: 'ok' | 'failed' | null, reason?: string, temp: number | null, wear: number | null }} Disk
 */

/** @param {unknown} value */
const number = (value) => {
	const n = typeof value === 'string' && value.trim() ? Number(value) : value;
	return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/**
 * Proxmox (`/nodes/{n}/disks/list`) : le verdict SMART (`PASSED`, `OK` pour un NVMe, `FAILED`) et la vie
 * restante d'un SSD (`wearout`, 100 = neuf). Pas de température : Proxmox ne la donne pas ici.
 * @param {any} list
 * @returns {Disk[]}
 */
export function mapProxmoxDisks(list) {
	return (Array.isArray(list) ? list : [])
		.filter((disk) => disk?.devpath)
		.map((disk) => {
			const health = String(disk.health ?? '').toUpperCase();
			const left = number(disk.wearout);
			const failed = health !== '' && !['PASSED', 'OK', 'UNKNOWN'].includes(health);
			return {
				name: String(disk.devpath).replace(/^\/dev\//, ''),
				model: String(disk.model ?? '').trim(),
				health: failed ? 'failed' : health === 'PASSED' || health === 'OK' ? 'ok' : null,
				...(failed ? { reason: `SMART : ${health.toLowerCase()}` } : {}),
				temp: null,
				wear: left === null ? null : Math.max(0, Math.min(100, 100 - left))
			};
		});
}

/**
 * Une alerte critique par disque en défaut : il meurt peut-être, une sauvegarde presse.
 * @param {{ source: string, disks?: Disk[] | null }[]} groups Les disques de chaque source, au nom de la source.
 */
export function diskAlerts(groups) {
	return groups.flatMap(({ source, disks }) =>
		(disks ?? [])
			.filter((disk) => disk.health === 'failed')
			.map((disk) => ({
				id: `disk-smart:${source}:${disk.name}`,
				title: t('alert.disk.failed', { name: disk.name, source }),
				meta: [disk.reason, disk.model].filter(Boolean).join(' · '),
				severity: /** @type {const} */ ('critical')
			}))
	);
}
