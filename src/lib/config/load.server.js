import { existsSync, readFileSync, watch } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { CONFIG } from './defaults.js';
import { parseConfigText } from './parse.js';

const CONFIG_PATH = resolve(process.env.PREEMDESK_CONFIG ?? 'config/preemdesk.yaml');
const ENV_PATH = resolve('.env');
const DEBOUNCE_MS = 150;

/**
 * @typedef {{ config: any, revision: number, errors: import('./parse.js').ConfigError[] }} ConfigState
 */

/** Sur `globalThis` : le rechargement à chaud de Vite ne doit pas multiplier les surveillances. */
const store = /** @type {{ __preemdeskConfig?: ConfigState }} */ (globalThis);

/** L'environnement du processus prime sur `.env` (Docker, par exemple). */
function readEnv() {
	const file = existsSync(ENV_PATH) ? parseEnv(readFileSync(ENV_PATH, 'utf8')) : {};
	return { ...file, ...process.env };
}

/**
 * Recharge la config. Si le fichier est invalide, la dernière version valide reste en
 * service et les erreurs sont signalées dans l'interface.
 * @param {ConfigState | undefined} previous
 * @returns {ConfigState}
 */
function load(previous) {
	const revision = (previous?.revision ?? 0) + 1;
	if (!existsSync(CONFIG_PATH)) return { config: CONFIG, revision, errors: [] };
	try {
		const { config, errors } = parseConfigText(readFileSync(CONFIG_PATH, 'utf8'), readEnv());
		for (const { key, line, message } of errors) {
			console.error(`[preemdesk] config ${line ? `ligne ${line}, ` : ''}${key} : ${message}`);
		}
		return { config: config ?? previous?.config ?? CONFIG, revision, errors };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return {
			config: previous?.config ?? CONFIG,
			revision,
			errors: [{ key: 'fichier', line: null, message: `lecture impossible : ${message}` }]
		};
	}
}

function startWatching() {
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer;
	/** @param {string} path */
	const follow = (path) => {
		const name = basename(path);
		// On surveille le dossier : les éditeurs remplacent souvent le fichier en l'enregistrant.
		const watcher = watch(dirname(path), (_, changed) => {
			if (changed !== name) return;
			clearTimeout(timer);
			timer = setTimeout(() => {
				store.__preemdeskConfig = load(store.__preemdeskConfig);
			}, DEBOUNCE_MS);
		});
		watcher.unref();
		watcher.on('error', () => {});
	};
	try {
		follow(CONFIG_PATH);
		follow(ENV_PATH);
	} catch {
		// Pas de dossier de config : les valeurs par défaut restent en service.
	}
}

/** @returns {ConfigState} */
export function getConfig() {
	if (!store.__preemdeskConfig) {
		store.__preemdeskConfig = load(undefined);
		startWatching();
	}
	return store.__preemdeskConfig;
}
