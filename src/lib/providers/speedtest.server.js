import { t } from '#lib/i18n/t.js';
import http from 'node:http';
import https from 'node:https';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HISTORY_DIR, archiveOf } from '#lib/history/recorder.server.js';
import { latencyStats } from './latency.js';

/**
 * Le test de débit, fait par Preemdesk lui-même avec le protocole de LibreSpeed : télécharger des données
 * aléatoires (`garbage.php`), en envoyer (`empty.php`), chronométrer. Rien n'est envoyé à librespeed.org :
 * pas de télémétrie. Il consomme réellement du débit (environ 8 s à pleine vitesse dans chaque sens) : il
 * ne part que si `speedtest:` est dans le YAML, une fois par jour par défaut.
 */

/** La liste des serveurs publics, celle de librespeed.org et de son outil en ligne de commande. */
export const SERVER_LIST = 'https://librespeed.org/backend-servers/servers.php';
const DOWN_STREAMS = 6;
const UP_STREAMS = 3;
/** Les premières secondes ne comptent pas : le temps que les connexions prennent leur vitesse. */
const DOWN_GRACE_MS = 1500;
const UP_GRACE_MS = 2000;
const PING_TRIES = 10;
/** Un bloc envoyé pendant le test de montée : assez gros pour remplir le tuyau, assez petit pour finir vite. */
const UPLOAD_BLOCK = randomBytes(1024 * 1024);
/** Les mesures gardées dans l'historique, en Mb/s et en ms. */
export const SPEED_MEASURES = ['down', 'up', 'ping'];
export const SPEED_ID = 'speedtest';

/** @typedef {{ name: string, server: string, dlURL: string, ulURL: string, pingURL: string }} Server */
/** @typedef {{ at: number, down: number, up: number, ping: number | null, jitter: number | null, server: string }} Result */

/**
 * L'adresse d'un chemin d'un serveur : `server` peut finir ou non par une barre, et commencer par `//`.
 * @param {Server} server
 * @param {string} path
 */
export function serverUrl(server, path) {
	const base = server.server.startsWith('//') ? `https:${server.server}` : server.server;
	return new URL(path, base.endsWith('/') ? base : `${base}/`).href;
}

/**
 * Un serveur à soi, donné par son adresse : les chemins par défaut de l'image Docker de LibreSpeed.
 * @param {string} url
 * @returns {Server}
 */
export const ownServer = (url) => ({
	name: new URL(url).host,
	server: url,
	dlURL: 'backend/garbage.php',
	ulURL: 'backend/empty.php',
	pingURL: 'backend/empty.php'
});

/** Le serveur de test refuse : ses octets ne mesurent rien. */
class RefusedError extends Error {}

/**
 * Une requête dont on ne garde rien du corps, seulement sa taille, au fil de l'eau.
 * @param {string} url
 * @param {{ method?: string, body?: Buffer, signal: AbortSignal, onBytes?: (n: number) => void }} options
 * @returns {Promise<void>}
 */
function stream(url, { method = 'GET', body, signal, onBytes }) {
	return new Promise((done, fail) => {
		const client = url.startsWith('https:') ? https : http;
		const req = client.request(
			url,
			{
				method,
				signal,
				headers: body
					? { 'Content-Type': 'application/octet-stream', 'Content-Length': body.length }
					: { 'Cache-Control': 'no-store' }
			},
			(res) => {
				const status = res.statusCode ?? 0;
				if (status < 200 || status >= 300) {
					res.resume();
					return fail(new RefusedError(t('le serveur de test répond HTTP {status}', { status })));
				}
				res.on('data', (chunk) => !body && onBytes?.(chunk.length));
				res.on('end', done);
				res.on('error', fail);
			}
		);
		req.on('error', fail);
		if (body) {
			req.end(body, () => onBytes?.(body.length));
		} else req.end();
	});
}

