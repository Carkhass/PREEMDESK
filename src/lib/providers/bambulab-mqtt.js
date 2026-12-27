import { t } from '#lib/i18n/t.js';
import { isIP } from 'node:net';
import tls from 'node:tls';
import { parseHostPort } from './snmp.js';

const BAMBU_PORT = 8883;
const CONNECT_TIMEOUT_MS = 4500;
const EXTRA_PACKET_WAIT_MS = 320;
const CACHE_TTL_MS = 5000;

/** @type {Map<string, { at: number, print: Record<string, any> }>} */
const reportCache = new Map();

/** Encode une chaîne MQTT (préfixée de sa longueur uint16 big-endian). @param {string} str */
function encodeUtf8(str) {
	const raw = Buffer.from(String(str ?? ''), 'utf8');
	const out = Buffer.allocUnsafe(2 + raw.length);
	out.writeUInt16BE(raw.length, 0);
	raw.copy(out, 2);
	return out;
}

/** Encode la longueur restante MQTT (1 à 4 octets, bit 7 = continuation). @param {number} len */
function encodeRemainingLength(len) {
	const bytes = [];
	let n = Math.max(0, Math.floor(len));
	do {
		let d = n % 128;
		n = Math.floor(n / 128);
		if (n > 0) d |= 0x80;
		bytes.push(d);
	} while (n > 0);
	return Buffer.from(bytes);
}

/**
 * Paquet MQTT v3.1.1 CONNECT (CleanSession + Username + Password).
 * @param {{ clientId: string, username: string, password: string, keepAlive?: number }} opts
 */
export function encodeMqttConnect({ clientId, username, password, keepAlive = 15 }) {
	const vh = Buffer.concat([
		encodeUtf8('MQTT'),
		Buffer.from([0x04, 0xc2, (keepAlive >> 8) & 0xff, keepAlive & 0xff])
	]);
	const payload = Buffer.concat([encodeUtf8(clientId), encodeUtf8(username), encodeUtf8(password)]);
	const body = Buffer.concat([vh, payload]);
	return Buffer.concat([Buffer.from([0x10]), encodeRemainingLength(body.length), body]);
}

/**
 * Paquet MQTT v3.1.1 SUBSCRIBE QoS 0.
 * @param {number} packetId
 * @param {string} topic
 */
export function encodeMqttSubscribe(packetId, topic) {
	const id = Buffer.from([(packetId >> 8) & 0xff, packetId & 0xff]);
	const body = Buffer.concat([id, encodeUtf8(topic), Buffer.from([0x00])]);
	return Buffer.concat([Buffer.from([0x82]), encodeRemainingLength(body.length), body]);
}

/**
 * Paquet MQTT v3.1.1 PUBLISH QoS 0.
 * @param {string} topic
 * @param {string | Buffer} payload
 */
export function encodeMqttPublish(topic, payload) {
	const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
	const body = Buffer.concat([encodeUtf8(topic), data]);
	return Buffer.concat([Buffer.from([0x30]), encodeRemainingLength(body.length), body]);
}

/**
 * Décode un flux d'octets MQTT v3.1.1 en paquets complets + reste incomplet.
 * @param {Buffer} buffer
 * @returns {{ packets: { type: number, flags: number, returnCode?: number, packetId?: number, topic?: string, payload?: string }[], rest: Buffer }}
 */
export function decodeMqttPackets(buffer) {
	/** @type {any[]} */
	const packets = [];
	let offset = 0;

	while (offset + 2 <= buffer.length) {
		const header = buffer[offset];
		const type = header >> 4;
		const flags = header & 0x0f;

		let multiplier = 1;
		let remaining = 0;
		let lenBytes = 0;
		let completeLen = false;
		for (let i = offset + 1; i < buffer.length && lenBytes < 4; i += 1) {
			const digit = buffer[i];
			remaining += (digit & 0x7f) * multiplier;
			lenBytes += 1;
			if ((digit & 0x80) === 0) {
				completeLen = true;
				break;
			}
			multiplier *= 128;
		}
		if (!completeLen) break;

		const total = 1 + lenBytes + remaining;
		if (offset + total > buffer.length) break;

		const body = buffer.subarray(offset + 1 + lenBytes, offset + total);
		if (type === 2 && body.length >= 2) {
			packets.push({ type, flags, returnCode: body[1] });
		} else if (type === 9 && body.length >= 2) {
			packets.push({ type, flags, packetId: body.readUInt16BE(0) });
		} else if (type === 3 && body.length >= 2) {
			const tLen = body.readUInt16BE(0);
			let pos = 2 + tLen;
			const topic = body.subarray(2, Math.min(body.length, pos)).toString('utf8');
			const qos = (flags >> 1) & 0x03;
			let packetId;
			if (qos > 0 && pos + 2 <= body.length) {
				packetId = body.readUInt16BE(pos);
				pos += 2;
			}
			const payload = body.subarray(Math.min(body.length, pos)).toString('utf8');
			packets.push({ type, flags, topic, packetId, payload });
		} else {
			packets.push({ type, flags });
		}
		offset += total;
	}

	return { packets, rest: buffer.subarray(offset) };
}

