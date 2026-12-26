import { t } from '#lib/i18n/t.js';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { readAdmin } from '#lib/config/load.server.js';
import { createThrottle } from './session.server.js';

/**
 * Le premier lancement. Tant qu'aucun mot de passe admin n'existe, `/settings` (du réseau local
 * seulement) propose d'en créer un, avec un code à usage unique écrit dans les journaux du conteneur :
 * seul qui lit ces journaux (qui a la main sur la machine) prend la main sur une installation neuve,
 * pas le premier venu du réseau. Le code change à chaque démarrage et disparaît une fois servi.
 */

/** Sans 0, O, 1, I ni L : il se recopie sans hésiter. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Sur `globalThis` : le rechargement à chaud de Vite ne change pas le code déjà affiché.
 * @type {{ __preemdeskSetup?: { code: string | null, throttle: ReturnType<typeof createThrottle> } }}
 */
const holder = /** @type {any} */ (globalThis);

function store() {
	holder.__preemdeskSetup ??= { code: null, throttle: createThrottle() };
	return holder.__preemdeskSetup;
}

/** `ABCD-EFGH` : 40 bits, assez contre des essais freinés, court à recopier. */
const newCode = () => {
	const letters = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
	return `${letters.slice(0, 4)}-${letters.slice(4)}`;
};

/** Majuscules, sans tiret ni espace : `abcd efgh` vaut `ABCD-EFGH`. @param {unknown} text */
const normalize = (text) =>
	String(text ?? '')
		.toUpperCase()
		.replace(/[^A-Z0-9]/g, '');

/** Le premier lancement est-il en cours : aucun mot de passe admin. */
export const needsSetup = () => !readAdmin();

/**
 * Prépare le code et l'écrit au journal, une fois par démarrage ; rien s'il y a déjà un admin.
 * Appelé au démarrage, et par la page des réglages au cas où le démarrage l'aurait manqué.
 */
export function announceSetup() {
	const state = store();
	if (!needsSetup() || state.code) return;
	state.code = newCode();
	console.log(
		t(
			'[preemdesk] premier lancement : ouvre /settings depuis le réseau local et crée le mot de passe admin, code {code}',
			{ code: state.code }
		)
	);
}

/**
 * Le code donné est-il celui du journal ? Comparaison à durée constante.
 * @param {unknown} given
 */
export function checkSetupCode(given) {
	const code = store().code;
	if (!code) return false;
	const digest = (/** @type {string} */ text) => createHash('sha256').update(text).digest();
	return timingSafeEqual(digest(normalize(given)), digest(normalize(code)));
}

/** Le code a servi : il ne resservira pas. */
export function spendSetupCode() {
	store().code = null;
}

export const setupThrottle = () => store().throttle;
