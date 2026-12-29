import { t } from '#lib/i18n/t.js';
import { Buffer } from 'node:buffer';
import { getConfig } from '#lib/config/load.server.js';
import { providerInstances } from '#lib/config/instances.js';
import { basicAuthFrom } from '#lib/sources/common.js';
import { probeBambuCameraPort, readBambuSnapshot, subscribeBambuCamera } from './bambulab-cam.js';
import { readBambuStatus } from './bambulab-mqtt.js';
import { mapJetkvm, mapPikvm } from './kvm.js';
import { mapBambuReport, mapMoonraker, mapOctoprint } from './printer3d.js';

/**
 * Normalise une URL de snapshot potentiellement relative par rapport à la source d'origine.
 * @param {string} baseUrl
 * @param {string} target
 */
function resolveSnapshotUrl(baseUrl, target) {
	try {
		return new URL(target, baseUrl).toString();
	} catch {
		return '';
	}
}

/**
 * Lit une instance d'imprimante 3D (`bambulab`, `moonraker`, `octoprint`) via ses données brutes.
 * @param {import('#lib/config/instances.js').Instance} inst
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {(url: string | null) => string | null} openHref
 */
export async function readPrinterInstance(inst, json, openHref) {
	const cfg = inst.config ?? {};
	if (inst.kind === 'bambulab') {
		const host = String(cfg.host ?? '');
		const [print, hasSnapshot] = await Promise.all([
			readBambuStatus({
				host,
				serial: String(cfg.serial ?? ''),
				key: String(cfg.key ?? '')
			}),
			probeBambuCameraPort(host)
		]);
		return mapBambuReport(print, inst.name, { href: openHref(null), hasSnapshot });
	}
	const base = String(cfg.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(cfg.insecure);
	/** @type {Record<string, string>} */
	const headers = cfg.key ? { 'X-Api-Key': String(cfg.key) } : {};
	const href = openHref(base);

	if (inst.kind === 'moonraker') {
		const [query, webcams] = await Promise.all([
			json(
				`${base}/printer/objects/query?print_stats&virtual_sdcard&extruder&heater_bed&display_status&fan`,
				{ headers, insecure, label: inst.name }
			),
			json(`${base}/server/webcams/list`, { headers, insecure, label: inst.name }).catch(() => null)
		]);
		return mapMoonraker(query, webcams, inst.name, { href });
	}

	// OctoPrint
	const [job, printer, settings] = await Promise.all([
		json(`${base}/api/job`, { headers, insecure, label: inst.name }),
		json(`${base}/api/printer`, { headers, insecure, label: inst.name }).catch(() => null),
		json(`${base}/api/settings`, { headers, insecure, label: inst.name }).catch(() => null)
	]);
	const snap = Boolean(settings?.webcam?.snapshotUrl || settings?.webcam?.streamUrl);
	return mapOctoprint(job, printer, inst.name, { href, hasSnapshot: snap });
}

/**
 * Lit un KVM sur IP (`pikvm`, `jetkvm`) et normalise son état.
 * @param {import('#lib/config/instances.js').Instance} inst
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {(url: string | null) => string | null} openHref
 * @param {{ canControl?: boolean }} [opts]
 */
export async function readKvmInstance(inst, json, openHref, { canControl = false } = {}) {
	const cfg = inst.config ?? {};
	const base = String(cfg.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(cfg.insecure);
	const href = openHref(base);

	if (inst.kind === 'pikvm') {
		const auth = basicAuthFrom(String(cfg.login ?? ''));
		const headers = auth ? { Authorization: auth } : {};
		const [atx, streamer, msd] = await Promise.all([
			json(`${base}/api/atx`, { headers, insecure, label: inst.name }),
			json(`${base}/api/streamer`, { headers, insecure, label: inst.name }).catch(() => null),
			json(`${base}/api/msd`, { headers, insecure, label: inst.name }).catch(() => null)
		]);
		return mapPikvm(atx, streamer, msd, inst.name, { href, canControl });
	}

	// JetKVM / NanoKVM
	/** @type {Record<string, string>} */
	const headers = cfg.key ? { Authorization: `Bearer ${String(cfg.key)}` } : {};
	let payload = null;
	let label = /** @type {'JETKVM' | 'NANOKVM'} */ ('JETKVM');
	let hasSnapshot = false;
	for (const path of ['/api/device/status', '/device/status', '/api/vm/info']) {
		try {
			const res = await json(`${base}${path}`, {
				headers,
				insecure,
				label: inst.name,
				timeoutMs: 3500
			});
			if (res && typeof res === 'object') {
				payload = res;
				if (path === '/api/vm/info') {
					label = 'NANOKVM';
					hasSnapshot = true;
				}
				break;
			}
		} catch {
			// Essaie l'endpoint suivant.
		}
	}
	if (!payload) throw new Error(t('{name} : KVM injoignable', { name: inst.name }));
	return mapJetkvm(payload, inst.name, { href, label, hasSnapshot });
}

/**
 * Fetch binaire (snapshot JPEG/PNG) en validant le type MIME sans relayer d'erreur brute.
 * @param {string} url
 * @param {{ headers?: Record<string, string>, insecure?: boolean }} [opts]
 * @returns {Promise<{ bytes: Buffer, contentType: string } | null>}
 */
async function fetchBinaryImage(url, opts = {}) {
	if (!url) return null;
	// Node fetch ne respecte pas TLS insecure par appel : on réutilise https/http natifs avec TLS optionnel.
	const { Agent } = await import('node:https');
	const parsed = new URL(url);
	const dispatcher =
		parsed.protocol === 'https:' && opts.insecure
			? { agent: new Agent({ rejectUnauthorized: false }) }
			: null;
	const mod = parsed.protocol === 'https:' ? await import('node:https') : await import('node:http');
	return await new Promise((resolve) => {
		const req = mod.request(
			parsed,
			{
				method: 'GET',
				headers: opts.headers ?? {},
				timeout: 5000,
				...(dispatcher ?? {})
			},
			(res) => {
				if ((res.statusCode ?? 500) >= 400) {
					res.resume();
					return resolve(null);
				}
				const ct = String(res.headers['content-type'] ?? 'image/jpeg')
					.split(';')[0]
					.trim();
				if (!ct.startsWith('image/')) {
					res.resume();
					return resolve(null);
				}
				/** @type {Buffer[]} */
				const chunks = [];
				let size = 0;
				res.on('data', (chunk) => {
					size += chunk.length;
					if (size <= 4 * 1024 * 1024) chunks.push(chunk);
				});
				res.on('end', () => {
					const bytes = Buffer.concat(chunks);
					resolve(bytes.length ? { bytes, contentType: ct } : null);
				});
			}
		);
		req.on('error', () => resolve(null));
		req.on('timeout', () => {
			req.destroy();
			resolve(null);
		});
		req.end();
	});
}

const STREAM_BOUNDARY = 'preemdeskframe';

/**
 * Formate une image unique en partie `multipart/x-mixed-replace`.
 * @param {Buffer} bytes
 * @param {string} contentType
 */
function mjpegPart(bytes, contentType = 'image/jpeg') {
	const header = Buffer.from(
		`--${STREAM_BOUNDARY}\r\nContent-Type: ${contentType}\r\nContent-Length: ${bytes.length}\r\n\r\n`,
		'ascii'
	);
	return Buffer.concat([header, bytes, Buffer.from('\r\n', 'ascii')]);
}

/**
 * Diffuse un flux MJPEG en continu (natif port 6000 pour Bambu A1/P1, ou rafraîchissement d'aperçus HTTP).
 * Coupe immédiatement la connexion amont quand la requête navigateur est annulée.
 * @param {'printer3d' | 'kvm'} kind
 * @param {string} sourceName
 * @param {AbortSignal} signal
 */
export function hardwareCameraStream(kind, sourceName, signal) {
	const instances = providerInstances(getConfig().config.providers);
	const inst = instances.find((item) => item.name === sourceName);
	if (!inst) return null;
	const cfg = inst.config ?? {};

	let cleanup = () => {};
	let closed = false;

	const body = new ReadableStream({
		start(controller) {
			const stop = () => {
				if (closed) return;
				closed = true;
				cleanup();
				try {
					controller.close();
				} catch {
					// Flux déjà fermé.
				}
			};
			const push = (/** @type {Buffer} */ bytes, /** @type {string} */ ct = 'image/jpeg') => {
				if (closed) return;
				try {
					controller.enqueue(mjpegPart(bytes, ct));
				} catch {
					stop();
				}
			};

			signal.addEventListener('abort', stop, { once: true });

			if (kind === 'printer3d' && inst.kind === 'bambulab') {
				cleanup = subscribeBambuCamera({
					host: String(cfg.host ?? ''),
					key: String(cfg.key ?? ''),
					onFrame: (frame) => push(frame, 'image/jpeg'),
					onEnd: stop
				});
				return;
			}

			/** @type {ReturnType<typeof setTimeout> | undefined} */
			let timer;
			const loop = async () => {
				while (!closed) {
					const shot = await hardwareSnapshot(kind, sourceName).catch(() => null);
					if (closed) break;
					if (shot?.bytes?.length) push(shot.bytes, shot.contentType);
					await new Promise((done) => {
						timer = setTimeout(done, 1200);
					});
				}
			};
			cleanup = () => clearTimeout(timer);
			loop().catch(stop);
		},
		cancel() {
			closed = true;
			cleanup();
		}
	});

	return {
		contentType: `multipart/x-mixed-replace; boundary=${STREAM_BOUNDARY}`,
		body
	};
}

/**
 * Capture un aperçu JPEG/PNG pour une imprimante 3D ou un KVM sur IP déclaré dans la config.
 * @param {'printer3d' | 'kvm'} kind
 * @param {string} sourceName
 */
export async function hardwareSnapshot(kind, sourceName) {
	const instances = providerInstances(getConfig().config.providers);
	const inst = instances.find((item) => item.name === sourceName);
	if (!inst) return null;
	const cfg = inst.config ?? {};
	const base = String(cfg.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(cfg.insecure);

	if (kind === 'printer3d') {
		/** @type {Record<string, string>} */
		const headers = cfg.key ? { 'X-Api-Key': String(cfg.key) } : {};
		if (inst.kind === 'moonraker') {
			const snapUrl = resolveSnapshotUrl(base, '/webcam/?action=snapshot');
			return fetchBinaryImage(snapUrl, { headers, insecure });
		}
		if (inst.kind === 'octoprint') {
			const snapUrl = resolveSnapshotUrl(base, '/webcam/?action=snapshot');
			return fetchBinaryImage(snapUrl, { headers, insecure });
		}
		if (inst.kind === 'bambulab') {
			return readBambuSnapshot({
				host: String(cfg.host ?? ''),
				key: String(cfg.key ?? '')
			});
		}
		return null;
	}

	if (kind === 'kvm') {
		if (inst.kind === 'pikvm') {
			const auth = basicAuthFrom(String(cfg.login ?? ''));
			/** @type {Record<string, string>} */
			const headers = auth ? { Authorization: auth } : {};
			return fetchBinaryImage(`${base}/api/streamer/snapshot`, { headers, insecure });
		}
		if (inst.kind === 'jetkvm') {
			/** @type {Record<string, string>} */
			const headers = cfg.key ? { Authorization: `Bearer ${String(cfg.key)}` } : {};
			return fetchBinaryImage(`${base}/api/vm/screen`, { headers, insecure });
		}
	}
	return null;
}

const PIKVM_ATX_MAP = /** @type {const} */ ({
	on: 'on',
	off: 'off',
	reset: 'reset_hard'
});

/** PiKVM répond `{ ok, result }` : un `ok: false` dément un code 2xx. @param {string} body */
function isRefusal(body) {
	try {
		return JSON.parse(body)?.ok === false;
	} catch {
		return false;
	}
}

/**
 * Envoie une action ATX (`on`, `off`, `reset`) vers un PiKVM déclaré.
 * @param {string} sourceName
 * @param {'on' | 'off' | 'reset'} action
 * @param {(url: string, options?: any) => Promise<any>} post
 */
export async function triggerPikvmAtx(sourceName, action, post) {
	const instances = providerInstances(getConfig().config.providers);
	const inst = instances.find((item) => item.name === sourceName);
	if (!inst) return { ok: false, status: 404, message: t('KVM introuvable') };
	if (inst.kind !== 'pikvm') {
		return { ok: false, status: 400, message: t('Actions ATX disponibles uniquement sur PiKVM') };
	}
	const mapped = PIKVM_ATX_MAP[action];
	if (!mapped) return { ok: false, status: 400, message: t('Action ATX invalide') };

	const cfg = inst.config ?? {};
	const base = String(cfg.url ?? '').replace(/\/+$/, '');
	const auth = basicAuthFrom(String(cfg.login ?? ''));
	/** @type {Record<string, string>} */
	const headers = auth ? { Authorization: auth } : {};
	const { status, body } = await post(`${base}/api/atx/power?action=${mapped}`, {
		method: 'POST',
		body: '',
		headers,
		insecure: Boolean(cfg.insecure),
		label: inst.name
	});
	// En 502 : chez Preemdesk, un 401 dirait que le mode admin est fermé.
	if (status === 401 || status === 403) {
		return { ok: false, status: 502, message: t('Identifiants KVM refusés.') };
	}
	if (status < 200 || status >= 300) {
		return {
			ok: false,
			status: 502,
			message: t('Impulsion ATX refusée par le KVM (HTTP {status}).', { status })
		};
	}
	if (isRefusal(body)) {
		return { ok: false, status: 502, message: t('Le KVM n’a pas exécuté l’impulsion ATX.') };
	}
	return {
		ok: true,
		status: 200,
		message: t('ATX {action} envoyé ({name}).', { action: action.toUpperCase(), name: inst.name })
	};
}
