/**
 * Les sauvegardes du YAML, sans disque : leur nom de fichier, et lesquelles garder. Le nom porte tout ce
 * qu'il faut savoir (date, cause ou nom choisi), sans fichier d'index à tenir à jour.
 * `20261121-143005-123--auto--<base64url de {"cause":"layout"}>.yaml`
 * `20261121-143005-123--named--<base64url de {"name":"Avant refonte"}>.yaml`
 */

/** Les sauvegardes automatiques gardées d'office : les plus récentes… */
export const KEEP_RECENT = 20;
/** …plus la dernière de chaque jour, sur ce nombre de jours. */
export const KEEP_DAYS = 14;
export const MAX_NAME_LENGTH = 60;

/**
 * @typedef {{ file: string, at: number, kind: 'auto' | 'named', cause?: string, name?: string }} Backup
 */

const pad = (/** @type {number} */ n, size = 2) => String(n).padStart(size, '0');

/**
 * @param {number} at
 * @param {'auto' | 'named'} kind
 * @param {{ cause?: string, name?: string }} meta
 */
export function backupFileName(at, kind, meta) {
	const d = new Date(at);
	const stamp = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}-${pad(d.getUTCMilliseconds(), 3)}`;
	return `${stamp}--${kind}--${Buffer.from(JSON.stringify(meta)).toString('base64url')}.yaml`;
}

const FILE = /^(\d{8})-(\d{6})-(\d{3})--(auto|named)--([A-Za-z0-9_-]*)\.yaml$/;

/** Ce que dit un nom de fichier, ou null s'il n'est pas une sauvegarde. @param {string} file @returns {Backup | null} */
export function parseBackupName(file) {
	const match = FILE.exec(file);
	if (!match) return null;
	const [, day, time, ms, kind, encoded] = match;
	const at = Date.UTC(
		Number(day.slice(0, 4)),
		Number(day.slice(4, 6)) - 1,
		Number(day.slice(6, 8)),
		Number(time.slice(0, 2)),
		Number(time.slice(2, 4)),
		Number(time.slice(4, 6)),
		Number(ms)
	);
	/** @type {{ cause?: unknown, name?: unknown }} */
	let meta = {};
	try {
		meta = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) ?? {};
	} catch {
		// Un nom abîmé reste une sauvegarde, sans sa description.
	}
	return {
		file,
		at,
		kind: /** @type {'auto' | 'named'} */ (kind),
		...(typeof meta.cause === 'string' ? { cause: meta.cause } : {}),
		...(typeof meta.name === 'string' ? { name: meta.name.slice(0, MAX_NAME_LENGTH) } : {})
	};
}

/**
 * Les sauvegardes automatiques à supprimer : tout sauf les `KEEP_RECENT` plus récentes et la dernière
 * de chacun des `KEEP_DAYS` derniers jours. Les sauvegardes nommées ne se suppriment qu'à la main.
 * @param {Backup[]} backups
 * @param {number} now
 * @returns {string[]}
 */
export function backupsToPrune(backups, now) {
	const autos = backups.filter((b) => b.kind === 'auto').sort((a, b) => b.at - a.at);
	const keep = new Set(autos.slice(0, KEEP_RECENT).map((b) => b.file));
	const days = new Set();
	for (const backup of autos) {
		if (now - backup.at > KEEP_DAYS * 86_400_000) break;
		const day = new Date(backup.at).toISOString().slice(0, 10);
		if (days.has(day)) continue;
		days.add(day);
		keep.add(backup.file);
	}
	return autos.filter((b) => !keep.has(b.file)).map((b) => b.file);
}
