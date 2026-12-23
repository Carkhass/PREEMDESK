import { textOf } from './feeds.js';

/**
 * Les images de la carte GALERIE, telles que chaque origine les décrit. Rien ici ne va au navigateur : il reçoit un
 * identifiant, et `gallery.server.js` garde l'adresse.
 * @typedef {{ urls: string[], title: string, meta: string, date?: string, text?: string, href?: string | null }} Picture
 */

/** Les images d'une liste : assez pour ne pas se répéter, peu à télécharger. */
export const GALLERY_COUNT = 12;
/** Le texte d'une image : ce qui se lit sur une carte. La suite est derrière LIRE. */
const MAX_STORY = 620;
/** Le poids au-delà duquel une image est refusée (`checkWallpaper`) : autant ne pas la proposer. */
const MAX_BYTES = 16 * 1024 * 1024;

/** Coupé à la fin d'une phrase plutôt qu'au milieu. @param {unknown} html */
function story(html) {
	const text = textOf(String(html ?? ''), 5000).replace(/^Explanation:\s*/i, '');
	if (text.length <= MAX_STORY) return text;
	const cut = text.slice(0, MAX_STORY);
	const end = Math.max(...['. ', '! ', '? '].map((mark) => cut.lastIndexOf(mark)));
	return end > MAX_STORY / 2 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
}

/**
 * Wallhaven, sans clé, images tout public seulement (`purity=100`).
 * @param {string} query
 */
export const wallhavenUrl = (query) =>
	`https://wallhaven.cc/api/v1/search?${new URLSearchParams({
		q: query,
		categories: '110',
		purity: '100',
		atleast: '1920x1080',
		ratios: 'landscape',
		sorting: 'random'
	})}`;

/** @param {any} body @param {string} query @returns {Picture[]} */
export const wallhavenPictures = (body, query) =>
	/** @type {any[]} */ (body?.data ?? [])
		.filter(
			(item) =>
				item.purity === 'sfw' &&
				item.file_size <= MAX_BYTES &&
				String(item.path).startsWith('https://w.wallhaven.cc/')
		)
		.slice(0, GALLERY_COUNT)
		.map((item) => ({
			urls: [item.path],
			title: query,
			meta: `${item.dimension_x} × ${item.dimension_y}`,
			href: `https://wallhaven.cc/w/${encodeURIComponent(item.id)}`
		}));

/** L'image astronomique du jour, et les précédentes. Une semaine. */
export const NASA_URL = 'https://science.nasa.gov/wp-json/wp/v2/apod-basic?per_page=7';
const NASA_FILES = 'https://assets.science.nasa.gov/content/dam/science/';

/** @param {any} body @returns {Picture[]} */
export const nasaPictures = (body) =>
	(Array.isArray(body) ? body : [])
		.filter((item) => item.media_type === 'image' && String(item.hdurl).startsWith(NASA_FILES))
		.map((item) => ({
			// La taille d'un écran d'abord ; l'originale, souvent dix fois plus lourde, si elle manque.
			urls: [
				`${item.hdurl.replace(NASA_FILES, 'https://assets.science.nasa.gov/dynamicimage/assets/science/')}?w=1920`,
				item.hdurl
			],
			title: textOf(String(item.title ?? '')),
			meta: textOf(String(item.credit ?? ''), 60),
			date: /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : undefined,
			text: story(item.explanation),
			href: String(item.permalink).startsWith('https://science.nasa.gov/') ? item.permalink : null
		}));

/** Des photos d'Immich : un lieu en titre, une description si elle existe. @param {any} body @param {string} url @returns {Picture[]} */
export const immichPictures = (body, url) =>
	(Array.isArray(body) ? body : [])
		.filter((item) => /^[\w-]+$/.test(item.id))
		.map((item) => ({
			urls: [`${url}/api/assets/${item.id}/thumbnail?size=preview`],
			title: [item.exifInfo?.city, item.exifInfo?.country].filter(Boolean).join(', '),
			meta: '',
			date: /^\d{4}-\d{2}-\d{2}/.exec(item.localDateTime ?? '')?.[0],
			text: story(item.exifInfo?.description) || undefined
		}));
