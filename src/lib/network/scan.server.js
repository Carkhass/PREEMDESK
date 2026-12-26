import { t } from '#lib/i18n/t.js';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import {
	SCAN_PORTS,
	SCAN_PROBES,
	annotateFindings,
	fingerprintHttp,
	isPrivateIpv4Int,
	parseScanTargets
} from './scan.js';

const TCP_TIMEOUT_MS = 240;
const HTTP_TIMEOUT_MS = 1200;
const CONCURRENCY = 160;
const MAX_READ_BYTES = 8192;

/**
 * Liste les sous-réseaux `/24` privés vus sur les interfaces réseau de l'hôte
 * (ex. `192.168.1.0/24`), les bridges Docker virtuels en dernier.
 * @returns {{ cidr: string, interface: string, address: string, virtual: boolean }[]}
 */
export function localSubnets() {
	const ifaces = os.networkInterfaces();
	/** @type {{ cidr: string, interface: string, address: string, virtual: boolean }[]} */
	const found = [];
	/** @type {Set<string>} */
	const seen = new Set();

	for (const [name, addrs] of Object.entries(ifaces)) {
		if (!addrs) continue;
		for (const info of addrs) {
			if (info.family !== 'IPv4' || info.internal) continue;
			const parts = info.address.split('.').map(Number);
			if (parts.length !== 4) continue;
			const num = ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
			if (!isPrivateIpv4Int(num)) continue;
			const cidr = `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
			if (seen.has(cidr)) continue;
			seen.add(cidr);
			const virtual =
				/^(docker|br-|veth|virbr|tun|wg|tailscale|vEthernet)/i.test(name) ||
				(parts[0] === 172 && parts[1] >= 17 && parts[1] <= 31);
			found.push({ cidr, interface: name, address: info.address, virtual });
		}
	}
	return found.sort((a, b) => Number(a.virtual) - Number(b.virtual));
}

/**
 * @param {string} host
 * @param {number} port
 * @returns {Promise<boolean>}
 */
function checkTcp(host, port) {
	return new Promise((resolve) => {
		const socket = new net.Socket();
		let done = false;
		/** @param {boolean} ok */
		const finish = (ok) => {
			if (done) return;
			done = true;
			socket.destroy();
			resolve(ok);
		};
		socket.setTimeout(TCP_TIMEOUT_MS);
		socket.once('connect', () => finish(true));
		socket.once('timeout', () => finish(false));
		socket.once('error', () => finish(false));
		socket.connect(port, host);
	});
}

/**
 * @param {string} host
 * @param {number} port
 * @param {boolean} tls
 * @param {string} path
 */
function peekHttp(host, port, tls, path) {
	return new Promise((resolve) => {
		const mod = tls ? https : http;
		let settled = false;
		/** @param {any} value */
		const finish = (value) => {
			if (settled) return;
			settled = true;
			resolve(value);
		};
		const req = mod.request(
			{
				host,
				port,
				path,
				method: 'GET',
				timeout: HTTP_TIMEOUT_MS,
				rejectUnauthorized: false,
				headers: {
					Accept: 'text/html,application/json,text/plain,*/*',
					'User-Agent': 'Preemdesk-Discovery/1.0'
				}
			},
			(res) => {
				let bytes = 0;
				/** @type {Buffer[]} */
				const chunks = [];
				res.on('data', (chunk) => {
					const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
					if (bytes < MAX_READ_BYTES) {
						chunks.push(buf.subarray(0, MAX_READ_BYTES - bytes));
						bytes += buf.length;
					}
					if (bytes >= MAX_READ_BYTES) res.destroy();
				});
				const done = () => {
					/** @type {Record<string, string>} */
					const headers = {};
					for (const [k, v] of Object.entries(res.headers)) {
						if (typeof v === 'string') headers[k] = v;
					}
					finish({
						status: res.statusCode ?? 200,
						headers,
						body: Buffer.concat(chunks).toString('utf8')
					});
				};
				res.once('end', done);
				res.once('close', done);
			}
		);
		req.once('timeout', () => {
			req.destroy();
			finish(null);
		});
		req.once('error', () => finish(null));
		req.end();
	});
}

/**
 * Sonde un port NUT (3493) en lecture seule pour confirmer la bannière UPS.
 * @param {string} host
 */
function probeNut(host) {
	return new Promise((resolve) => {
		const socket = new net.Socket();
		let buf = '';
		let settled = false;
		/** @param {boolean} ok */
		const finish = (ok) => {
			if (settled) return;
			settled = true;
			socket.destroy();
			resolve(ok);
		};
		socket.setTimeout(HTTP_TIMEOUT_MS);
		socket.once('connect', () => socket.write('LIST UPS\n'));
		socket.on('data', (chunk) => {
			buf += chunk.toString('utf8');
			if (/BEGIN LIST UPS|END LIST UPS|ERR /i.test(buf) || buf.length > 256) {
				finish(/BEGIN LIST UPS|END LIST UPS/i.test(buf));
			}
		});
		socket.once('timeout', () => finish(false));
		socket.once('error', () => finish(false));
		socket.connect(3493, host);
	});
}

/**
 * @template T, R
 * @param {T[]} items
 * @param {number} limit
 * @param {(item: T) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
async function mapPool(items, limit, worker) {
	const results = new Array(items.length);
	let cursor = 0;
	const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (cursor < items.length) {
			const i = cursor++;
			results[i] = await worker(items[i]);
		}
	});
	await Promise.all(runners);
	return results;
}

/**
 * Exécute un scan réseau léger sur `target` (sous-réseau `/24` ou IP(s) privées),
 * sans aucun envoi de secret.
 * @param {string} target
 * @param {{ services: string[], providers: Record<string, any> }} context
 */
export async function scanNetwork(target, context) {
	const started = Date.now();
	const parsed = parseScanTargets(target);
	if (parsed.error)
		return { error: parsed.error, findings: [], hostsScanned: 0, openPorts: 0, durationMs: 0 };

	/** @type {{ host: string, port: number }[]} */
	const jobs = [];
	for (const host of parsed.hosts) {
		for (const port of SCAN_PORTS) jobs.push({ host, port });
	}

	/** @type {{ host: string, port: number }[]} */
	const open = [];
	await mapPool(jobs, CONCURRENCY, async (job) => {
		if (await checkTcp(job.host, job.port)) open.push(job);
	});

	const rawFindings = await mapPool(open, 24, async ({ host, port }) => {
		if (port === 3493) {
			const ok = await probeNut(host);
			return ok
				? {
						kind: 'nut',
						name: t('Onduleur (NUT)'),
						url: host,
						host,
						port,
						group: 'Maison',
						note: 'TCP 3493'
					}
				: null;
		}
		if (port === 3551) {
			return {
				kind: 'apcupsd',
				name: t('Onduleur (apcupsd)'),
				url: host,
				host,
				port,
				group: 'Maison',
				note: 'TCP 3551'
			};
		}
		const spec = SCAN_PROBES.find((p) => p.port === port);
		const path = spec?.path ?? '/';
		let tls = Boolean(spec?.tls);
		let sample = await peekHttp(host, port, tls, path);
		// Si HTTPS est refusé ou inversement (ex. port 8080 en HTTPS, 9000 en HTTP), essaie l'autre schéma.
		if (!sample && port !== 80) {
			tls = !tls;
			sample = await peekHttp(host, port, tls, path);
		}
		if (!sample) return null;
		// Détection rapide Shelly sur port 80 si la racine ne mentionne pas clairement l'appareil.
		if (port === 80 && !/pihole|pi-hole|adguard|unraid|openwrt|shelly/i.test(sample.body)) {
			const shelly = await peekHttp(host, 80, false, '/rpc/Shelly.GetStatus');
			if (shelly && shelly.status < 400 && /"sys":|"apower":|"switch:0"/i.test(shelly.body)) {
				sample = shelly;
			}
		}
		const id = fingerprintHttp({
			host,
			port,
			tls,
			status: sample.status,
			headers: sample.headers,
			body: sample.body
		});
		return { ...id, host, port };
	});

	const clean = rawFindings.filter((item) => item !== null);
	return {
		findings: annotateFindings(clean, context),
		hostsScanned: parsed.hosts.length,
		openPorts: open.length,
		durationMs: Date.now() - started
	};
}
