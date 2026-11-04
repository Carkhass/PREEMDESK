import { copyFileSync, existsSync, readFileSync, renameSync, watch, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { CONFIG } from './defaults.js';
import { parseConfigText } from './parse.js';
import { applyEdits } from './write.js';

const CONFIG_PATH = resolve(process.env.PREEMDESK_CONFIG ?? 'config/preemdesk.yaml');
const ENV_PATH = resolve('.env');
const DEBOUNCE_MS = 150;
/** Notre propre écriture a déjà été rechargée : la surveillance du fichier ne la compte pas deux fois. */
const OWN_WRITE_MS = 1000;

let ownWriteAt = 0;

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
			if (changed !== name || Date.now() - ownWriteAt < OWN_WRITE_MS) return;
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

/** L'interface peut-elle écrire ? Il faut un fichier à modifier, et `PREEMDESK_READONLY` non posé. */
export function canEditConfig() {
	const flag = readEnv().PREEMDESK_READONLY;
	return existsSync(CONFIG_PATH) && !flag;
}

/**
 * Écrit des modifications, après avoir vérifié que le fichier obtenu reste valide. L'ancienne
 * version reste à côté en `.bak`, et le remplacement est atomique.
 * @param {import('./write.js').ConfigEdits} edits
 * @returns {{ errors: import('./parse.js').ConfigError[], revision: number }}
 */
export function saveEdits(edits) {
	const next = applyEdits(readFileSync(CONFIG_PATH, 'utf8'), edits);
	const { errors } = parseConfigText(next, readEnv());
	if (errors.length) return { errors, revision: getConfig().revision };

	const temporary = `${CONFIG_PATH}.tmp`;
	ownWriteAt = Date.now();
	copyFileSync(CONFIG_PATH, `${CONFIG_PATH}.bak`);
	writeFileSync(temporary, next);
	renameSync(temporary, CONFIG_PATH);
	store.__preemdeskConfig = load(store.__preemdeskConfig);
	return { errors: [], revision: store.__preemdeskConfig.revision };
}

/** @returns {ConfigState} */
export function getConfig() {
	if (!store.__preemdeskConfig) {
		store.__preemdeskConfig = load(undefined);
		startWatching();
	}
	return store.__preemdeskConfig;
}
