import { t } from '#lib/i18n/t.js';

/** Le nom d'une origine d'images. @param {string} from */
export const originName = (from) =>
	/** @type {Record<string, string>} */ ({
		wallhaven: 'Wallhaven',
		nasa: 'NASA',
		folder: t('dossier'),
		immich: 'Immich'
	})[from] ?? from;

/** Une galerie dans une liste : son origine, après son nom quand il en dit plus. @param {{ name: string, from: string }} choice */
export const galleryLabel = ({ name, from }) =>
	name === 'gallery' || name === from ? originName(from) : `${name} · ${originName(from)}`;
