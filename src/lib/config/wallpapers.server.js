import { t } from '#lib/i18n/t.js';
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import {
	checkWallpaper,
	isWallpaperName,
	MAX_WALLPAPERS,
	sanitizeWallpaperName,
	thumbProblem,
	uniqueWallpaperName,
	WALLPAPER_TYPES,
	wallpaperType
} from '#lib/theme/wallpaper.js';
import { getConfig, saveEdits, WALLPAPER_DIR } from './load.server.js';

/** Les vignettes, sous le nom de leur image : `thumbs/fond.jpg` peut contenir du WebP. */
const THUMB_DIR = join(WALLPAPER_DIR, 'thumbs');
/** @param {string} name */
const thumbPath = (name) => join(THUMB_DIR, name);

/** Les images rangées, la plus récente d'abord. Tout fichier au nom inattendu est ignoré. */
export function listWallpapers() {
	/** @type {string[]} */
	let names;
	try {
		names = readdirSync(WALLPAPER_DIR).filter(isWallpaperName);
	} catch {
		return [];
	}
	return names
		.map((name) => {
			const { size, mtimeMs } = statSync(join(WALLPAPER_DIR, name));
			return { name, size, mtimeMs };
		})
		.sort((a, b) => b.mtimeMs - a.mtimeMs)
		.map(({ name, size }) => ({ name, size, thumb: existsSync(thumbPath(name)) }));
}

/**
 * Range une image après l'avoir lue : format réel, taille, dimensions, nom assaini.
 * @param {Uint8Array} bytes
 * @param {string} original Nom d'origine, seulement pour en tirer un nom lisible.
 * @returns {{ name: string, error: null } | { name: null, error: string, status: number }}
 */
export function addWallpaper(bytes, original) {
	const { info, error } = checkWallpaper(bytes);
	if (!info) return { name: null, error, status: 415 };
	const existing = listWallpapers().map((item) => item.name);
	if (existing.length >= MAX_WALLPAPERS) {
		return {
			name: null,
			error: t("Déjà {MAX_WALLPAPERS} fonds : retires-en un avant d'en ajouter.", { MAX_WALLPAPERS }),
			status: 409
		};
	}
	const name = uniqueWallpaperName(
		sanitizeWallpaperName(original, WALLPAPER_TYPES[info.type]),
		existing
	);
	mkdirSync(WALLPAPER_DIR, { recursive: true });
	const temporary = join(WALLPAPER_DIR, `.${name}.tmp`);
	writeFileSync(temporary, bytes);
	renameSync(temporary, join(WALLPAPER_DIR, name));
	return { name, error: null };
}

/**
 * Lit une image pour la servir.
 * @param {string} name
 */
export function readWallpaper(name) {
	const type = isWallpaperName(name) ? wallpaperType(name) : null;
	if (!type) return null;
	const path = join(WALLPAPER_DIR, name);
	try {
		const { size, mtimeMs } = statSync(path);
		return { type, tag: `"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}"`, path };
	} catch {
		return null;
	}
}

/** @param {string} path */
export const wallpaperBytes = (path) => readFileSync(path);

/**
 * Range la vignette d'une image ajoutée, après l'avoir vérifiée.
 * @param {string} name
 * @param {Uint8Array} bytes
 * @returns {string | null} Ce qui ne va pas, ou `null`.
 */
export function saveThumb(name, bytes) {
	if (!readWallpaper(name)) return t('Fond introuvable.');
	const problem = thumbProblem(bytes);
	if (problem) return problem;
	mkdirSync(THUMB_DIR, { recursive: true });
	const temporary = join(THUMB_DIR, `.${name}.tmp`);
	writeFileSync(temporary, bytes);
	renameSync(temporary, thumbPath(name));
	return null;
}

/**
 * La vignette rangée d'une image, et son format lu dans le contenu.
 * @param {string} name
 */
export function readThumb(name) {
	if (!readWallpaper(name)) return null;
	try {
		const bytes = readFileSync(thumbPath(name));
		const { info } = checkWallpaper(bytes);
		return info ? { bytes, type: info.type } : null;
	} catch {
		return null;
	}
}

/**
 * Retire une image. Si le YAML la désignait, il l'oublie aussi : il ne pointe jamais vers un fichier absent.
 * @param {string} name
 * @returns {{ removed: boolean, revision: number | null }}
 */
export function removeWallpaper(name) {
	if (!readWallpaper(name)) return { removed: false, revision: null };
	rmSync(join(WALLPAPER_DIR, name), { force: true });
	rmSync(thumbPath(name), { force: true });
	if (getConfig().config.appearance?.wallpaper !== name) return { removed: true, revision: null };
	const { errors, revision } = saveEdits({ appearance: { wallpaper: '' } });
	return { removed: true, revision: errors.length ? null : revision };
}
