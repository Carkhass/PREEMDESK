import { createHash, randomBytes } from 'node:crypto';
import { getConfig, isReadOnly, readTerminalPassword } from '#lib/config/load.server.js';
import { providerInstances } from '#lib/config/instances.js';
import { createThrottle } from '#lib/auth/session.server.js';

/**
 * Le verrou du terminal. Par défaut, la carte n'est qu'un journal ; UNLOCK, avec le mot de passe du
 * terminal (`PREEMDESK_TERMINAL_PASSWORD`, à part de celui des réglages), ouvre le shell pour ce
 * navigateur seul. Le serveur garde les déverrouillages en mémoire : un redémarrage, un changement de
 * mot de passe ou 15 minutes sans rien taper referment tout.
 */
export const UNLOCK_COOKIE = 'preemdesk_terminal';
/** Sans rien taper pendant ce temps, le terminal se reverrouille. */
export const IDLE_MS = 15 * 60 * 1000;
/** Même actif, un déverrouillage ne dure pas plus d'une journée de travail. */
export const MAX_MS = 8 * 60 * 60 * 1000;

/** @param {string} text */
const digest = (text) => createHash('sha256').update(text).digest('hex');

/**
 * Sur `globalThis` : le rechargement à chaud ne referme pas les sessions en cours.
 * @type {{ __preemdeskUnlock?: { tokens: Map<string, { created: number, active: number, key: string }>, throttle: ReturnType<typeof createThrottle> } }}
 */
const holder = /** @type {any} */ (globalThis);

function store() {
	holder.__preemdeskUnlock ??= { tokens: new Map(), throttle: createThrottle() };
	return holder.__preemdeskUnlock;
}

/** Le terminal peut-il s'ouvrir : un mot de passe à lui, et l'écriture permise. */
export const terminalAvailable = () => !!readTerminalPassword() && !isReadOnly();

/**
 * Les machines du terminal : les sources `kind: ssh`, dans l'ordre du fichier.
 * @returns {{ name: string, config: import('./ssh.server.js').SshTarget }[]}
 */
export function sshTargets() {
	return providerInstances(getConfig().config.providers)
		.filter((instance) => instance.kind === 'ssh')
		.map(({ name, config }) => ({
			name,
			config: /** @type {import('./ssh.server.js').SshTarget} */ (config)
		}));
}

/**
 * Un nouveau déverrouillage, après vérification du mot de passe par l'appelant.
 * @param {number} [now]
 */
export function unlock(now = Date.now()) {
	const token = randomBytes(32).toString('base64url');
	store().tokens.set(token, {
		created: now,
		active: now,
		key: digest(readTerminalPassword() ?? '')
	});
	return token;
}

/**
 * Le déverrouillage tient-il encore ? Il tombe avec l'inactivité, l'âge, un nouveau mot de passe ou
 * le mode lecture seule.
 * @param {string | undefined} token
 * @param {number} [now]
 */
export function isUnlocked(token, now = Date.now()) {
	if (!token) return false;
	const { tokens } = store();
	const entry = tokens.get(token);
	if (!entry) return false;
	const password = readTerminalPassword();
	const stale =
		!password ||
		isReadOnly() ||
		entry.key !== digest(password) ||
		now - entry.active > IDLE_MS ||
		now - entry.created > MAX_MS;
	if (stale) tokens.delete(token);
	return !stale;
}

/**
 * Quelque chose a été tapé : l'inactivité repart de zéro.
 * @param {string} token
 * @param {number} [now]
 */
export function touch(token, now = Date.now()) {
	const entry = store().tokens.get(token);
	if (entry) entry.active = now;
}

/** @param {string | undefined} token */
export function lock(token) {
	if (token) store().tokens.delete(token);
}

export const unlockThrottle = () => store().throttle;

/**
 * La valeur d'un cookie dans l'en-tête brut d'une requête (celle du WebSocket n'a pas d'API Cookies).
 * @param {string | undefined} header
 * @param {string} name
 */
export function cookieValue(header, name) {
	for (const part of (header ?? '').split(';')) {
		const at = part.indexOf('=');
		if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
	}
	return undefined;
}
