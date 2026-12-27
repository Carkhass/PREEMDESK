import net, { isIP } from 'node:net';
import tls from 'node:tls';
import { parseHostPort } from './snmp.js';

const BAMBU_CAM_PORT = 6000;
const PROBE_TIMEOUT_MS = 800;
const PROBE_CACHE_TTL_MS = 60_000;
const SNAPSHOT_TIMEOUT_MS = 4500;
const STREAM_IDLE_TIMEOUT_MS = 15_000;
const MAX_FRAME_BYTES = 4 * 1024 * 1024;
const MAX_RX_BUFFER = 8 * 1024 * 1024;

const JPEG_SOI = Buffer.from([0xff, 0xd8]);
const JPEG_EOI = Buffer.from([0xff, 0xd9]);

/** @type {Map<string, { at: number, ok: boolean }>} */
const portProbeCache = new Map();

/** @type {Map<string, {
 *   listeners: Set<{ onFrame: (frame: Buffer) => void, onEnd?: () => void }>,
 *   socket: import('node:tls').TLSSocket,
 *   lastFrame: Buffer | null,
 *   close: () => void
 * }>} */
const activeStreams = new Map();

/**
 * Normalise l'hôte Bambu Lab sans reprendre le port MQTT 8883.
 * @param {string} rawHost
 */
function targetHostOf(rawHost) {
	return parseHostPort(rawHost, 8883).host;
}

/**
 * Paquet binaire d'authentification TLS sur le port 6000 Bambu Lab (80 octets, A1 / A1 mini / P1).
 * @param {string} accessCode
 */
export function encodeBambuCamAuth(accessCode) {
	const buf = Buffer.alloc(80);
	buf.writeUInt32LE(0x40, 0);
	buf.writeUInt32LE(0x3000, 4);
	Buffer.from('bblp', 'ascii').copy(buf, 16, 0, 32);
	Buffer.from(String(accessCode ?? ''), 'utf8').copy(buf, 48, 0, 32);
	return buf;
}

/**
 * Extrait les trames JPEG complètes du flux binaire Bambu Lab (en-tête 16 octets + JPEG).
 * @param {Buffer} buffer
 * @returns {{ frames: Buffer[], rest: Buffer }}
 */
export function extractBambuJpegFrames(buffer) {
	/** @type {Buffer[]} */
	const frames = [];
	let offset = 0;

	while (offset + 16 <= buffer.length) {
		// Le firmware Bambu met la taille du JPEG au mot 0..3 (ou parfois 4..7) avant les octets 16+.
		const sizePrimary = buffer.readUInt32LE(offset);
		const sizeAlt = buffer.readUInt32LE(offset + 4);
		const startsWithJpeg = buffer[offset + 16] === 0xff && buffer[offset + 17] === 0xd8;
		const payloadSize =
			startsWithJpeg && sizePrimary >= 128 && sizePrimary <= MAX_FRAME_BYTES
				? sizePrimary
				: startsWithJpeg && sizeAlt >= 128 && sizeAlt <= MAX_FRAME_BYTES
					? sizeAlt
					: 0;

		if (payloadSize > 0) {
			const end = offset + 16 + payloadSize;
			if (end > buffer.length) break;
			frames.push(Buffer.from(buffer.subarray(offset + 16, end)));
			offset = end;
			continue;
		}

		// Resynchronisation sur les marqueurs SOI/EOI si une trame contient du bourrage inattendu.
		const soi = buffer.indexOf(JPEG_SOI, offset);
		if (soi === -1) {
			return { frames, rest: buffer.subarray(Math.max(offset, buffer.length - 1)) };
		}
		const eoi = buffer.indexOf(JPEG_EOI, soi + 2);
		if (eoi === -1) {
			return { frames, rest: buffer.subarray(soi) };
		}
		frames.push(Buffer.from(buffer.subarray(soi, eoi + 2)));
		offset = eoi + 2;
	}

	const rest = buffer.subarray(offset);
	return {
		frames,
		rest: rest.length > MAX_RX_BUFFER ? rest.subarray(rest.length - 16) : rest
	};
}

/**
 * Vérifie sans bloquer si le port caméra 6000 répond sur l'imprimante (A1/P1 = oui, X1 RTSP = non),
 * avec mise en cache 60 s pour éviter de solliciter l'imprimante à chaque sondage MQTT.
 * @param {string} rawHost
 */
