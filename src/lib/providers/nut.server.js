import { t } from '#lib/i18n/t.js';
import net from 'node:net';
import { archiveOf } from '#lib/history/recorder.server.js';
import { UPS_RANGES, mapUps, parseNutAddress, parseUpsList, parseUpsVars } from './nut.js';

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
		socket.setTimeout(TIMEOUT_MS, () =>
			fail(Object.assign(new Error(t('délai dépassé')), { code: 'ETIMEDOUT' }))
		);
		socket.on('error', fail);
		socket.on('data', (chunk) => {
			buffer += chunk;
			if (buffer.length > MAX_BYTES) return fail(new Error(t('réponse trop longue')));
			const error = /^ERR (\S+)/m.exec(buffer);
			if (error)
				return fail(
					Object.assign(new Error(t('{name} : {message}', { name: 'NUT', message: error[1] })), {
						code: error[1]
					})
				);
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
	if (!target) throw new Error(t('adresse invalide'));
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

/** Les mesures gardées pour un onduleur. */
const UPS_MEASURES = ['power', 'charge'];

/**
 * L'historique d'un onduleur, dans `/data/history` comme ceux de la carte Ressources : à la minute sur
 * 24 h, à la demi-heure sur un mois, par 6 h sur un an ; il survit à un redémarrage.
 * @param {string} host
 * @param {string} name
 */
const upsArchive = (host, name) =>
	archiveOf(`ups_${host}_${name}`.replace(/[^A-Za-z0-9_.-]/g, '_'), UPS_MEASURES);

/**
 * La source d'une carte Onduleur. Chaque lecture compte dans l'historique de l'onduleur ; la carte reçoit
 * la courbe de chaque durée (`UPS_RANGES`) et en montre une, celle de son menu.
 * @param {{ host: string, ups?: string }} config
 * @param {typeof readNut} [read] Le lecteur : NUT, ou apcupsd traduit en variables de NUT.
 */
export function createNut(config, read = readNut) {
	return async () => {
		const upses = await read(config.host, config.ups);
		const now = Math.floor(Date.now() / 1000);
		return {
			ups: upses.map(({ name, vars }) => {
				const current = mapUps(name, vars);
				const archive = upsArchive(config.host, name);
				archive.add(now, { power: current.power ?? current.load, charge: current.charge });
				const ranges = Object.fromEntries(
					UPS_RANGES.map((hours) => [hours, archive.series(hours, now).power])
				);
				const hour = archive.series(1, now);
				return {
					...mapUps(name, vars, { power: hour.power, charge: hour.charge }),
					ranges,
					// Depuis quand l'onduleur est relevé, en secondes : avant, la courbe est vide.
					since: archive.since()
				};
			})
		};
	};
}
