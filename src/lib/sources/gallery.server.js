import { t } from '#lib/i18n/t.js';
import { createGallery } from '#lib/providers/gallery.server.js';
import { request } from '#lib/providers/http.server.js';
import { jsonClient } from '#lib/providers/json.js';

/**
 * Lit la liste et une image : une clé d'Immich peut avoir le droit de chercher, pas celui de montrer.
 * @param {Record<string, any>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	try {
		const gallery = createGallery(
			{ ...values, from: values.from || undefined },
			request,
			jsonClient(request)
		);
		const { images } = await gallery.list();
		if (!images.length) return { ok: false, message: t('aucune image trouvée') };
		await gallery.image(images[0].id);
		return {
			ok: true,
			message: t({ one: '{n} image prête', other: '{n} images prêtes' }, { n: images.length })
		};
	} catch (error) {
		const { code, message = '' } = /** @type {any} */ (error);
		if (code === 'ENOENT' || code === 'EACCES' || code === 'ENOTDIR')
			return { ok: false, message: t('dossier introuvable ou illisible') };
		return { ok: false, message: message || readError(error) };
	}
}