/**
 * Pendant `ms`, `streams` boucles qui relancent chacune leur requête ; le débit compte les octets d'après la
 * période de grâce. En Mb/s. Une réponse d'erreur du serveur arrête tout : le test échoue, sans mesure.
 * @param {number} streams
 * @param {number} ms
 * @param {number} grace
 * @param {(signal: AbortSignal, count: (n: number) => void) => Promise<void>} once
 */
async function transfer(streams, ms, grace, once) {
	const controller = new AbortController();
	const started = performance.now();
	let counted = 0;
	const count = (/** @type {number} */ n) => {
		if (performance.now() - started >= grace) counted += n;
	};
	/** @type {RefusedError | undefined} */
	let refused;
	const stop = setTimeout(() => controller.abort(), ms);
	await Promise.all(
		Array.from({ length: streams }, async () => {
			while (!controller.signal.aborted) {
				await once(controller.signal, count).catch((error) => {
					if (!(error instanceof RefusedError)) return;
					refused ??= error;
					controller.abort();
				});
			}
		})
	);
	clearTimeout(stop);
	if (refused) throw refused;
	const seconds = Math.max(0.001, (Math.min(performance.now() - started, ms) - grace) / 1000);
	return Math.round(((counted * 8) / seconds / 1e6) * 10) / 10;
}

/**
 * La latence HTTP d'un serveur : quelques requêtes vides, l'une après l'autre.
 * @param {Server} server
 * @param {number} tries
 */
async function httpPing(server, tries) {
	const url = serverUrl(server, server.pingURL);
	/** @type {(number | null)[]} */
	const times = [];
	for (let i = 0; i < tries; i++) {
		const started = performance.now();
		const ok = await stream(`${url}?r=${Math.random()}`, { signal: AbortSignal.timeout(2000) })
			.then(() => true)
			.catch(() => false);
		times.push(ok ? performance.now() - started : null);
	}
	return latencyStats(times);
}

/**
 * Le serveur public le plus proche : celui qui répond le plus vite, parmi tous, par lots.
 * @param {Server[]} servers
 */
async function nearest(servers) {
	/** @type {{ server: Server, ms: number }[]} */
	const timed = [];
	for (let i = 0; i < servers.length; i += 16) {
		const batch = servers.slice(i, i + 16);
		const results = await Promise.all(batch.map((server) => httpPing(server, 2)));
		results.forEach((result, j) => {
			if (result.ms !== null) timed.push({ server: batch[j], ms: result.ms });
		});
	}
	timed.sort((a, b) => a.ms - b.ms);
	return timed[0]?.server ?? null;
}

/** @returns {Promise<Server[]>} */
async function publicServers() {
	const response = await fetch(SERVER_LIST, { signal: AbortSignal.timeout(10000) });
	if (!response.ok)
		throw new Error(t('liste des serveurs : HTTP {status}', { status: response.status }));
	const list = await response.json();
	return Array.isArray(list)
		? list.filter(
				(/** @type {any} */ s) => typeof s?.server === 'string' && s.dlURL && s.ulURL && s.pingURL
			)
		: [];
}

/**
 * Le serveur du test : une adresse à soi, un serveur public par son nom ou son numéro, sinon le plus proche.
 * @param {string | number | undefined} choice
 */
