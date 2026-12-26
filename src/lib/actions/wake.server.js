import { createSocket } from 'node:dgram';
import { getConfig, isReadOnly, readActions, saveEdits } from '#lib/config/load.server.js';
import { t } from '#lib/i18n/t.js';
import { macOf, nameDevices } from '#lib/providers/devices.js';
import { announce } from '#lib/providers/events.server.js';
import { lanDevices, lanId } from '#lib/providers/index.server.js';

/**
 * Le réveil d'un appareil (Wake-on-LAN). Seuls ceux de `actions.wake.devices` se réveillent ; la page les
 * désigne par leur identifiant opaque (`lanId`), jamais par leur adresse MAC, qui reste ici.
 */

/** Actions permises : `PREEMDESK_ACTIONS=1`, et l'écriture pas coupée. */
export const areActionsOn = () => readActions() && !isReadOnly();

/** Le paquet magique : six octets à FF, puis seize fois l'adresse. @param {string} mac */
export function magicPacket(mac) {
	const address = Buffer.from(mac.replaceAll(':', ''), 'hex');
	return Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(address)]);
}

/**
 * Les appareils autorisés, puis ceux que la box ou le routeur connaît et qu'un réveil peut atteindre : ni
 * Wi-Fi, ni téléphone. Un appareil autorisé reste dans la liste même si plus rien ne le voit.
 * @param {string[]} allowed Adresses MAC normalisées.
 * @param {import('#lib/providers/devices.js').Device[]} known
 * @param {Parameters<typeof nameDevices>[1]} named
 */
export function wakeRows(allowed, known, named) {
	const seen = new Map(known.map((device) => [device.mac, device]));
	const kept = allowed.map((mac) => {
		const device = seen.get(mac);
		const [{ name }] = nameDevices(
			[/** @type {any} */ (device ?? { mac, name: mac, kind: 'other' })],
			named
		);
		return { mac, name, online: device?.online ?? null, allowed: true };
	});
	const others = nameDevices(known, named)
		.filter((d) => d.mac && !allowed.includes(d.mac) && d.link !== 'wifi' && d.kind !== 'phone')
		.map((d) => ({
			mac: /** @type {string} */ (d.mac),
			name: d.name,
			online: d.online,
			allowed: false
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
	return [...kept, ...others];
}

const allowedMacs = () => [
	...new Set(
		(getConfig().config.actions?.wake?.devices ?? []).map(
			(/** @type {string} */ mac) => /** @type {string} */ (macOf(mac))
		)
	)
];

async function rows() {
	const known = await lanDevices();
	return wakeRows(allowedMacs(), known, getConfig().config.devices);
}

/** Ce que la page en voit : ni MAC ni IP, sauf le nom d'un appareil qui n'en a pas d'autre. */
export const wakeList = async () =>
	(await rows()).map(({ mac, ...row }) => ({ id: lanId(mac), ...row }));

/**
 * Autorise ou retire un appareil, dans le YAML.
 * @param {string} id @param {boolean} allowed
 * @returns {Promise<string | null>} Ce qui l'a empêché, ou `null`.
 */
export async function allowWake(id, allowed) {
	const row = (await rows()).find(({ mac }) => lanId(mac) === id);
	if (!row) return t('Appareil inconnu : recharge la liste.');
	// Relue après l'attente : deux cases cochées coup sur coup ne s'effacent pas l'une l'autre.
	const rest = allowedMacs().filter((mac) => mac !== row.mac);
	const { errors } = saveEdits({ wakeDevices: allowed ? [...rest, row.mac] : rest });
	if (errors.length) return t('Le fichier de configuration a une erreur : corrige-la d’abord.');
	announce('info', t(allowed ? 'log.wake.allowed' : 'log.wake.removed', { name: row.name }));
	return null;
}

/**
 * Envoie le paquet à un appareil autorisé. Rien ne dit s'il est arrivé : c'est l'appareil, revenu en ligne, qui le dira.
 * @param {string} id
 * @returns {Promise<string | null>} Ce qui l'a empêché, ou `null`.
 */
export async function wake(id) {
	const row = (await rows()).find(({ mac, allowed }) => allowed && lanId(mac) === id);
	if (!row) return t('Cet appareil n’est pas autorisé.');
	const { address = '255.255.255.255', port = 9 } = getConfig().config.actions?.wake ?? {};
	try {
		await send(magicPacket(row.mac), port, address);
	} catch (problem) {
		const code = /** @type {NodeJS.ErrnoException} */ (problem).code ?? t('erreur');
		announce('alert', t('log.wake.failed', { name: row.name, code }));
		return t('Le paquet n’est pas parti ({code}).', { code });
	}
	announce('info', t('log.wake.sent', { name: row.name }));
	return null;
}

const SEND_TIMEOUT_MS = 5000;

/** @param {Buffer} packet @param {number} port @param {string} address */
function send(packet, port, address) {
	return new Promise((resolve, reject) => {
		const socket = createSocket('udp4');
		let settled = false;
		const timer = setTimeout(
			() => end(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })),
			SEND_TIMEOUT_MS
		);
		timer.unref?.();
		const end = (/** @type {unknown} */ problem) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			socket.off('error', end);
			try {
				socket.close();
			} catch {
				// Déjà fermé.
			}
			if (problem) reject(problem);
			else resolve(undefined);
		};
		socket.once('error', end);
		socket.bind(() => {
			if (settled) return;
			try {
				socket.setBroadcast(true);
				socket.send(packet, port, address, (problem) => end(problem));
			} catch (problem) {
				end(problem);
			}
		});
	});
}
