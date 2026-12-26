import { t } from '#lib/i18n/t.js';

/**
 * Fonds d'écran personnels : ce qui se vérifie sans disque ni réseau. Le serveur range les fichiers,
 * le YAML retient le nom choisi (`appearance.wallpaper`), le navigateur ne reçoit que ce nom.
 */

/** Un fond tient en mémoire sans peine, même sur une petite machine. */
export const MAX_WALLPAPER_BYTES = 16 * 1024 * 1024;
/** Au-delà, une image décodée pèse des centaines de Mo : 8192 px couvrent la 8K et l'ultra-large. */
export const MAX_WALLPAPER_SIDE = 8192;
/** Le dossier ne grossit pas sans fin. */
export const MAX_WALLPAPERS = 30;
/**
 * La vignette d'une image ajoutée : faite par le navigateur (un canvas suffit, le serveur n'a aucune
 * bibliothèque d'images), vérifiée par le serveur, qui la range à côté.
 */
export const THUMB_WIDTH = 384;
export const MAX_THUMB_BYTES = 256 * 1024;
export const MAX_THUMB_SIDE = 640;

/**
 * Une vignette acceptable : une vraie image, fixe, petite.
 * @param {Uint8Array} bytes
 * @returns {string | null} Ce qui ne va pas, ou `null`.
 */
export function thumbProblem(bytes) {
	if (bytes.length > MAX_THUMB_BYTES) return t('Vignette trop lourde.');
	const { info, error } = checkWallpaper(bytes);
	if (!info) return error;
	if (info.width > MAX_THUMB_SIDE || info.height > MAX_THUMB_SIDE)
		return t('Vignette trop grande.');
	return null;
}

/** Formats acceptés et leur extension. Ni GIF ni SVG : l'un bouge, l'autre peut porter du script. */
export const WALLPAPER_TYPES = /** @type {const} */ ({
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp'
});

/** Nom tel qu'il est rangé : minuscules, chiffres et tirets, puis l'extension du format détecté. */
export const WALLPAPER_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:jpg|png|webp)$/;

const MAX_STEM = 60;

/** @param {string} name */
export const isWallpaperName = (name) => name.length <= MAX_STEM + 5 && WALLPAPER_NAME.test(name);

/**
 * Les fonds livrés avec Preemdesk, dans `static/wallpapers` (WebP, 2560 px, et leur vignette) : on les
 * choisit par leur nom, sans extension, ce qui les distingue des images ajoutées. Le libellé se lit à
 * l'usage, dans la langue de l'interface.
 */
export const NATIVE_WALLPAPERS = /** @type {const} */ ([
	{ id: 'circuit', label: 'circuit' },
	{
		id: 'synthetic',
		get label() {
			return t('métal');
		}
	},
	{
		id: 'mesh',
		get label() {
			return t('vague');
		}
	},
	{
		id: 'city-bokeh',
		get label() {
			return t('ville floue');
		}
	},
	{
		id: 'cybercity-bokeh',
		get label() {
			return t('mégapole');
		}
	}
]);

/** @param {string} name */
export const isNativeWallpaper = (name) => NATIVE_WALLPAPERS.some((item) => item.id === name);

/** Un fond qu'on peut choisir : livré, ou ajouté. @param {string} name */
export const isWallpaperChoice = (name) => isNativeWallpaper(name) || isWallpaperName(name);

/**
 * Adresse de l'image : les fonds livrés sont des fichiers statiques, les ajoutés passent par
 * `/api/wallpapers/[name]`.
 * @param {string} name
 */
export const wallpaperUrl = (name) =>
	isNativeWallpaper(name)
		? `/wallpapers/${name}.webp`
		: `/api/wallpapers/${encodeURIComponent(name)}`;

/**
 * La vignette d'un fond : celle livrée, celle rangée pour une image ajoutée, sinon l'image elle-même.
 * @param {string} name
 * @param {boolean} [stored] Une vignette est rangée pour cette image ajoutée.
 */
export const wallpaperThumb = (name, stored = false) =>
	isNativeWallpaper(name)
		? `/wallpapers/thumbs/${name}.webp`
		: stored
			? `${wallpaperUrl(name)}/thumb`
			: wallpaperUrl(name);

/**
 * Type d'un fichier d'après son nom rangé.
 * @param {string} name
 * @returns {keyof typeof WALLPAPER_TYPES | null}
 */
export function wallpaperType(name) {
	const extension = name.split('.').pop();
	const found = Object.entries(WALLPAPER_TYPES).find(([, ext]) => ext === extension);
	return found ? /** @type {keyof typeof WALLPAPER_TYPES} */ (found[0]) : null;
}

/**
 * Nom propre tiré du nom d'origine : accents retirés, tout le reste devient des tirets. L'extension
 * vient du format réellement lu, jamais de celle annoncée.
 * @param {string} original
 * @param {string} extension
 */
export function sanitizeWallpaperName(original, extension) {
	const base = String(original ?? '')
		.split(/[/\\]/)
		.pop()
		?.replace(/\.[^.]*$/, '');
	const stem = (base ?? '')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.slice(0, MAX_STEM)
		.replace(/^-+|-+$/g, '');
	return `${stem || 'fond'}.${extension}`;
}

/**
 * Le premier nom libre : `ville.jpg`, puis `ville-2.jpg`, `ville-3.jpg`…
 * @param {string} name
 * @param {Iterable<string>} taken
 */
