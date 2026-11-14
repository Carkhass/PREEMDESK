import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { Client } from 'ssh2';
import { CONFIG_DIR } from '#lib/config/load.server.js';

/**
 * Les connexions SSH du terminal. Une machine n'est jointe qu'une fois son empreinte validée : sans
 * elle, ou si elle change, la connexion s'arrête avant d'envoyer la moindre clé ou le moindre mot de
 * passe. La clé privée reste sur le serveur, lue à chaque connexion.
 *
 * @typedef {{
 *   host: string,
 *   user: string,
 *   keyFile?: string,
 *   passphrase?: string,
 *   password?: string,
 *   fingerprint?: string
 * }} SshTarget
 */

const READY_TIMEOUT_MS = 10000;
const KEEPALIVE_MS = 20000;

/**
 * L'empreinte d'une clé d'hôte, au format d'OpenSSH (`ssh-keygen -lf`) : `SHA256:` puis le base64.
 * @param {Buffer} key
 */
export const fingerprintOf = (key) =>
	`SHA256:${createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`;

/**
 * `hôte`, `hôte:port` ou `[ipv6]:port` ; le port 22 par défaut.
 * @param {string} text
 * @returns {{ host: string, port: number } | null}
 */
export function parseSshHost(text) {
	const match = /^(?:\[([^\]]+)\]|([^:\s/[\]]+))(?::(\d{1,5}))?$/.exec(text.trim());
	if (!match) return null;
	const port = match[3] ? Number(match[3]) : 22;
	if (port < 1 || port > 65535) return null;
	return { host: match[1] ?? match[2], port };
}

/**
 * La clé privée : un chemin absolu, ou relatif au dossier de la config (`ssh/id_ed25519`, soit
 * `/data/ssh/id_ed25519` en Docker).
 * @param {string} file
 */
export const keyPathOf = (file) => (isAbsolute(file) ? file : join(CONFIG_DIR, file));

/**
 * Une erreur de connexion, dite simplement, sans rien citer de la clé ni du mot de passe.
 * @param {unknown} error
 */
export function sshErrorText(error) {
	const { code, level, message } = /** @type {any} */ (error) ?? {};
	if (level === 'client-authentication') return 'identifiants refusés par la machine';
	if (level === 'client-timeout') return 'la machine ne répond pas';
	if (code === 'ECONNREFUSED') return 'connexion refusée : SSH écoute-t-il sur ce port ?';
	if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'hôte introuvable';
	if (code === 'EHOSTUNREACH' || code === 'ETIMEDOUT') return 'machine injoignable';
	if (code === 'ENOENT') return 'clé privée introuvable à ce chemin';
	if (typeof message === 'string' && /passphrase|private key|parse/i.test(message)) {
		return 'clé privée illisible : phrase de passe manquante ou fausse ?';
	}
	return 'connexion impossible';
}

/**
 * Les options de connexion, ou une erreur lisible.
 * @param {SshTarget} target
 * @param {(key: Buffer) => boolean} verify
 */
function connectOptions(target, verify) {
	const address = parseSshHost(target.host);
	if (!address) throw Object.assign(new Error('adresse invalide'), { code: 'EINVAL' });
	return {
		host: address.host,
		port: address.port,
		username: target.user,
		...(target.keyFile
			? { privateKey: readFileSync(keyPathOf(target.keyFile)), passphrase: target.passphrase }
			: {}),
		...(target.password ? { password: target.password } : {}),
		hostVerifier: verify,
		readyTimeout: READY_TIMEOUT_MS,
		keepaliveInterval: KEEPALIVE_MS
	};
}

/**
 * Ouvre un shell sur la machine. Refuse sans empreinte validée.
 * @param {SshTarget} target
 * @param {{ cols: number, rows: number }} size
 * @returns {Promise<{ stream: import('ssh2').ClientChannel, client: Client }>}
 */
export function openShell(target, size) {
	return new Promise((resolve, reject) => {
		if (!target.fingerprint) {
			reject(new Error('empreinte non validée : TESTER puis VALIDER dans les réglages'));
			return;
		}
		const client = new Client();
		let seen = '';
		const fail = (/** @type {unknown} */ error) => {
			client.end();
			reject(
				seen && seen !== target.fingerprint
					? new Error(`l’empreinte de la machine a changé (${seen}) : connexion refusée`)
					: new Error(sshErrorText(error))
			);
		};
		client.on('error', fail);
		client.on('ready', () => {
			client.shell({ term: 'xterm-256color', ...size }, (error, stream) => {
				if (error) fail(error);
				else resolve({ stream, client });
			});
		});
		try {
			client.connect(
				connectOptions(target, (key) => {
					seen = fingerprintOf(key);
					return seen === target.fingerprint;
				})
			);
		} catch (error) {
			fail(error);
		}
	});
}

/**
 * Le test des réglages. Sans empreinte validée, il lit seulement celle de la machine et s'arrête
 * avant de s'identifier ; avec, il va jusqu'à l'ouverture de session.
 * @param {SshTarget} target
 * @returns {Promise<{ ok: boolean, message: string, suggest?: { field: string, value: string, label: string } }>}
 */
export function probeSsh(target) {
	const started = Date.now();
	return new Promise((resolve) => {
		const client = new Client();
		let seen = '';
		/** @param {{ ok: boolean, message: string, suggest?: { field: string, value: string, label: string } }} result */
		const done = (result) => {
			client.end();
			resolve(result);
		};
		client.on('ready', () =>
			done({ ok: true, message: `connecté en ${Date.now() - started} ms, empreinte vérifiée` })
		);
		client.on('error', (error) => {
			if (seen && !target.fingerprint) {
				done({
					ok: false,
					message: `empreinte de la machine : ${seen}. Compare-la avec ssh-keygen -lf sur la machine, puis valide-la.`,
					suggest: { field: 'fingerprint', value: seen, label: 'VALIDER CETTE EMPREINTE' }
				});
			} else if (seen && seen !== target.fingerprint) {
				done({
					ok: false,
					message: `l’empreinte a changé : ${seen}, au lieu de celle validée. Machine réinstallée, ou interception ?`,
					suggest: { field: 'fingerprint', value: seen, label: 'VALIDER LA NOUVELLE' }
				});
			} else done({ ok: false, message: sshErrorText(error) });
		});
		try {
			// Sans identifiant, on lit quand même l'empreinte : la machine se valide d'abord.
			client.connect(
				connectOptions(target, (key) => {
					seen = fingerprintOf(key);
					return !!target.fingerprint && seen === target.fingerprint;
				})
			);
		} catch (error) {
			done({ ok: false, message: sshErrorText(error) });
		}
	});
}
