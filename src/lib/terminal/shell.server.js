import { t } from '#lib/i18n/t.js';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_DIR } from '#lib/config/load.server.js';

/**
 * Le shell du terminal : celui de la machine où tourne Preemdesk (son conteneur, en Docker), d'où l'on
 * tape soi-même `ssh root@…` vers ses machines. Son dossier personnel vit à côté de la config, dans
 * le volume `/data` : clés SSH, `known_hosts`, `~/.ssh/config` et historique survivent aux mises à jour.
 */
export const SHELL_HOME = join(CONFIG_DIR, 'home');

/**
 * Ce que le shell garde de l'environnement de Preemdesk : le strict nécessaire pour fonctionner. Jamais
 * ses propres variables (des mots de passe peuvent passer par celles du conteneur), ni le reste.
 */
const KEPT = [
	'PATH',
	'LANG',
	'LC_ALL',
	'TZ',
	'HOSTNAME',
	// Windows (le développement) : sans elles, PowerShell ne démarre pas. Une seule casse par nom :
	// Windows n'en fait pas la différence, et deux variables pareilles cassent la liste de PowerShell.
	'SystemRoot',
	'windir',
	'ComSpec',
	'PATHEXT',
	'TEMP',
	'TMP',
	'APPDATA',
	'LOCALAPPDATA',
	'ProgramData',
	'ProgramFiles',
	'USERNAME'
];

/**
 * L'environnement du shell.
 * @param {Record<string, string | undefined>} env Celui de Preemdesk.
 * @param {string} home
 * @param {string} shell
 * @returns {Record<string, string>}
 */
export function shellEnv(env, home, shell) {
	/** @type {Record<string, string>} */
	const kept = {};
	for (const name of KEPT) {
		const value = env[name];
		if (typeof value === 'string' && value) kept[name] = value;
	}
	return {
		...kept,
		HOME: home,
		USERPROFILE: home,
		SHELL: shell,
		TERM: 'xterm-256color',
		COLORTERM: 'truecolor'
	};
}

/**
 * Le shell à lancer : bash s'il est là (l'image Docker l'installe), sinon sh ; PowerShell sous Windows.
 * @param {string} platform
 * @param {(path: string) => boolean} [exists]
 * @returns {{ file: string, args: string[] }}
 */
export function shellCommand(platform, exists = existsSync) {
	if (platform === 'win32') return { file: 'powershell.exe', args: ['-NoLogo'] };
	return exists('/bin/bash')
		? { file: '/bin/bash', args: ['-l'] }
		: { file: '/bin/sh', args: ['-l'] };
}

/**
 * Le module natif des pseudo-terminaux, chargé à la première session seulement : s'il manque, seul le
 * terminal le dit, le reste du tableau de bord ne le voit pas.
 * @returns {Promise<typeof import('@homebridge/node-pty-prebuilt-multiarch')>}
 */
async function ptyModule() {
	try {
		const loaded = await import('@homebridge/node-pty-prebuilt-multiarch');
		return /** @type {any} */ (loaded).default ?? loaded;
	} catch (error) {
		console.error(
			t('[preemdesk] terminal : module natif indisponible ({error})', {
				error: error instanceof Error ? error.message : error
			})
		);
		throw new Error(t('shell indisponible sur cette machine (module natif manquant)'));
	}
}

/**
 * Ouvre un shell, dans son dossier personnel.
 * @param {{ cols: number, rows: number }} size
 */
export async function openLocalShell(size) {
	const pty = await ptyModule();
	mkdirSync(SHELL_HOME, { recursive: true, mode: 0o700 });
	const { file, args } = shellCommand(process.platform);
	return pty.spawn(file, args, {
		name: 'xterm-256color',
		cols: size.cols,
		rows: size.rows,
		cwd: SHELL_HOME,
		env: shellEnv(process.env, SHELL_HOME, file)
	});
}
