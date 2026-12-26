import { formatBytes } from '#lib/format.js';
import { t } from '#lib/i18n/t.js';
/**
 * Les disques physiques de la carte Stockage, de quelque source qu'ils viennent, sous une forme commune :
 * `{ name, model, health, reason, temp, wear, size?, kind? }`. `health` vaut `ok`, `failed`, ou `null` quand la source ne
 * le dit pas ; `wear`, l'usure d'un SSD en % de sa durée de vie, `null` pour un disque dur ; `temp` en °C.
 *
 * @typedef {{ name: string, model: string, health: 'ok' | 'failed' | null, reason?: string, temp: number | null, wear: number | null, size?: string, kind?: string }} Disk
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
			const size = number(disk.size);
			const kind =
				typeof disk.type === 'string' && disk.type.trim() ? disk.type.trim().toUpperCase() : '';
			return {
				name: String(disk.devpath).replace(/^\/dev\//, ''),
				model: String(disk.model ?? '').trim(),
				health: failed ? 'failed' : health === 'PASSED' || health === 'OK' ? 'ok' : null,
				...(failed
					? { reason: t('{name} : {message}', { name: 'SMART', message: health.toLowerCase() }) }
					: {}),
				temp: null,
				wear: left === null ? null : Math.max(0, Math.min(100, 100 - left)),
				...(size ? { size: formatBytes(size) } : {}),
				...(kind ? { kind } : {})
			};
		});
}

/** Ce que Proxmox pose sur une partition sans dire combien il en occupe : on la compte pleine. */
const WHOLE = new Set(['BIOS boot', 'EFI', 'ZFS reserved', 'swap']);
/** Ce qui n'est pas un système de fichiers qu'un stockage en dossier pourrait monter. */
const NOT_FS = new Set(['LVM', 'ZFS', 'partitions', 'Device Mapper', ...WHOLE]);
/** Un stockage en dossier se reconnaît à sa taille : celle de sa partition, moins le système de fichiers. */
const FS_SHARE = 0.9;
/** Une partition inconnue plus petite que cette part du disque compte pleine, plutôt que de taire le disque. */
const SMALL = 0.02;

