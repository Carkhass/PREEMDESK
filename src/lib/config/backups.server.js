import { t } from '#lib/i18n/t.js';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	MAX_NAME_LENGTH,
	backupFileName,
	backupsToPrune,
	parseBackupName
} from './backups.js';
import { CONFIG_DIR, CONFIG_PATH } from './load.server.js';

/**
 * À côté de la config (le volume `/data` en Docker) : jamais dans l'image ni dans git. Une fonction :
 * `load.server.js` importe ce module avant d'avoir défini `CONFIG_DIR`.
 */
const backupDir = () => join(CONFIG_DIR, 'backups');

/** @returns {import('./backups.js').Backup[]} Les plus récentes d'abord. */
export function listBackups() {
	let files;
	try {
		files = readdirSync(backupDir());
	} catch {
		return [];
	}
	return files
		.map(parseBackupName)
		.filter((backup) => backup !== null)
		.sort((a, b) => b.at - a.at);
}

/** Le texte d'une sauvegarde, ou null : seul un nom de sauvegarde de ce dossier est lu. @param {string} file */
export function readBackup(file) {
	if (!parseBackupName(file)) return null;
	try {
		return readFileSync(join(backupDir(), file), 'utf8');
	} catch {
		return null;
	}
}

/** @param {string} file */
export function deleteBackup(file) {
	if (!parseBackupName(file)) return false;
	rmSync(join(backupDir(), file), { force: true });
	return true;
}

/**
 * Garde la version en place avant qu'une écriture ne la remplace. Rien si l'écriture ne change rien, ni
 * si elle est identique à la dernière sauvegarde automatique ; puis les plus anciennes s'en vont.
 * @param {string} cause Ce qui écrit : interface, appearance, sources, services, notify, yaml, restore.
 * @param {string} next Ce qui va être écrit.
 */
export function backupCurrent(cause, next) {
	try {
		const text = readFileSync(CONFIG_PATH, 'utf8');
		if (text === next) return;
		const backups = listBackups();
		const latest = backups.find((b) => b.kind === 'auto');
		if (latest && readBackup(latest.file) === text) return;
		mkdirSync(backupDir(), { recursive: true });
		const now = Date.now();
		writeFileSync(join(backupDir(), backupFileName(now, 'auto', { cause })), text, { mode: 0o600 });
		for (const file of backupsToPrune(listBackups(), now)) deleteBackup(file);
	} catch (error) {
		// Une sauvegarde manquée n'empêche pas l'écriture : le `.bak` reste.
		console.error(
			t('[preemdesk] sauvegarde du YAML manquée : {error}', { error: error instanceof Error ? error.message : error })
		);
	}
}

/** Une copie nommée de la version en place, que la rotation ne touche pas. @param {string} name */
export function saveNamedBackup(name) {
	const clean = name.trim().slice(0, MAX_NAME_LENGTH);
	mkdirSync(backupDir(), { recursive: true });
	const file = backupFileName(Date.now(), 'named', { name: clean });
	writeFileSync(join(backupDir(), file), readFileSync(CONFIG_PATH, 'utf8'), { mode: 0o600 });
	return parseBackupName(file);
}
