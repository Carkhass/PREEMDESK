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
				message: `connecté en ${Date.now() - started} ms · ${card.activeCount} en cours, ${card.done.length} terminés récents`
			};
		} catch (error) {
			const message = error instanceof Error ? error.message : '';
			if (/refusé/.test(message)) return { ok: false, message };
			if (/HTTP (404|405)/.test(message)) {
				return { ok: false, message: `ce n'est pas ${NAMES[kind]} à cette adresse` };
			}
			if (error instanceof SyntaxError) {
				return {
					ok: false,
					message: `réponse illisible : ce n'est pas ${NAMES[kind]} à cette adresse ?`
				};
			}
			return { ok: false, message: /HTTP/.test(message) ? message : readError(error) };
		}
	};
