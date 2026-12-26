import { t } from '#lib/i18n/t.js';
import { createDownloader } from '#lib/providers/downloaders.js';
import { request } from '#lib/providers/http.server.js';

/** Les noms à afficher des clients de téléchargement lus par `createDownloader`. */
const NAMES = {
	transmission: 'Transmission',
	deluge: 'Deluge',
	sabnzbd: 'SABnzbd',
	nzbget: 'NZBGet'
};

/**
 * Le test d'un client de téléchargement : une vraie lecture, et ce qu'elle trouve.
 * @param {'transmission' | 'deluge' | 'sabnzbd' | 'nzbget'} kind
 */
export const probeFor =
	(kind) =>
	/**
	 * @param {Record<string, unknown>} values
	 * @param {(error: unknown) => string} readError
	 * @returns {Promise<{ ok: boolean, message: string }>}
	 */
	async (values, readError) => {
		const started = Date.now();
		const client = createDownloader(
			kind,
			{
				url: String(values.url ?? ''),
				key: values.key ? String(values.key) : undefined,
				login: values.login ? String(values.login) : undefined,
				insecure: values.insecure === true
			},
			request
		);
		try {
			const { card } = await client.read(7);
			return {
				ok: true,
				message: t('connecté en {ms} ms · {activeCount} en cours, {length} terminés récents', {
					ms: Date.now() - started,
					activeCount: card.activeCount,
					length: card.done.length
				})
			};
		} catch (error) {
			const message = error instanceof Error ? error.message : '';
			if (/refusé|refused/.test(message)) return { ok: false, message };
			if (/HTTP (404|405)/.test(message)) {
				return {
					ok: false,
					message: t("ce n'est pas {NAMES} à cette adresse", { NAMES: NAMES[kind] })
				};
			}
			if (error instanceof SyntaxError) {
				return {
					ok: false,
					message: t("réponse illisible : ce n'est pas {NAMES} à cette adresse ?", {
						NAMES: NAMES[kind]
					})
				};
			}
			return { ok: false, message: /HTTP/.test(message) ? message : readError(error) };
		}
	};
