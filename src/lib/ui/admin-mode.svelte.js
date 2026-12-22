import { t } from '#lib/i18n/t.js';
import { clearWake } from './wake.svelte.js';

/**
 * Le mode admin vu de la page, partagé entre l'en-tête (son badge, LOCK), le panneau des réglages, le
 * terminal et l'assistant. Le serveur décide (`/api/admin`) ; ici, seulement de quoi l'afficher.
 * @typedef {{ closedBy: 'outside' | 'password' | 'readonly' | null, unlocked: boolean, leftMs: number, idleMinutes: number }} AdminState
 */
export const adminMode = $state(
	/** @type {AdminState} */ ({ closedBy: null, unlocked: false, leftMs: 0, idleMinutes: 15 })
);

/** @type {ReturnType<typeof setTimeout> | undefined} */
let timer;

/**
 * Pose l'état lu du serveur (`null` : une visite de l'extérieur), et le relit quand il doit retomber : une
 * frappe dans le shell l'a peut-être prolongé.
 * @param {AdminState | null} state
 */
export function setAdmin(state) {
	Object.assign(adminMode, state ?? { closedBy: 'outside', unlocked: false, leftMs: 0 });
	clearTimeout(timer);
	if (adminMode.unlocked) timer = setTimeout(refreshAdmin, adminMode.leftMs + 500);
	else clearWake();
}

/** @param {RequestInit} [init] */
async function call(init) {
	const response = await fetch('/api/admin', {
		headers: { 'Content-Type': 'application/json' },
		...init
	}).catch(() => null);
	// La garde des zones refuse l'extérieur, avant l'API.
	const answer = await response?.json().catch(() => null);
	if (response?.ok && answer) setAdmin(answer);
	return { ok: !!response?.ok, message: answer?.message };
}

export const refreshAdmin = () => call();

/**
 * Ouvre le mode admin ; rend ce qui l'a empêché, ou `null`.
 * @param {string} password
 * @returns {Promise<string | null>}
 */
export async function openAdmin(password) {
	const { ok, message } = await call({ method: 'POST', body: JSON.stringify({ password }) });
	return ok ? null : (message ?? t('Serveur injoignable.'));
}

/** LOCK : tout se referme, shells compris. */
export const closeAdmin = () => call({ method: 'DELETE', body: '{}' });
