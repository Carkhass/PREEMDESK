import { locale, setLocale, t } from '#lib/i18n/t.js';
import {
	copyFileSync,
	existsSync,
	readFileSync,
	renameSync,
	statSync,
	unlinkSync,
	watch,
	writeFileSync
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { CONFIG, starterYaml } from './defaults.js';
import { parseConfigText } from './parse.js';
import { parseDocument } from 'yaml';
import { interpolate } from './interpolate.js';
import { guardRawEdit, plainSecrets } from './raw-edit.js';
import {
	applyBookmarks,
	applyServices,
	describeServices,
	describeSources,
	findUnusedEnvKeys,
	planSourceEdit,
	removeEnvKeys,
	removeSource,
	resolveForTest,
	setEnvValues
} from './sources-file.js';
import { applyEdits } from './write.js';
import { describeNotify, planNotifyEdit, removeNotify } from './notify-file.js';
import { backupCurrent, readBackup } from './backups.server.js';
import { hashPassword, isHash, verifyHash, verifyPlain } from '#lib/auth/password.server.js';

export const CONFIG_PATH = resolve(process.env.PREEMDESK_CONFIG ?? 'config/preemdesk.yaml');
/** Le dossier de la config : les notes et les fonds personnels vivent à côté d'elle. */
export const CONFIG_DIR = dirname(CONFIG_PATH);
/** Les styles de l'utilisateur, chargés après ceux de Preemdesk s'ils existent (`/custom.css`). */
export const CUSTOM_CSS_PATH = join(CONFIG_DIR, 'custom.css');
const ENV_PATH = resolve(process.env.PREEMDESK_ENV ?? '.env');
/** Fonds personnels : à côté de la config, dans le même volume Docker, jamais dans `static/`. */
export const WALLPAPER_DIR = resolve(
	process.env.PREEMDESK_WALLPAPERS ?? join(dirname(CONFIG_PATH), 'wallpapers')
);
const DEBOUNCE_MS = 150;
/** Notre propre écriture a déjà été rechargée : la surveillance du fichier ne la compte pas deux fois. */
const OWN_WRITE_MS = 1000;


/**
 * @typedef {{ config: any, revision: number, errors: import('./parse.js').ConfigError[] }} ConfigState
 */

/**
 * Sur `globalThis` : le rechargement à chaud de Vite ne doit pas multiplier les surveillances. La
 * surveillance, lancée une fois, appelle toujours le `load` du code courant (`__preemdeskLoad`) : sinon
 * elle relirait la config avec le schéma de son lancement, et refuserait un service ajouté depuis.
 * @type {{ __preemdeskConfig?: ConfigState, __preemdeskLoad?: typeof load, __preemdeskOwnWriteAt?: number }}
 */
const store = /** @type {any} */ (globalThis);

/**
 * `.env` lu, et la date et la taille du fichier qui l'ont donné. La garde de chaque requête le consulte
 * (`isCspOff`) : il n'est relu et reparsé que s'il a changé, à la main comme par les réglages.
 * @type {{ stamp: string, values: NodeJS.Dict<string> } | null}
 */
let envCache = null;

function readEnvFile() {
	let stat;
	try {
		stat = statSync(ENV_PATH);
	} catch {
		return {};
	}
	const stamp = `${stat.mtimeMs}:${stat.size}`;
	const cached =
		envCache?.stamp === stamp
			? envCache
			: (envCache = { stamp, values: parseEnv(readFileSync(ENV_PATH, 'utf8')) });
	return { ...cached.values };
}

/**
 * L'environnement du processus prime sur `.env` (docker-compose, pile Portainer). Une variable vide ne
 * compte pas : une ligne de docker-compose décommentée sans valeur ne masque pas celle du fichier.
 */
function readEnv() {
	const defined = Object.entries(process.env).filter(([, value]) => value !== '');
	return { ...readEnvFile(), ...secretFiles(), ...Object.fromEntries(defined) };
}

/** Plus court, ce serait un mot ordinaire : le masquer rendrait un journal illisible. */
const MIN_SECRET = 6;

/**
 * Les valeurs à masquer dans un journal avant de l'écrire : tout `.env`, les secrets en fichiers, et ce que le
 * YAML nomme ou Preemdesk lit dans l'environnement. Les plus longues d'abord : aucune ne laisse un reste.
 */
export function secretValues() {
	const env = readEnv();
	let yaml = '';
	try {
		yaml = readFileSync(CONFIG_PATH, 'utf8');
	} catch {
		// Pas de YAML : les valeurs de `.env` suffisent.
	}
	const names = new Set([
		...Object.keys(readEnvFile()),
		...Object.keys(secretFiles()),
		...Object.keys(env).filter((name) => /^PREEMDESK_.*PASSWORD/.test(name)),
		...[...yaml.matchAll(/\$\{(\w+)\}/g)].map(([, name]) => name)
	]);
	return [...names]
		.map((name) => env[name] ?? '')
		.filter((value) => value.length >= MIN_SECRET)
		.sort((a, b) => b.length - a.length);
}

/** Les hôtes que le YAML nomme dans une adresse : le diagnostic copié les remplace par des pseudonymes. */
export function configHosts() {
	try {
		const yaml = readFileSync(CONFIG_PATH, 'utf8');
		return [...new Set([...yaml.matchAll(/https?:\/\/([^/\s:'"}]+)/g)].map(([, host]) => host))];
	} catch {
		return [];
	}
}

/** @type {Record<string, string> | undefined} */
let secretCache;

/**
 * `NOM_FILE=/run/secrets/…` (secrets Docker, Vault, SOPS) : `NOM` prend le contenu du fichier, sans le
 * saut de ligne final. Lu seulement dans les variables du processus, jamais dans `.env`, que les réglages
 * écrivent : sinon ils pourraient faire lire n'importe quel fichier au serveur. `NOM` posé l'emporte.
 * shortcut: lu une fois par démarrage, comme les secrets Docker ; un secret changé demande un redémarrage.
 */
const secretFiles = () => (secretCache ??= secretFilesOf(process.env));

/**
 * @param {NodeJS.Dict<string>} env
 * @returns {Record<string, string>}
 */
export function secretFilesOf(env) {
	/** @type {Record<string, string>} */
	const found = {};
	for (const [key, path] of Object.entries(env)) {
		const name = key.endsWith('_FILE') ? key.slice(0, -5) : '';
		if (!name || !path) continue;
		try {
			found[name] = readFileSync(path, 'utf8').replace(/\r?\n$/, '');
		} catch (err) {
			console.error(t('[preemdesk] {key} : fichier illisible ({code})', { key, code: /** @type {any} */ (err).code ?? err }));
		}
	}
	return found;
}

/**
 * Le mot de passe admin, qui ouvre les réglages et, redemandé, le terminal. En clair
 * (`PREEMDESK_PASSWORD`, variable du conteneur ou `.env`), il l'emporte ; sinon son empreinte
 * (`PREEMDESK_PASSWORD_HASH`, écrite par le premier lancement ou un changement de mot de passe).
 * `key` signe les sessions : changer le mot de passe les ferme toutes. `fixed` : posé par le conteneur,
 * les réglages ne peuvent pas le changer.
 * @returns {{ plain?: string, hash?: string, key: string, fixed: boolean } | null}
 */
export function readAdmin() {
	const env = readEnv();
	const plain = env.PREEMDESK_PASSWORD;
	if (plain) {
		const fixed = !!(process.env.PREEMDESK_PASSWORD || secretFiles().PREEMDESK_PASSWORD);
		return { plain, key: plain, fixed };
	}
	const hash = env.PREEMDESK_PASSWORD_HASH;
	if (hash && isHash(hash)) {
		const fixed = !!(process.env.PREEMDESK_PASSWORD_HASH || secretFiles().PREEMDESK_PASSWORD_HASH);
		return { hash, key: hash, fixed };
	}
	return null;
}

/** La clé des sessions admin ; sans mot de passe admin, les réglages restent fermés. */
export function readPassword() {
	return readAdmin()?.key;
}

/**
 * Le mot de passe donné est-il celui de l'admin ?
 * @param {unknown} given
 */
export async function checkAdmin(given) {
	const admin = readAdmin();
	if (!admin) return false;
	return admin.plain ? verifyPlain(given, admin.plain) : verifyHash(given, admin.hash ?? '');
}

/**
 * Écrit l'empreinte d'un nouveau mot de passe admin dans `.env`, et retire de ce fichier un mot de passe
 * en clair qui l'emporterait. Refusé quand le conteneur pose le mot de passe lui-même.
 * @param {string} password
 * @returns {Promise<string | null>} Ce qui a empêché l'écriture, ou `null`.
 */
export async function writeAdminPassword(password) {
	if (readAdmin()?.fixed) {
		return t('mot de passe posé par une variable du conteneur : change-le là');
	}
	if (!canEditConfig()) return t('écriture coupée (PREEMDESK_READONLY)');
	// Hachage avant la lecture de `.env` : évite d'écraser une écriture survenue pendant scrypt.
	const hash = await hashPassword(password);
	const envText = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : '';
	const values = { PREEMDESK_PASSWORD_HASH: hash };
	if (readEnvFile().PREEMDESK_PASSWORD) Object.assign(values, { PREEMDESK_PASSWORD: '' });
	const next = setEnvValues(envText, values);
	if (next.errors.length) return t('empreinte impossible à écrire dans .env');
	writeEnvFile(next.text);
	return null;
}

/** L'empreinte (SHA-256) du jeton MCP de l'assistant ; sans elle, `/mcp` reste fermé. */
export function readMcpHash() {
	const hash = readEnv().PREEMDESK_MCP_TOKEN_HASH ?? '';
	return /^[0-9a-f]{64}$/.test(hash) ? hash : null;
}

/**
 * Écrit l'empreinte d'un nouveau jeton MCP dans `.env`, ou la retire (`null`).
 * @param {string | null} hash
 * @returns {string | null} Ce qui a empêché l'écriture, ou `null`.
 */
export function writeMcpHash(hash) {
	if (!canEditConfig()) return t('écriture coupée (PREEMDESK_READONLY)');
	const envText = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : '';
	const next = setEnvValues(envText, { PREEMDESK_MCP_TOKEN_HASH: hash ?? '' });
	if (next.errors.length) return t('empreinte impossible à écrire dans .env');
	writeEnvFile(next.text);
	return null;
}

/** L'empreinte (SHA-256) du jeton du webhook d'événements (`/api/events`). */
export function readEventsHash() {
	const hash = readEnv().PREEMDESK_EVENTS_TOKEN_HASH ?? '';
	return /^[0-9a-f]{64}$/.test(hash) ? hash : null;
}

/**
 * Écrit l'empreinte du jeton `/api/events` dans `.env`, ou la retire (`null`).
 * @param {string | null} hash
 * @returns {string | null} Ce qui a empêché l'écriture, ou `null`.
 */
export function writeEventsHash(hash) {
	if (!canEditConfig()) return t('écriture coupée (PREEMDESK_READONLY)');
	const envText = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : '';
	const next = setEnvValues(envText, { PREEMDESK_EVENTS_TOKEN_HASH: hash ?? '' });
	if (next.errors.length) return t('empreinte impossible à écrire dans .env');
	writeEnvFile(next.text);
	return null;
}

/**
 * Noms des variables de `.env` qui ne sont plus référencées par le YAML (hors `PREEMDESK_*`).
 * Ne renvoie jamais les valeurs.
 * @returns {string[]}
 */
export function readUnusedEnv() {
	if (!existsSync(ENV_PATH) || !existsSync(CONFIG_PATH)) return [];
	try {
		return findUnusedEnvKeys(readFileSync(ENV_PATH, 'utf8'), readFileSync(CONFIG_PATH, 'utf8'));
	} catch {
		return [];
	}
}

/**
 * Retire du fichier `.env` celles de ces variables que le YAML ne référence plus.
 * @param {string[]} names La liste affichée et confirmée : rien d'autre ne part.
 * @returns {{ removed: string[], error: string | null }}
 */
export function pruneUnusedEnv(names) {
	if (!canEditConfig()) return { removed: [], error: t('écriture coupée (PREEMDESK_READONLY)') };
	if (!existsSync(ENV_PATH) || !existsSync(CONFIG_PATH)) return { removed: [], error: null };
	const envText = readFileSync(ENV_PATH, 'utf8');
	const yamlText = readFileSync(CONFIG_PATH, 'utf8');
	const unused = findUnusedEnvKeys(envText, yamlText).filter((name) => names.includes(name));
	if (!unused.length) return { removed: [], error: null };
	const next = removeEnvKeys(envText, unused);
	writeEnvFile(next.text);
	return { removed: next.removed, error: null };
}

/**
 * Le mot de passe de la page entière, à part de l'admin : en clair (`PREEMDESK_AUTH_PASSWORD`,
 * qui l'emporte) ou en empreinte scrypt (`PREEMDESK_AUTH_PASSWORD_HASH`). Sans lui, la page reste ouverte.
 * @returns {{ plain?: string, hash?: string, key: string, fixed: boolean } | null}
 */
export function readPageAuth() {
	const env = readEnv();
	const plain = env.PREEMDESK_AUTH_PASSWORD;
	if (plain) {
		const fixed = !!(
			process.env.PREEMDESK_AUTH_PASSWORD || secretFiles().PREEMDESK_AUTH_PASSWORD
		);
		return { plain, key: plain, fixed };
	}
	const hash = env.PREEMDESK_AUTH_PASSWORD_HASH;
	if (hash && isHash(hash)) {
		const fixed = !!(
			process.env.PREEMDESK_AUTH_PASSWORD_HASH || secretFiles().PREEMDESK_AUTH_PASSWORD_HASH
		);
		return { hash, key: hash, fixed };
	}
	return null;
}

/** La clé des sessions de page ; sans mot de passe de page, la page reste ouverte. */
export function readAuthPassword() {
	return readPageAuth()?.key;
}

/**
 * Le mot de passe donné ouvre-t-il l'accès à la page ?
 * @param {unknown} given
 */
export async function checkAuthPassword(given) {
	const page = readPageAuth();
	if (!page) return false;
	return page.plain ? verifyPlain(given, page.plain) : verifyHash(given, page.hash ?? '');
}

/**
 * Écrit l'empreinte scrypt d'un nouveau mot de passe de page dans `.env` (ou le retire avec `null`),
 * et efface un éventuel `PREEMDESK_AUTH_PASSWORD` en clair du fichier `.env`.
 * @param {string | null} password
 * @returns {Promise<string | null>} Ce qui a empêché l'écriture, ou `null`.
 */
export async function writeAuthPassword(password) {
	if (readPageAuth()?.fixed) {
		return t('mot de passe posé par une variable du conteneur : change-le là');
	}
	if (!canEditConfig()) return t('écriture coupée (PREEMDESK_READONLY)');
	const hash = password === null ? '' : await hashPassword(password);
	const envText = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : '';
	const values = { PREEMDESK_AUTH_PASSWORD_HASH: hash };
	if (readEnvFile().PREEMDESK_AUTH_PASSWORD) Object.assign(values, { PREEMDESK_AUTH_PASSWORD: '' });
	const next = setEnvValues(envText, values);
	if (next.errors.length) return t('empreinte impossible à écrire dans .env');
	writeEnvFile(next.text);
	return null;
}

/** L'ancien mot de passe du terminal, retiré : posé, il ne sert plus à rien, et le démarrage le dit. */
export const hasOldTerminalPassword = () => !!readEnv().PREEMDESK_TERMINAL_PASSWORD;

/** `PREEMDESK_CSP=off` : la page part sans sa CSP, pour un proxy qui injecte ses propres scripts. */
export const isCspOff = () => /^(off|0|false)$/i.test(readEnv().PREEMDESK_CSP ?? '');

/** `PREEMDESK_READONLY` posé : rien ne s'écrit, et aucun shell ne s'ouvre. */
export const isReadOnly = () => !!readEnv().PREEMDESK_READONLY;

/** `PREEMDESK_ACTIONS=1` : le mode admin peut agir (réveiller un appareil). Absent, aucune action n'existe. */
export const readActions = () => /^(on|1|true)$/i.test(readEnv().PREEMDESK_ACTIONS ?? '');

/** `PREEMDESK_TERMINAL=off` : pas de shell du tout, la carte Terminal n'est plus qu'un journal. */
export const isTerminalOff = () => /^(off|0|false)$/i.test(readEnv().PREEMDESK_TERMINAL ?? '');

/**
 * Recharge la config. Si le fichier est invalide, la dernière version valide reste en
 * service et les erreurs sont signalées dans l'interface.
 * @param {ConfigState | undefined} previous
 * @returns {ConfigState}
 */
function load(previous) {
	const state = read(previous);
	// La langue des alertes, du journal et des notifications suit `locale`, relue avec le reste.
	setLocale(state.config.locale);
	return state;
}

/** @param {ConfigState | undefined} previous @returns {ConfigState} */
function read(previous) {
	const revision = (previous?.revision ?? 0) + 1;
	if (!existsSync(CONFIG_PATH)) return { config: CONFIG, revision, errors: [] };
	try {
		const text = readFileSync(CONFIG_PATH, 'utf8');
		// Un fichier en erreur dit déjà sa langue : ses messages, puis la page de repli, la suivent.
		const wanted = /^locale:\s*['"]?([\w-]+)/m.exec(text)?.[1];
		if (wanted) setLocale(wanted);
		const { config, errors } = parseConfigText(text, readEnv());
		for (const { key, line, message } of errors) {
			console.error(`[preemdesk] config ${line ? t('ligne {line}, ', { line }) : ''}${key} : ${message}`);
		}
		const fallback = wanted ? { ...CONFIG, locale: locale() } : CONFIG;
		return { config: config ?? previous?.config ?? fallback, revision, errors };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return {
			config: previous?.config ?? CONFIG,
			revision,
			errors: [{ key: 'fichier', line: null, message: t('lecture impossible : {message}', { message }) }]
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
			if (changed !== name || Date.now() - (store.__preemdeskOwnWriteAt ?? 0) < OWN_WRITE_MS) {
				return;
			}
			clearTimeout(timer);
			timer = setTimeout(() => {
				store.__preemdeskConfig = (store.__preemdeskLoad ?? load)(store.__preemdeskConfig);
			}, DEBOUNCE_MS);
		});
		watcher.unref();
		watcher.on('error', () => {});
	};
	try {
		follow(CONFIG_PATH);
		follow(ENV_PATH);
		// Un custom.css modifié change aussi la révision : la page se recharge, ses styles avec.
		follow(CUSTOM_CSS_PATH);
	} catch {
		// Pas de dossier de config : les valeurs par défaut restent en service.
	}
}

// Ce module vient d'être (re)chargé : la surveillance prendra ce code. En développement, un schéma qui
// change recharge ce module ; la config déjà lue est revérifiée tout de suite avec lui.
store.__preemdeskLoad = load;
if (store.__preemdeskConfig) store.__preemdeskConfig = load(store.__preemdeskConfig);

/** Dernière erreur rencontrée lors de la création initiale du fichier YAML (`EACCES`, `EROFS`…). */
let configInitError = '';

/**
 * Premier lancement : sans YAML, Preemdesk écrit la config de départ, que les réglages pourront
 * modifier. Un fichier existant n'est jamais touché (`wx` échoue s'il est là).
 * @returns {boolean} Le fichier vient d'être créé.
 */
export function createConfigIfMissing() {
	if (existsSync(CONFIG_PATH)) {
		configInitError = '';
		return false;
	}
	if (isReadOnly()) return false;
	try {
		writeFileSync(CONFIG_PATH, starterYaml(), { flag: 'wx' });
		configInitError = '';
		store.__preemdeskConfig = load(store.__preemdeskConfig);
		return true;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		configInitError = message;
		console.error(t('[preemdesk] config non créée : {message}', { message }));
		return false;
	}
}

/**
 * Raison précise pour laquelle la configuration n'est pas modifiable, ou `null` si tout est prêt.
 * @returns {'readonly' | 'permission' | 'missing' | null}
 */
export function configWriteProblem() {
	if (isReadOnly()) return 'readonly';
	if (existsSync(CONFIG_PATH)) return null;
	if (/EACCES|EPERM|EROFS/i.test(configInitError)) return 'permission';
	return 'missing';
}

/** L'interface peut-elle écrire ? Il faut un fichier à modifier, et `PREEMDESK_READONLY` non posé. */
export function canEditConfig() {
	return existsSync(CONFIG_PATH) && !isReadOnly();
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

	writeConfigFile(next, Object.keys(edits).every((key) => key === 'appearance') ? 'appearance' : 'interface');
	store.__preemdeskConfig = load(store.__preemdeskConfig);
	return { errors: [], revision: store.__preemdeskConfig.revision };
}

/**
 * Remplace un fichier de manière atomique, avec repli copie + suppression si la cible est un
 * fichier monté individuellement en bind-mount Docker (`EBUSY` / `EXDEV`).
 * @param {string} temporary
 * @param {string} target
 */
function replaceFile(temporary, target) {
	try {
		renameSync(temporary, target);
	} catch (error) {
		const code = /** @type {NodeJS.ErrnoException} */ (error).code;
		if (code !== 'EBUSY' && code !== 'EXDEV') throw error;
		copyFileSync(temporary, target);
		try {
			unlinkSync(temporary);
		} catch {
			// Nettoyage au mieux.
		}
	}
}

/**
 * La version en place part d'abord en sauvegarde (`backups/`, et `.bak` pour la dernière).
 * @param {string} text
 * @param {string} cause
 */
function writeConfigFile(text, cause) {
	const temporary = `${CONFIG_PATH}.tmp`;
	store.__preemdeskOwnWriteAt = Date.now();
	backupCurrent(cause, text);
	copyFileSync(CONFIG_PATH, `${CONFIG_PATH}.bak`);
	writeFileSync(temporary, text);
	replaceFile(temporary, CONFIG_PATH);
}

/** Lisible par son seul propriétaire : ce fichier contient toutes les clés. @param {string} text */
function writeEnvFile(text) {
	const temporary = `${ENV_PATH}.tmp`;
	store.__preemdeskOwnWriteAt = Date.now();
	writeFileSync(temporary, text, { mode: 0o600 });
	replaceFile(temporary, ENV_PATH);
	// Deux écritures dans la même milliseconde, de même taille, garderaient sinon l'ancienne lecture.
	envCache = null;
}

const configText = () => readFileSync(CONFIG_PATH, 'utf8');

/** Sources et services pour la page de réglages, sans aucune valeur secrète. */
export function readSettings() {
	const text = configText();
	return {
		sources: describeSources(text, readEnvFile(), process.env),
		services: describeServices(text),
		revision: getConfig().revision
	};
}

/**
 * Écrit une source : le YAML est validé avec ses futures variables avant que rien ne change sur le disque.
 * @param {string} id
 * @param {Record<string, unknown>} values
 * @returns {{ errors: { field: string, message: string }[], revision: number }}
 */
export function saveSource(id, values, kind = id) {
	const text = configText();
	const plan = planSourceEdit(text, id, values, readEnvFile(), process.env, kind);
	return commitPlan(text, plan, `providers.${id}`, 'sources');
}

/**
 * Écrit un plan de `sources-file.js` ou `notify-file.js` : le YAML est validé avec ses futures variables
 * avant que rien ne change sur le disque, puis `.env` et le YAML s'écrivent, et la config se relit.
 * @param {string} text Le YAML lu avant le plan.
 * @param {{ text: string, env: Record<string, string>, errors: { field: string, message: string }[] }} plan
 * @param {string} prefix Le chemin de ce qui s'écrit (`providers.pve`, `notify.0`) : ses erreurs sont
 *   rendues sur ses champs, les autres avec leur ligne.
 * @param {string} cause Ce qui écrit, pour la sauvegarde d'avant (`sources`, `notify`).
 * @returns {{ errors: { field: string, message: string }[], revision: number }}
 */
function commitPlan(text, plan, prefix, cause) {
	const revision = getConfig().revision;
	if (plan.errors.length) return { errors: plan.errors, revision };
	const envText = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : '';
	const nextEnv = setEnvValues(envText, plan.env);
	if (nextEnv.errors.length) {
		return {
			errors: nextEnv.errors.map((name) => ({
				field: 'env',
				message: t('{name} : valeur impossible à écrire dans .env', { name })
			})),
			revision
		};
	}
	const { errors } = parseConfigText(plan.text, { ...readEnv(), ...plan.env });
	if (errors.length) {
		return {
			errors: errors.map(({ key, line, message }) => ({
				field: key.replace(`${prefix}.`, ''),
				message: key.startsWith(prefix)
					? key.endsWith('.url') || key.endsWith('.href') || key.endsWith('.sensors')
						? t('adresse invalide : elle commence par http:// ou https://')
						: message
					: t('{name} : {message}', { name: `${line ? t('ligne {line}, ', { line }) : ''}${key}`, message })
			})),
			revision
		};
	}
	try {
		if (Object.keys(plan.env).length) writeEnvFile(nextEnv.text);
		if (plan.text !== text) writeConfigFile(plan.text, cause);
	} catch {
		return { errors: [{ field: 'env', message: t('écriture impossible sur le disque') }], revision };
	}
	store.__preemdeskConfig = load(store.__preemdeskConfig);
	return { errors: [], revision: store.__preemdeskConfig.revision };
}

/**
 * Retire une source du YAML. Sa variable reste dans `.env` : la remettre ne demande pas de la retaper.
 * @param {string} id
 */
export function deleteSource(id) {
	writeConfigFile(removeSource(configText(), id), 'sources');
	store.__preemdeskConfig = load(store.__preemdeskConfig);
	return { errors: [], revision: store.__preemdeskConfig.revision };
}

/** Les destinations des notifications, telles que les réglages ont le droit de les voir. */
export const readNotify = () => describeNotify(configText(), readEnvFile(), process.env);

/**
 * Écrit une destination des notifications : `index` la remplace, `null` en ajoute une.
 * @param {number | null} index
 * @param {string} kind
 * @param {Record<string, unknown>} values
 */
export function saveNotify(index, kind, values) {
	const text = configText();
	const plan = planNotifyEdit(text, index, kind, values, readEnvFile(), process.env);
	return commitPlan(text, plan, `notify.${index ?? describeNotify(text, {}, {}).length}`, 'notify');
}

/**
 * Retire une destination. Ses variables restent dans `.env`.
 * @param {number} index
 */
export function deleteNotify(index) {
	writeConfigFile(removeNotify(configText(), index), 'notify');
	store.__preemdeskConfig = load(store.__preemdeskConfig);
	return { errors: [], revision: store.__preemdeskConfig.revision };
}

/**
 * Valeurs réelles d'une source à tester, sans rien écrire.
 * @param {string} id
 * @param {Record<string, unknown>} values
 */
export function sourceToTest(id, values, kind = id) {
	return resolveForTest(configText(), id, values, readEnv(), kind, process.env);
}

/**
 * @param {Parameters<typeof applyServices>[1]} groups
 * @returns {{ errors: { field: string, message: string }[], revision: number }}
 */
export function saveServices(groups) {
	const revision = getConfig().revision;
	const { text, errors: invalid } = applyServices(configText(), groups);
	if (invalid.length) return { errors: invalid, revision };
	const { errors } = parseConfigText(text, readEnv());
	if (errors.length) {
		return {
			errors: errors.map(({ key, message }) => ({ field: key, message })),
			revision
		};
	}
	writeConfigFile(text, 'services');
	store.__preemdeskConfig = load(store.__preemdeskConfig);
	return { errors: [], revision: store.__preemdeskConfig.revision };
}

/**
 * Ce que Preemdesk a déjà, pour l'import depuis Homepage : noms des services et des favoris, sources.
 * Les adresses seulement, jamais une clé.
 */
export function importContext() {
	const raw = /** @type {any} */ (parseDocument(configText()).toJS() ?? {});
	const env = readEnv();
	return {
		services: describeServices(configText()).flatMap((group) => group.items.map((item) => String(item.name))),
		bookmarks: (raw.bookmarks ?? []).flatMap((/** @type {any} */ group) =>
			(group.items ?? []).map((/** @type {any} */ item) => String(item.name))
		),
		providers: Object.fromEntries(
			Object.entries(raw.providers ?? {}).map(([id, provider]) => [
				id,
				{ url: interpolate(/** @type {any} */ (provider)?.url, env) }
			])
		)
	};
}

/**
 * Écrit un import depuis Homepage : chaque source par `saveSource` (ses clés dans `.env`), puis les
 * services, puis les favoris. Une source refusée n'arrête pas le reste ; elle est rendue avec sa raison.
 * @param {import('./homepage.js').HomepagePlan} plan
 */
export function saveHomepageImport(plan) {
	/** @type {string[]} */
	const failed = [];
	for (const source of plan.sources) {
		const { errors } = saveSource(source.id, source.values, source.kind);
		if (errors.length) {
			failed.push(`${source.from} (${source.id}) : ${errors.map((e) => `${e.field} ${e.message}`).join(', ')}`);
		}
	}
	/** @type {{ group: string, items: Record<string, any>[] }[]} */
	const current = describeServices(configText()).map((group) => ({
		group: group.group,
		items: group.items.map((item) => ({ ...item, was: String(item.name) }))
	}));
	for (const { group, items } of plan.services) {
		const same = current.find((entry) => entry.group === group);
		if (same) same.items.push(...items);
		else current.push({ group, items });
	}
	if (plan.services.length) {
		const { errors } = saveServices(current);
		if (errors.length) failed.push(`Services : ${errors.map((e) => `${e.field} ${e.message}`).join(', ')}`);
	}
	if (plan.bookmarks.length) {
		const text = applyBookmarks(configText(), plan.bookmarks);
		const { errors } = parseConfigText(text, readEnv());
		if (errors.length) failed.push(t('Favoris : {x}', { x: errors.map((e) => `${e.key} ${e.message}`).join(', ') }));
		else {
			writeConfigFile(text, 'import');
			store.__preemdeskConfig = load(store.__preemdeskConfig);
		}
	}
	return { failed, revision: getConfig().revision };
}

/**
 * Le fichier tel quel, pour l'éditeur des réglages. Tant qu'une clé y est écrite en clair, il ne
 * part pas : seules ses lignes sont signalées.
 * @returns {{ text: string, revision: number, blocked: import('./parse.js').ConfigError[] }}
 */
export function readRawConfig() {
	const text = configText();
	const blocked = plainSecrets(text);
	return { text: blocked.length ? '' : text, revision: getConfig().revision, blocked };
}

/**
 * Vérifie le texte de l'éditeur et, s'il est valide et sans danger pour `.env`, l'écrit.
 * Restaurée d'une sauvegarde (`restoredFrom`), une référence `${…}` passe aussi si elle est à la même
 * place dans cette sauvegarde : un fichier que Preemdesk a lui-même écrit et validé. Le reste de la
 * garde tient : seul ce qui est refusé face aux deux versions l'est.
 * @param {string} text
 * @param {{ save: boolean, restoredFrom?: string }} options
 * @returns {{ errors: import('./parse.js').ConfigError[], revision: number, saved: boolean }}
 */
export function checkRawConfig(text, { save, restoredFrom }) {
	const revision = getConfig().revision;
	const env = readEnv();
	const backup = restoredFrom ? readBackup(restoredFrom) : null;
	const refusedByBackup =
		backup === null ? null : new Set(guardRawEdit(backup, text, env).map(({ key }) => key));
	const guard = guardRawEdit(configText(), text, env).filter(
		({ key }) => !refusedByBackup || refusedByBackup.has(key)
	);
	const { errors } = parseConfigText(text, env);
	// Les deux listes peuvent nommer la même ligne : la garde passe avant.
	const seen = new Set(guard.map(({ key }) => key));
	const all = [...guard, ...errors.filter(({ key }) => !seen.has(key))].sort(
		(a, b) => (a.line ?? Infinity) - (b.line ?? Infinity)
	);
	if (all.length || !save) return { errors: all, revision, saved: false };
	writeConfigFile(text, restoredFrom ? 'restore' : 'yaml');
	store.__preemdeskConfig = load(store.__preemdeskConfig);
	return { errors: [], revision: store.__preemdeskConfig.revision, saved: true };
}

/** @returns {ConfigState} */
export function getConfig() {
	if (!store.__preemdeskConfig) {
		store.__preemdeskConfig = load(undefined);
		startWatching();
	}
	return store.__preemdeskConfig;
}