export async function probeBambuCameraPort(rawHost) {
	const host = targetHostOf(rawHost);
	if (!host) return false;
	const cached = portProbeCache.get(host);
	if (cached && Date.now() - cached.at < PROBE_CACHE_TTL_MS) return cached.ok;

	const ok = await new Promise((resolve) => {
		let settled = false;
		const done = (/** @type {boolean} */ result) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			socket.destroy();
			resolve(result);
		};
		const timer = setTimeout(() => done(false), PROBE_TIMEOUT_MS);
		const socket = net.connect({ host, port: BAMBU_CAM_PORT }, () => done(true));
		socket.on('error', () => done(false));
	});

	portProbeCache.set(host, { at: Date.now(), ok });
	return ok;
}

/**
 * Ouvre la socket TLS port 6000 et diffuse chaque trame JPEG décodée vers `onFrame`.
 * @param {{ host: string, key: string, onFrame: (frame: Buffer) => void, onClose: () => void }} opts
 */
function connectBambuCam({ host, key, onFrame, onClose }) {
	/** @type {Buffer} */
	let rx = Buffer.alloc(0);
	let idleTimer = setTimeout(() => socket.destroy(), STREAM_IDLE_TIMEOUT_MS);
	const resetIdle = () => {
		clearTimeout(idleTimer);
		idleTimer = setTimeout(() => socket.destroy(), STREAM_IDLE_TIMEOUT_MS);
	};

	const socket = tls.connect(
		{
			host,
			port: BAMBU_CAM_PORT,
			rejectUnauthorized: false,
			...(isIP(host) ? {} : { servername: host })
		},
		() => {
			socket.write(encodeBambuCamAuth(key));
		}
	);

	socket.on('data', (chunk) => {
		resetIdle();
		rx = Buffer.concat([rx, chunk]);
		const { frames, rest } = extractBambuJpegFrames(rx);
		rx = rest;
		for (const frame of frames) onFrame(frame);
	});

	const shutdown = () => {
		clearTimeout(idleTimer);
		onClose();
	};
	socket.once('error', shutdown);
	socket.once('close', shutdown);

	return {
		socket,
		close: () => {
			clearTimeout(idleTimer);
			socket.destroy();
		}
	};
}

/**
 * Capture une unique trame JPEG depuis la caméra Bambu Lab (port 6000) puis ferme la socket.
 * @param {{ host: string, key: string, timeoutMs?: number }} cfg
 * @returns {Promise<{ bytes: Buffer, contentType: string } | null>}
 */
export async function readBambuSnapshot({ host: rawHost, key, timeoutMs = SNAPSHOT_TIMEOUT_MS }) {
	const host = targetHostOf(rawHost);
	if (!host || !key) return null;

	const existing = activeStreams.get(`${host}/${key}`);
	if (existing?.lastFrame) {
		return { bytes: existing.lastFrame, contentType: 'image/jpeg' };
	}

	return new Promise((resolve) => {
		let settled = false;
		const finish = (/** @type {{ bytes: Buffer, contentType: string } | null} */ result) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			conn.close();
			resolve(result);
		};
		const timer = setTimeout(() => finish(null), timeoutMs);
		const conn = connectBambuCam({
			host,
			key,
			onFrame: (frame) => finish({ bytes: frame, contentType: 'image/jpeg' }),
			onClose: () => finish(null)
		});
	});
}

/**
 * Partage un flux TLS port 6000 unique par imprimante tant qu'au moins un onglet regarde l'aperçu ;
 * ferme immédiatement la socket amont dès que le dernier abonné se déconnecte.
 * @param {{ host: string, key: string, onFrame: (frame: Buffer) => void, onEnd?: () => void }} opts
 */
export function subscribeBambuCamera({ host: rawHost, key, onFrame, onEnd }) {
	const host = targetHostOf(rawHost);
	if (!host || !key) {
		onEnd?.();
		return () => {};
	}
	const streamKey = `${host}/${key}`;
	let entry = activeStreams.get(streamKey);

	if (!entry) {
		/** @type {Set<{ onFrame: (frame: Buffer) => void, onEnd?: () => void }>} */
		const listeners = new Set();
		const conn = connectBambuCam({
			host,
			key,
			onFrame: (frame) => {
				if (entry) entry.lastFrame = frame;
				for (const listener of listeners) listener.onFrame(frame);
			},
			onClose: () => {
				if (activeStreams.get(streamKey) === entry) activeStreams.delete(streamKey);
				for (const listener of listeners) listener.onEnd?.();
			}
		});
		entry = {
			listeners,
			socket: conn.socket,
			lastFrame: null,
			close: conn.close
		};
		activeStreams.set(streamKey, entry);
	}

	const subscriber = { onFrame, onEnd };
	entry.listeners.add(subscriber);
	if (entry.lastFrame) onFrame(entry.lastFrame);

	return () => {
		if (!entry) return;
		entry.listeners.delete(subscriber);
		if (entry.listeners.size === 0) {
			if (activeStreams.get(streamKey) === entry) activeStreams.delete(streamKey);
			entry.close();
		}
	};
}