async function serverFor(choice) {
	if (typeof choice === 'string' && /^https?:\/\//.test(choice)) return ownServer(choice);
	const servers = await publicServers();
	if (choice !== undefined && choice !== 'auto') {
		const wanted = String(choice).toLowerCase();
		const found = servers.find(
			(/** @type {any} */ s) => String(s.id) === wanted || s.name.toLowerCase().includes(wanted)
		);
		if (found) return found;
	}
	return nearest(servers);
}

/**
 * Un test complet : latence, descente, montée.
 * @param {{ server?: string | number, seconds?: number }} options
 * @returns {Promise<Result>}
 */
export async function runSpeedtest({ server: choice, seconds = 8 } = {}) {
	const server = await serverFor(choice);
	if (!server) throw new Error(t('aucun serveur de test joignable'));
	const ping = await httpPing(server, PING_TRIES);
	const ms = seconds * 1000;
	const down = await transfer(DOWN_STREAMS, ms + DOWN_GRACE_MS, DOWN_GRACE_MS, (signal, count) =>
		stream(`${serverUrl(server, server.dlURL)}?ckSize=25&r=${Math.random()}`, {
			signal,
			onBytes: count
		})
	);
	const up = await transfer(UP_STREAMS, ms + UP_GRACE_MS, UP_GRACE_MS, (signal, count) =>
		stream(`${serverUrl(server, server.ulURL)}?r=${Math.random()}`, {
			method: 'POST',
			body: UPLOAD_BLOCK,
			signal,
			onBytes: count
		})
	);
	return { at: Date.now(), down, up, ping: ping.ms, jitter: ping.jitter, server: server.name };
}

/** Le dernier résultat, gardé à côté de l'historique : un redémarrage ne relance pas un test. */
const LAST_FILE = join(HISTORY_DIR, 'speedtest-last.json');

/**
 * Sur `globalThis`, comme le relevé : le rechargement à chaud ne lance pas deux veilles.
 * @type {{ __preemdeskSpeed?: { last: Result | null, running: boolean, error: string | null, timer?: ReturnType<typeof setInterval>, options: () => any } }}
 */
const holder = /** @type {any} */ (globalThis);

function state() {
	if (!holder.__preemdeskSpeed) {
		/** @type {Result | null} */
		let last = null;
		try {
			last = JSON.parse(readFileSync(LAST_FILE, 'utf8'));
		} catch {
			last = null;
		}
		holder.__preemdeskSpeed = { last, running: false, error: null, options: () => null };
	}
	return holder.__preemdeskSpeed;
}

/** Ce que la carte montre : le dernier test, s'il tourne, sa dernière erreur. */
export function speedState() {
	const { last, running, error } = state();
	return { last, running, error };
}

/**
 * Lance un test maintenant, sauf s'il en tourne déjà un. Le résultat entre dans l'historique et dans le fichier.
 * @param {{ server?: string | number, seconds?: number }} options
 */
export async function testNow(options) {
	const current = state();
	if (current.running) return false;
	current.running = true;
	try {
		const result = await runSpeedtest(options);
		current.last = result;
		current.error = null;
		archiveOf(SPEED_ID, SPEED_MEASURES).add(Math.floor(result.at / 1000), result);
		mkdirSync(HISTORY_DIR, { recursive: true });
		writeFileSync(`${LAST_FILE}.tmp`, JSON.stringify(result));
		renameSync(`${LAST_FILE}.tmp`, LAST_FILE);
	} catch (error) {
		current.error = error instanceof Error ? error.message : String(error);
		console.error(t('[preemdesk] test de débit : {error}', { error: current.error }));
	} finally {
		current.running = false;
	}
	return true;
}

/**
 * La veille : toutes les 10 minutes, un test si le dernier date de plus de `every` heures. Les réglages sont
 * relus à chaque fois : retirer `speedtest:` du YAML l'arrête.
 * @param {() => { every?: number, server?: string | number, seconds?: number } | undefined} options
 */
export function startSpeedtest(options) {
	const current = state();
	current.options = options;
	if (current.timer) return;
	const check = () => {
		const settings = current.options();
		if (!settings || current.running) return;
		const everyMs = (settings.every ?? 24) * 3600_000;
		if (current.last && Date.now() - current.last.at < everyMs) return;
		testNow(settings);
	};
	current.timer = setInterval(check, 10 * 60_000);
	current.timer.unref?.();
	// Une minute après le démarrage : le serveur a fini de se lever, et le premier relevé de latence est passé.
	setTimeout(check, 60_000).unref?.();
}