/** @param {unknown} path */
const base = (path) => String(path ?? '').replace(/^.*\//, '');

/**
 * Les feuilles d'un arbre ZFS (`/disks/zfs/{pool}`) : les disques ou partitions du pool.
 * @param {any} node
 * @returns {any[]}
 */
const leaves = (node) =>
	node?.children?.length ? node.children.flatMap(leaves) : node?.name ? [node] : [];

/**
 * Le remplissage de chaque disque physique d'un nœud Proxmox, en %. L'API ne le donne pas : il se déduit de
 * ce que porte chaque partition. Un groupe LVM, ce qu'il a alloué moins le vide de ses pools fins et de la
 * racine ; un pool ZFS, sa part occupée ; une partition montée en stockage dossier, le remplissage de ce
 * stockage ; amorçage, EFI et swap, pleins. Un disque dont une partition ne se relie à rien a `pct: null`.
 * @param {{ disks: any, lvm?: any, thin?: any[], zfs?: { pool: any, tree: any }[], storages?: any[], rootfs?: any }} input
 *   `disks/list?include-partitions=1`, `disks/lvm`, `disks/lvmthin`, chaque pool de `disks/zfs` et son arbre,
 *   `/nodes/{n}/storage`, et `rootfs` de `/nodes/{n}/status`.
 * @returns {{ name: string, pct: number | null }[]}
 */
export function proxmoxDiskFill({ disks, lvm, thin = [], zfs = [], storages = [], rootfs }) {
	const list = (Array.isArray(disks) ? disks : []).filter((disk) => disk?.devpath);
	/** Octets occupés par appareil (`/dev/sda3`). @type {Map<string, number>} */
	const occupied = new Map();
	const groups = /** @type {any[]} */ (lvm?.children ?? []);
	for (const group of groups) {
		const allocated = (number(group.size) ?? 0) - (number(group.free) ?? 0);
		const thinFree = thin
			.filter((pool) => pool?.vg === group.name)
			.reduce(
				(sum, pool) => sum + Math.max(0, (number(pool.lv_size) ?? 0) - (number(pool.used) ?? 0)),
				0
			);
		// shortcut: la racine est supposée dans le groupe « pve » de l'installeur ; ailleurs, elle compte pleine.
		const rootFree =
			group.name === 'pve'
				? Math.max(0, (number(rootfs?.total) ?? 0) - (number(rootfs?.used) ?? 0))
				: 0;
		const used = Math.max(0, allocated - thinFree - rootFree);
		for (const pv of group.children ?? []) {
			const taken = (number(pv.size) ?? 0) - (number(pv.free) ?? 0);
			occupied.set(pv.name, allocated > 0 ? (used * taken) / allocated : 0);
		}
	}
	/** La part occupée de chaque pool ZFS, au nom de chacun de ses disques. @type {Map<string, number>} */
	const pooled = new Map();
	for (const { pool, tree } of zfs) {
		const size = number(pool?.size);
		if (!size) continue;
		for (const leaf of leaves(tree)) pooled.set(base(leaf.name), (number(pool.alloc) ?? 0) / size);
	}
	// La racine dans « pve » : le stockage `local`, qui y vit, ne doit pas se reconnaître dans une partition.
	const rootInLvm = groups.some((group) => group.name === 'pve');
	const folders = storages.filter(
		(item) =>
			item?.type === 'dir' &&
			!item.shared &&
			number(item.total) &&
			!(rootInLvm && item.total === rootfs?.total)
	);
	for (const piece of list) {
		const size = number(piece.size);
		if (!size || !piece.mounted || NOT_FS.has(piece.used) || occupied.has(piece.devpath)) continue;
		const fit = folders
			.filter((item) => item.total <= size && item.total >= size * FS_SHARE)
			.sort((a, b) => b.total - a.total)[0];
		if (!fit) continue;
		folders.splice(folders.indexOf(fit), 1);
		occupied.set(piece.devpath, (size * (number(fit.used) ?? 0)) / fit.total);
	}

	/**
	 * @param {any} piece Une partition, ou le disque entier s'il n'en a pas
	 * @param {any} disk
	 * @returns {number | null}
	 */
	function bytesOf(piece, disk) {
		const size = number(piece.size) ?? 0;
		if ((number(piece.osdid) ?? -1) >= 0) return null;
		if (occupied.has(piece.devpath)) return /** @type {number} */ (occupied.get(piece.devpath));
		// Un pool nomme ses disques par `sda3`, par leur lien by-id (`ata-…-part3`), ou par le disque entier.
		const index = String(piece.devpath).match(/(\d+)$/)?.[1];
		const id = base(disk.by_id_link);
		const names = [base(piece.devpath), base(disk.devpath), id, id && `${id}-part${index}`];
		const fill = names
			.map((name) => name && pooled.get(name))
			.find((value) => typeof value === 'number');
		if (fill != null) return size * fill;
		if (WHOLE.has(piece.used)) return size;
		return piece.used ? null : 0;
	}

	return list
		.filter((disk) => disk.type !== 'partition')
		.map((disk) => {
			const size = number(disk.size);
			const children = list.filter((piece) => piece.parent === disk.devpath);
			let used = 0;
			for (const piece of children.length ? children : [disk]) {
				const bytes = bytesOf(piece, disk);
				if (bytes === null && (number(piece.size) ?? 0) > (size ?? 0) * SMALL)
					return { name: base(disk.devpath), pct: null };
				used += bytes ?? number(piece.size) ?? 0;
			}
			return { name: base(disk.devpath), pct: size ? Math.min(100, (used / size) * 100) : null };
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
