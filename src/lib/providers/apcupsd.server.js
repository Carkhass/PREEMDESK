import { t } from '#lib/i18n/t.js';
import net from 'node:net';
import { STATUS_REQUEST, apcupsdVars, decodeNis } from './apcupsd.js';
import { parseNutAddress } from './nut.js';

const TIMEOUT_MS = 4000;
const MAX_BYTES = 64 * 1024;

/**
 * L'onduleur d'un serveur apcupsd, sous la forme que rend `readNut` : une liste d'un seul onduleur.
 * La connexion n'envoie que `status`, en lecture seule.
 * @param {string} address `hôte` ou `hôte:port`, 3551 par défaut.
 * @returns {Promise<{ name: string, vars: Record<string, string> }[]>}
 */
export function readApcupsd(address) {
	const target = parseNutAddress(address, 3551);
	if (!target) return Promise.reject(new Error(t('adresse invalide')));
	return new Promise((resolve, reject) => {
		const socket = net.connect(target);
		/** @type {Buffer[]} */
		const chunks = [];
		let size = 0;
		const fail = (/** @type {Error} */ error) => {
			socket.destroy();
			reject(error);
		};
		socket.setTimeout(TIMEOUT_MS, () =>
			fail(Object.assign(new Error(t('délai dépassé')), { code: 'ETIMEDOUT' }))
		);
		socket.on('error', fail);
		socket.on('connect', () => socket.write(STATUS_REQUEST));
		socket.on('data', (chunk) => {
			chunks.push(chunk);
			size += chunk.length;
			if (size > MAX_BYTES) return fail(new Error(t('réponse trop longue')));
			const { lines, done } = decodeNis(Buffer.concat(chunks));
			if (!done) return;
			socket.end();
			resolve([apcupsdVars(lines)]);
		});
	});
}
