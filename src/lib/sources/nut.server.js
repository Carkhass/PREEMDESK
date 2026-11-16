import { readNut } from '#lib/providers/nut.server.js';

/**
 * NUT ne parle pas HTTP : le test lit la liste des onduleurs, puis les variables de celui qui est nommé.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const started = Date.now();
	try {
		const upses = await readNut(
			String(values.host ?? ''),
			values.ups ? String(values.ups) : undefined
		);
		if (!upses.length) {
			return { ok: false, message: 'serveur NUT joint, mais aucun onduleur déclaré' };
		}
		const names = upses.map((ups) => ups.name).join(', ');
		return { ok: true, message: `connecté en ${Date.now() - started} ms · ${names}` };
	} catch (error) {
		const code = /** @type {any} */ (error)?.code;
		if (code === 'UNKNOWN-UPS') return { ok: false, message: 'aucun onduleur à ce nom (upsc -l)' };
		if (code === 'ACCESS-DENIED') {
			return { ok: false, message: 'le serveur NUT refuse cette adresse' };
		}
		if (/** @type {any} */ (error)?.message === 'adresse invalide') {
			return { ok: false, message: 'adresse invalide : hôte, ou hôte:port' };
		}
		return { ok: false, message: readError(error) };
	}
}
