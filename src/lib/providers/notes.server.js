import { t } from '#lib/i18n/t.js';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { CONFIG_DIR } from '#lib/config/load.server.js';
import { MAX_NOTE_CHARS } from '#lib/notes.js';

/** La note a changé sur le disque depuis qu'elle a été ouverte (Obsidian, une autre fenêtre). */
export class NoteConflict extends Error {}

/**
 * Le dossier des notes : `notes/` à côté de la config, ou celui que nomme `notes.dir`, par exemple
 * un coffre Obsidian monté dans le conteneur. Un chemin relatif part du dossier de la config.
 * @param {any} config
 */
export const notesDir = (config) => resolve(CONFIG_DIR, config.notes?.dir ?? 'notes');

/** @param {string} root @param {string} candidate */
function isInside(root, candidate) {
	const rel = relative(root, candidate);
	return !!rel && !rel.startsWith('..') && !isAbsolute(rel);
}

/**
 * Le chemin d'une note, qui ne sort jamais de son dossier (liens symboliques compris).
 * @param {string} dir
 * @param {string} file
 */
function pathOf(dir, file) {
	const full = resolve(dir, file);
	if (!isInside(dir, full)) {
		throw new Error(t('Note hors de son dossier : {file}', { file }));
	}
	if (existsSync(dir)) {
		const realDir = realpathSync(dir);
		// Si le fichier ou un dossier parent existe déjà, vérifier qu'aucun symlink ne sort du coffre.
		let probe = full;
		while (!existsSync(probe) && probe !== dir) probe = dirname(probe);
		const realProbe = realpathSync(probe);
		if (realProbe !== realDir && !isInside(realDir, realProbe)) {
			throw new Error(t('Note hors de son dossier : {file}', { file }));
		}
	}
	return full;
}

/** @param {string} full @returns {number} 0 si le fichier n'existe pas encore. */
function mtimeOf(full) {
	try {
		return Math.round(statSync(full).mtimeMs);
	} catch (error) {
		if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return 0;
		throw error;
	}
}

/**
 * @param {string} dir
 * @param {string} file
 * @returns {{ text: string, mtime: number, tooBig?: boolean }} Une note absente est une note vide.
 */
export function readNote(dir, file) {
	const full = pathOf(dir, file);
	const mtime = mtimeOf(full);
	if (!mtime) return { text: '', mtime: 0 };
	// Un caractère UTF-8 pèse au plus 4 octets : au-delà, inutile de lire le fichier.
	if (statSync(full).size > MAX_NOTE_CHARS * 4) return { text: '', mtime, tooBig: true };
	const text = readFileSync(full, 'utf8');
	return text.length > MAX_NOTE_CHARS ? { text: '', mtime, tooBig: true } : { text, mtime };
}

/**
 * @param {string} dir
 * @param {string[]} files
 */
export const readNotes = (dir, files) =>
	Object.fromEntries(files.map((file) => [file, readNote(dir, file)]));

/**
 * Écrit une note d'un seul coup : le fichier est complet ou inchangé, jamais à moitié écrit.
 * @param {string} dir
 * @param {string} file
 * @param {string} text
 * @param {number} expected La date de la version ouverte.
 * @param {boolean} [force] Remplace une version plus récente, à la demande.
 * @returns {{ mtime: number }}
 */
export function writeNote(dir, file, text, expected, force = false) {
	const full = pathOf(dir, file);
	if (!force && mtimeOf(full) !== expected) throw new NoteConflict(file);
	mkdirSync(dirname(full), { recursive: true });
	// Un nom caché : Obsidian et ses synchronisations ne s'occupent pas des fichiers en point.
	const temporary = join(dirname(full), `.${basename(full)}.tmp`);
	writeFileSync(temporary, text, 'utf8');
	renameSync(temporary, full);
	return { mtime: mtimeOf(full) };
}
