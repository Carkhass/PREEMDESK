import { t } from '#lib/i18n/t.js';
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { CONFIG_DIR } from '#lib/config/load.server.js';
import { checkWallpaper, MAX_WALLPAPER_BYTES } from '#lib/theme/wallpaper.js';
import {
	GALLERY_COUNT,
	immichPictures,
	NASA_URL,
	nasaPictures,
	wallhavenPictures,
	wallhavenUrl
} from './gallery.js';

/** @typedef {import('./gallery.js').Picture} Picture */

const HEADERS = { 'User-Agent': 'Preemdesk' };
/** Les dernières images relayées, gardées en mémoire : plusieurs écrans montrent la même. */
const KEPT = 4;
const IMAGE_TIMEOUT_MS = 20_000;

/** @param {string} text */
const idOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 20);

/** Le dossier d'une galerie locale : `gallery/` à côté de la config, ou celui de `dir`. @param {{ dir?: string }} config */
export const galleryDir = (config) => resolve(CONFIG_DIR, config.dir || 'gallery');

/** @param {string} dir @returns {Promise<string[]>} */
export const galleryFiles = async (dir) =>
	(await readdir(dir)).filter((name) => /\.(?:jpe?g|png|webp)$/i.test(name));

/**
 * Une galerie : `list` rend ce que la carte affiche, `image` l'image d'un identifiant que `list` a donné. Aucune
 * adresse ni aucun nom de fichier ne vient du navigateur.
 * @param {{ from?: string, query?: string, dir?: string, url?: string, key?: string, album?: string, insecure?: boolean }} config
 * @param {typeof import('./http.server.js').request} request
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export function createGallery(config, request, json) {
	const from = config.from ?? 'wallhaven';
	/** Des photos à soi : elles ne sortent pas du réseau local. */
	const personal = from === 'folder' || from === 'immich';
	const immich = {
		headers: { 'x-api-key': config.key ?? '' },
		insecure: config.insecure === true
	};

	/** @type {Record<string, (day: string) => Promise<Picture[]>>} */
	const readers = {
		wallhaven: async () => {
			const query = config.query || 'cyberpunk';
			return wallhavenPictures(
				await json(wallhavenUrl(query), { headers: HEADERS, label: 'Wallhaven' }),
				query
			);
		},
		nasa: async () =>
			nasaPictures(await json(NASA_URL, { headers: HEADERS, label: 'NASA', timeoutMs: 8000 })),
		// Un tirage par jour, stable : l'ordre est celui de l'empreinte du nom et du jour.
		folder: async (day) => {
			const dir = galleryDir(config);
			return (await galleryFiles(dir))
				.map((name) => ({ name, rank: idOf(`${day}/${name}`) }))
				.sort((a, b) => (a.rank < b.rank ? -1 : 1))
				.slice(0, GALLERY_COUNT)
				.map(({ name }) => ({
					urls: [join(dir, name)],
					title: name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
					meta: ''
				}));
		},
		immich: async () => {
			const url = String(config.url).replace(/\/+$/, '');
			const body = await json(`${url}/api/search/random`, {
				method: 'POST',
				headers: { ...immich.headers, 'Content-Type': 'application/json' },
				insecure: immich.insecure,
				label: 'Immich',
				body: JSON.stringify({
					type: 'IMAGE',
					size: GALLERY_COUNT,
					withExif: true,
					...(config.album ? { albumIds: [config.album] } : {})
				})
			});
			return immichPictures(body, url);
		}
	};

	/** Wallhaven et Immich tirent au sort à chaque demande : un tirage par jour, que les navigateurs gardent. */
	const draws = from === 'wallhaven' || from === 'immich';
	/** @type {{ day: string, pictures: Picture[] } | null} */
	let drawn = null;
	/** @param {string} day */
	async function read(day) {
		if (draws && drawn?.day === day && drawn.pictures.length) return drawn.pictures;
		const pictures = await readers[from](day);
		drawn = { day, pictures };
		return pictures;
	}

	/** Les images que la carte peut demander : celles de la liste, et de la précédente, encore à l'écran. @type {Map<string, Picture>[]} */
	let known = [];
	/** @type {Map<string, Promise<{ type: string, bytes: Uint8Array }>>} */
	const kept = new Map();

	/** @param {string} url */
	async function bytesOf(url) {
		if (from === 'folder') {
			if ((await stat(url)).size > MAX_WALLPAPER_BYTES) throw new Error(t('image trop lourde'));
			return readFile(url);
		}
		const { status, buffer } = await request(url, {
			binary: true,
			timeoutMs: IMAGE_TIMEOUT_MS,
			...(from === 'immich' ? immich : { headers: HEADERS })
		});
		if (status !== 200 || !buffer)
			throw new Error(t('{name} : {message}', { name: t('image'), message: `HTTP ${status}` }));
		return buffer;
	}

	/** @param {Picture} picture */
	async function load({ urls }) {
		for (const url of urls) {
			const bytes = await bytesOf(url).catch(() => null);
			// Le format vient du contenu, jamais de ce qu'annonce le serveur relayé.
			const info = bytes && checkWallpaper(bytes).info;
			if (info) return { type: info.type, bytes };
		}
		throw new Error(t('image indisponible'));
	}

	return {
		personal,
		async list() {
			const now = new Date();
			const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
				.map((n) => String(n).padStart(2, '0'))
				.join('-');
			const pictures = new Map((await read(day)).map((p) => [idOf(p.urls[0]), p]));
			const same = known[0] && [...pictures.keys()].join() === [...known[0].keys()].join();
			known = [pictures, ...(same ? known.slice(1) : known.slice(0, 1))];
			return {
				from,
				personal,
				images: [...pictures].map(([id, { urls: _urls, ...shown }]) => ({ id, ...shown }))
			};
		},
		/** @param {string} id */
		image(id) {
			const hit = kept.get(id);
			if (hit) return hit;
			const picture = known.map((list) => list.get(id)).find(Boolean);
			if (!picture) return null;
			const loading = load(picture);
			kept.set(id, loading);
			loading.catch(() => kept.delete(id));
			for (const old of kept.keys()) {
				if (kept.size <= KEPT) break;
				kept.delete(old);
			}
			return loading;
		}
	};
}
