import net from 'node:net';
import { keptHistory } from './sensors.js';
import { mapUps, parseNutAddress, parseUpsList, parseUpsVars } from './nut.js';

const TIMEOUT_MS = 4000;
/** Au-delà, un serveur bavard ou piégé ne remplit pas la mémoire. */
const MAX_BYTES = 256 * 1024;

/**
 * Un échange avec un serveur NUT : les commandes l'une après l'autre, chacune attend sa réponse entière.
 * Lire les variables ne demande aucun identifiant ; la connexion n'envoie jamais de commande d'action.
 * @param {{ host: string, port: number }} address
 * @param {(ask: (command: string, end: RegExp) => Promise<string>) => Promise<any>} talk
 */
export function nutSession({ host, port }, talk) {
	return new Promise((resolve, reject) => {
		const socket = net.connect({ host, port });
		let buffer = '';
		/** @type {{ end: RegExp, resolve: (text: string) => void } | null} */
		let waiting = null;
		const fail = (/** @type {Error} */ error) => {
			socket.destroy();
			reject(error);
		};
		socket.setEncoding('utf8');
		socket.setTimeout(TIMEOUT_MS, () => fail(new Error('délai dépassé')));
		socket.on('error', fail);
		socket.on('data', (chunk) => {
			buffer += chunk;
			if (buffer.length > MAX_BYTES) return fail(new Error('réponse trop longue'));
			const error = /^ERR (\S+)/m.exec(buffer);
			if (error) return fail(Object.assign(new Error(`NUT : ${error[1]}`), { code: error[1] }));
			if (waiting && waiting.end.test(buffer)) {
				const text = buffer;
				buffer = '';
				const { resolve: done } = waiting;
				waiting = null;
				done(text);
			}
		});
		socket.on('connect', async () => {
			/** @type {(command: string, end: RegExp) => Promise<string>} */
			const ask = (command, end) =>
				new Promise((done) => {
					waiting = { end, resolve: done };
					socket.write(`${command}\n`);
				});
			try {
				const result = await talk(ask);
				socket.setTimeout(0);
				socket.end('LOGOUT\n');
				resolve(result);
			} catch (error) {
				fail(/** @type {Error} */ (error));
			}
		});
	});
}

/**
 * Les onduleurs d'un serveur NUT : tous, ou celui que nomme `ups`.
 * @param {string} address
 * @param {string} [only]
 * @returns {Promise<{ name: string, vars: Record<string, string> }[]>}
 */
export async function readNut(address, only) {
	const target = parseNutAddress(address);
	if (!target) throw new Error('adresse invalide');
	return nutSession(target, async (ask) => {
		const listed = parseUpsList(await ask('LIST UPS', /^END LIST UPS$/m));
		const names = only ? [only] : listed.map((ups) => ups.name);
		const found = [];
		for (const name of names) {
			const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			const text = await ask(`LIST VAR ${name}`, new RegExp(`^END LIST VAR ${escaped}$`, 'm'));
			found.push({ name, vars: parseUpsVars(text) });
		}
		return found;
	});
}

/**
 * La source d'une carte Onduleur. Une heure de charge et de batterie par onduleur, gardée sur le serveur.
 * @param {{ host: string, ups?: string }} config
 */
export function createNut(config) {
	return async () => {
		const upses = await readNut(config.host, config.ups);
		const now = Date.now();
		return {
			ups: upses.map(({ name, vars }) => {
				const series = keptHistory(`nut:${config.host}:${name}`).record(now, {
					load: Number(vars['ups.load'] ?? NaN),
					charge: Number(vars['battery.charge'] ?? NaN)
				});
				const clean = (/** @type {(number | null)[]} */ values) =>
					values.map((value) => (Number.isFinite(value) ? value : null));
				return mapUps(name, vars, { load: clean(series.load), charge: clean(series.charge) });
			})
		};
	};
}
