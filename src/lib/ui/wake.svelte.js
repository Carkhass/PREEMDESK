import { t } from '#lib/i18n/t.js';

/**
 * Le réveil des appareils vu de la page, partagé entre Réglages › MODE ADMIN et la fiche de la scène du
 * réseau. `sent` : l'heure du dernier paquet, par appareil ; il revient en ligne, ou l'attente expire.
 */
export const wakeState = $state(
	/** @type {{ enabled: boolean | null, devices: { id: string, name: string, online: boolean | null, allowed: boolean }[], sent: Record<string, number>, now: number }} */
	({ enabled: null, devices: [], sent: {}, now: 0 })
);

/** Un PC met une à deux minutes à revenir, un NAS parfois trois. */
const WAIT_MS = 4 * 60 * 1000;
const POLL_MS = 8000;

/** @type {ReturnType<typeof setTimeout> | undefined} */
let timer;

/** @param {string} [method] @param {object} [body] @returns {Promise<string | null>} */
async function call(method = 'GET', body) {
	const response = await fetch('/api/actions/wake', {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: body && JSON.stringify(body)
	}).catch(() => null);
	const answer = await response?.json().catch(() => null);
	if (!response?.ok) return answer?.message ?? t('Serveur injoignable.');
	wakeState.enabled = answer.enabled;
	wakeState.devices = answer.devices;
	return null;
}

export const loadWake = () => call();

/** Efface l'état local et arrête le suivi lorsque le mode admin se referme. */
export function clearWake() {
	clearTimeout(timer);
	wakeState.enabled = null;
	wakeState.devices = [];
}

/** @param {string} id @param {boolean} allowed */
export const allowWake = (id, allowed) => call('PUT', { id, allowed });

/** @param {string} id */
export async function wakeDevice(id) {
	const refused = await call('POST', { id });
	if (!refused) {
		wakeState.sent[id] = wakeState.now = Date.now();
		if (wakeState.devices.some((device) => wakeProgress(device) === 'waiting')) follow();
	}
	return refused;
}

/** @param {{ id: string, online: boolean | null }} device */
export function wakeProgress({ id, online }) {
	const at = wakeState.sent[id];
	if (!at) return null;
	if (online) return 'back';
	if (online === null) return 'silent';
	return wakeState.now - at < WAIT_MS ? 'waiting' : 'silent';
}

/** Relit la liste tant qu'un appareil est attendu. */
function follow() {
	clearTimeout(timer);
	timer = setTimeout(async () => {
		const refused = await loadWake();
		if (refused) return;
		wakeState.now = Date.now();
		if (wakeState.devices.some((device) => wakeProgress(device) === 'waiting')) follow();
	}, POLL_MS);
}