export function uniqueWallpaperName(name, taken) {
	const used = new Set(taken);
	if (!used.has(name)) return name;
	const dot = name.lastIndexOf('.');
	const stem = name.slice(0, dot).slice(0, MAX_STEM - 4);
	const extension = name.slice(dot);
	for (let i = 2; ; i++) {
		const candidate = `${stem}-${i}${extension}`;
		if (!used.has(candidate)) return candidate;
	}
}

/** @param {Uint8Array} bytes @param {number} at */
const u16be = (bytes, at) => (bytes[at] << 8) | bytes[at + 1];
/** @param {Uint8Array} bytes @param {number} at */
const u32be = (bytes, at) => u16be(bytes, at) * 0x10000 + u16be(bytes, at + 2);
/** @param {Uint8Array} bytes @param {number} at */
const u24le = (bytes, at) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
/** @param {Uint8Array} bytes @param {number} at */
const u32le = (bytes, at) => u24le(bytes, at) + bytes[at + 3] * 0x1000000;
/** @param {Uint8Array} bytes @param {number} at @param {number} length */
const ascii = (bytes, at, length) => String.fromCharCode(...bytes.subarray(at, at + length));

/**
 * @typedef {{ type: keyof typeof WALLPAPER_TYPES, width: number, height: number, animated: boolean }} ImageInfo
 */

/** @param {Uint8Array} bytes @returns {ImageInfo | null} */
function readPng(bytes) {
	const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
	if (bytes.length < 33 || signature.some((b, i) => bytes[i] !== b)) return null;
	if (ascii(bytes, 12, 4) !== 'IHDR') return null;
	// Une image animée (APNG) annonce `acTL` avant ses données.
	let animated = false;
	for (let at = 8; at + 8 <= bytes.length;) {
		const length = u32be(bytes, at);
		const kind = ascii(bytes, at + 4, 4);
		if (kind === 'acTL') animated = true;
		if (kind === 'IDAT' || kind === 'IEND') break;
		at += 12 + length;
	}
	return { type: 'image/png', width: u32be(bytes, 16), height: u32be(bytes, 20), animated };
}

/** @param {Uint8Array} bytes @returns {ImageInfo | null} */
function readJpeg(bytes) {
	if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
	for (let at = 2; at + 9 < bytes.length;) {
		if (bytes[at] !== 0xff) return null;
		const marker = bytes[at + 1];
		// Octets de remplissage, puis marqueurs sans longueur.
		if (marker === 0xff) {
			at += 1;
			continue;
		}
		if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
			at += 2;
			continue;
		}
		// SOF0 à SOF15, hors DHT (C4), JPG (C8) et DAC (CC) : la taille de l'image.
		if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
			return {
				type: 'image/jpeg',
				height: u16be(bytes, at + 5),
				width: u16be(bytes, at + 7),
				animated: false
			};
		}
		if (marker === 0xd9 || marker === 0xda) return null;
		at += 2 + u16be(bytes, at + 2);
	}
	return null;
}

/** @param {Uint8Array} bytes @returns {ImageInfo | null} */
function readWebp(bytes) {
	if (bytes.length < 30 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') {
		return null;
	}
	const chunk = ascii(bytes, 12, 4);
	if (chunk === 'VP8 ') {
		if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
		const width = ((bytes[27] << 8) | bytes[26]) & 0x3fff;
		const height = ((bytes[29] << 8) | bytes[28]) & 0x3fff;
		return { type: 'image/webp', width, height, animated: false };
	}
	if (chunk === 'VP8L') {
		if (bytes[20] !== 0x2f) return null;
		const bits = u32le(bytes, 21);
		return {
			type: 'image/webp',
			width: (bits & 0x3fff) + 1,
			height: ((bits >>> 14) & 0x3fff) + 1,
			animated: false
		};
	}
	if (chunk === 'VP8X') {
		return {
			type: 'image/webp',
			width: u24le(bytes, 24) + 1,
			height: u24le(bytes, 27) + 1,
			animated: (bytes[20] & 0x02) !== 0
		};
	}
	return null;
}

/**
 * Lit l'en-tête d'un fichier : son vrai format et sa taille, quoi qu'en disent son nom ou son type annoncé.
 * @param {Uint8Array} bytes
 * @returns {ImageInfo | null}
 */
export function readImageInfo(bytes) {
	return readPng(bytes) ?? readJpeg(bytes) ?? readWebp(bytes);
}

/**
 * Le motif du refus, ou `null` si le fichier peut servir de fond.
 * @param {Uint8Array} bytes
 * @returns {{ info: ImageInfo, error: null } | { info: null, error: string }}
 */
export function checkWallpaper(bytes) {
	if (!bytes.length) return { info: null, error: t('Fichier vide.') };
	if (bytes.length > MAX_WALLPAPER_BYTES) {
		return {
			info: null,
			error: t('Image trop lourde : {MAX_WALLPAPER_BYTES} Mo au plus.', {
				MAX_WALLPAPER_BYTES: MAX_WALLPAPER_BYTES / 1024 / 1024
			})
		};
	}
	const info = readImageInfo(bytes);
	if (!info) return { info: null, error: t('Ce fichier n’est pas une image JPEG, PNG ou WebP.') };
	if (!info.width || !info.height) return { info: null, error: t('Image illisible.') };
	if (info.width > MAX_WALLPAPER_SIDE || info.height > MAX_WALLPAPER_SIDE) {
		return {
			info: null,
			error: t('Image trop grande : {MAX_WALLPAPER_SIDE} px au plus de chaque côté.', {
				MAX_WALLPAPER_SIDE
			})
		};
	}
	if (info.animated)
		return { info: null, error: t('Image animée refusée : un fond reste immobile.') };
	return { info, error: null };
}