/**
 * Fusionne les trames partielles Bambu Lab (`push_status` delta + `pushall` complet).
 * @param {Record<string, any> | undefined} prev
 * @param {Record<string, any> | undefined} next
 * @returns {Record<string, any>}
 */
export function mergeBambuPrint(prev, next) {
	if (!next || typeof next !== 'object') return prev ?? {};
	const merged = { ...(prev ?? {}), ...next };
	if (next.ams && typeof next.ams === 'object') {
		merged.ams = {
			...(prev?.ams ?? {}),
			...next.ams,
			ams: Array.isArray(next.ams.ams) ? next.ams.ams : prev?.ams?.ams
		};
	}
	return merged;
}

/** Messages d'erreur CONNACK standard MQTT 3.1.1. @param {number} code */
function connackError(code) {
	if (code === 4 || code === 5) return t('Code d’accès LAN refusé par l’imprimante Bambu Lab');
	if (code === 3) return t('Service MQTT Bambu Lab indisponible');
	return t('Connexion MQTT refusée (code {code})', { code });
}

/**
 * Interroge une imprimante Bambu Lab sur le LAN (MQTT sur TLS port 8883).
 * @param {{ host: string, serial: string, key: string, timeoutMs?: number, fresh?: boolean }} cfg
 * @returns {Promise<Record<string, any>>}
 */
export async function readBambuStatus({
	host,
	serial,
	key,
	timeoutMs = CONNECT_TIMEOUT_MS,
	fresh = false
}) {
	const cleanSerial = String(serial ?? '').trim();
	if (!cleanSerial) throw new Error(t('Numéro de série Bambu Lab manquant'));
	const { host: targetHost, port } = parseHostPort(host, BAMBU_PORT);
	const cacheKey = `${targetHost}:${port}/${cleanSerial}`;
	const cached = reportCache.get(cacheKey);
	if (!fresh && cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.print;

	return new Promise((resolve, reject) => {
		/** @type {Buffer} */
		let rx = Buffer.alloc(0);
		/** @type {Record<string, any>} */
		let state = { ...(cached?.print ?? {}) };
		let gotPrint = false;
		let settled = false;
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let settleTimer;

		const finish = (/** @type {Error | null} */ err) => {
			if (settled) return;
			settled = true;
			clearTimeout(mainTimer);
			clearTimeout(settleTimer);
			try {
				if (!socket.destroyed) {
					socket.write(Buffer.from([0xe0, 0x00]));
					socket.end();
				}
			} catch {
				// Fermeture silencieuse.
			}
			if (err) {
				if (!fresh && cached && gotPrint === false && cached.print?.gcode_state) {
					// On remonte quand même l'erreur si l'imprimante ne répond plus du tout.
				}
				reject(err);
			} else {
				reportCache.set(cacheKey, { at: Date.now(), print: state });
				resolve(state);
			}
		};

		const mainTimer = setTimeout(() => {
			if (gotPrint) finish(null);
			else
				finish(
					new Error(
						t('Délai dépassé sur {targetHost}:{port} (vérifie le mode LAN)', { targetHost, port })
					)
				);
		}, timeoutMs);

		const socket = tls.connect(
			{
				host: targetHost,
				port,
				rejectUnauthorized: false,
				...(isIP(targetHost) ? {} : { servername: targetHost })
			},
			() => {
				const clientId = `preemdesk-${cleanSerial.slice(-6)}-${Date.now().toString(36).slice(-4)}`;
				socket.write(
					encodeMqttConnect({
						clientId,
						username: 'bblp',
						password: String(key ?? ''),
						keepAlive: 15
					})
				);
			}
		);

		socket.on('error', (err) => finish(err instanceof Error ? err : new Error(String(err))));
		socket.once('close', () => {
			if (!settled && !gotPrint) {
				finish(new Error(t('Connexion MQTT Bambu Lab fermée avant la réponse')));
			}
		});

		socket.on('data', (chunk) => {
			rx = Buffer.concat([rx, chunk]);
			const { packets, rest } = decodeMqttPackets(rx);
			rx = rest;

			for (const pkt of packets) {
				if (pkt.type === 2) {
					if ((pkt.returnCode ?? 0) !== 0) {
						finish(new Error(connackError(pkt.returnCode ?? 255)));
						return;
					}
					socket.write(encodeMqttSubscribe(1, `device/${cleanSerial}/report`));
					socket.write(
						encodeMqttPublish(
							`device/${cleanSerial}/request`,
							JSON.stringify({
								pushing: { sequence_id: '0', command: 'pushall', version: 1, push_target: 1 }
							})
						)
					);
				} else if (pkt.type === 3 && pkt.payload) {
					try {
						const parsed = JSON.parse(pkt.payload);
						if (parsed?.print && typeof parsed.print === 'object') {
							state = mergeBambuPrint(state, parsed.print);
							if ('gcode_state' in parsed.print || 'nozzle_temper' in parsed.print) {
								gotPrint = true;
								if (!settleTimer) {
									settleTimer = setTimeout(() => finish(null), EXTRA_PACKET_WAIT_MS);
								}
							}
						}
					} catch {
						// Paquet JSON incomplet ou non-JSON ignoré.
					}
				}
			}
		});
	});
}
