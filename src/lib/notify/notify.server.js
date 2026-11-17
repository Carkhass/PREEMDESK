import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_DIR, getConfig } from '#lib/config/load.server.js';
import { announce } from '#lib/providers/events.server.js';
import { fetchWidget } from '#lib/providers/index.server.js';
import {
	destinationLabel,
	forDestination,
	isEmpty,
	notifyChanges,
	notifyRequest
} from './notify.js';

/** Une alerte confirmée met une minute à partir : le rythme de la carte Alertes, à peu près. */
const TICK_MS = 60_000;
/** Au démarrage, les sources se réveillent : la première veille attend un peu. */
const FIRST_TICK_MS = 45_000;
const SEND_TIMEOUT_MS = 10_000;
/** Ce qui est déjà parti, à côté de la config : un redémarrage ne renvoie pas les alertes en cours. */
const STATE_PATH = join(CONFIG_DIR, 'notify-state.json');

/**
 * Sur `globalThis` : le rechargement à chaud de Vite ne doit pas lancer deux veilles.
 * @type {{ __preemdeskNotify?: { timer?: ReturnType<typeof setTimeout>, known: Record<string, import('./notify.js').Known> | null } }}
 */
const holder = /** @type {any} */ (globalThis);

function readState() {
	try {
		const known = JSON.parse(readFileSync(STATE_PATH, 'utf8'));
		return known && typeof known === 'object' ? known : {};
	} catch {
		return {};
	}
}

/** @param {Record<string, import('./notify.js').Known>} known */
function writeState(known) {
	try {
		const temporary = `${STATE_PATH}.tmp`;
		writeFileSync(temporary, JSON.stringify(known));
		renameSync(temporary, STATE_PATH);
	} catch (error) {
		console.error(
			`[preemdesk] notify : mémoire non écrite (${error instanceof Error ? error.message : error})`
		);
	}
}

/** L'adresse de Preemdesk, pour le lien des messages : celle que déclare le conteneur. */
const preemdeskLink = () => process.env.ORIGIN || undefined;

/**
 * Envoie un message à une destination. Rend `null` si c'est parti, sinon ce qui a coincé, en clair.
 * @param {import('./notify.js').Destination} destination
 * @param {import('./notify.js').Batch} batch
 */
export async function sendTo(destination, batch) {
	const { url, init } = notifyRequest(destination, batch, preemdeskLink());
	try {
		const response = await fetch(url, { ...init, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
		if (response.ok) return null;
		return `refusé par le service (${response.status})`;
	} catch (error) {
		const name = error instanceof Error ? error.name : '';
		return name === 'TimeoutError' ? 'délai dépassé' : 'service injoignable';
	}
}

/** Un passage : relève les alertes, envoie ce qui a changé à chaque destination, retient. */
async function tick() {
	const state = holder.__preemdeskNotify;
	if (!state) return;
	const destinations = /** @type {import('./notify.js').Destination[]} */ (
		getConfig().config.notify ?? []
	);
	if (!destinations.length) return;
	let result;
	try {
		result = await fetchWidget('alerts');
	} catch {
		return;
	}
	// Données factices (démo) ou relevé tombé : rien à dire, et surtout pas « tout est rétabli ».
	if (result?.source !== 'live' || !Array.isArray(result.data?.alerts)) return;

	const known = (state.known ??= readState());
	const { next, ...changes } = notifyChanges(known, result.data.alerts, Date.now());
	state.known = next;
	if (!isEmpty(changes)) writeState(next);
	await Promise.all(
		destinations.map(async (destination, index) => {
			const batch = forDestination(changes, destination.min);
			if (isEmpty(batch)) return;
			const problem = await sendTo(destination, batch);
			const label = destinationLabel(destination, index);
			const count = batch.opened.length + batch.resolved.length;
			if (problem) {
				announce('notify', `[notify] ${label} : non envoyé, ${problem}`);
				console.error(`[preemdesk] notify ${label} : ${problem}`);
			} else {
				announce(
					'notify',
					`[notify] ${label} : ${count} changement${count > 1 ? 's' : ''} envoyé${count > 1 ? 's' : ''}`
				);
			}
		})
	);
}

/** Lance la veille, une seule fois. Sans destination dans le YAML, chaque passage s'arrête aussitôt. */
export function startNotify() {
	holder.__preemdeskNotify ??= { known: null };
	const state = holder.__preemdeskNotify;
	if (state.timer) return;
	const loop = async () => {
		try {
			await tick();
		} catch (error) {
			console.error(`[preemdesk] notify : ${error instanceof Error ? error.message : error}`);
		}
		state.timer = setTimeout(loop, TICK_MS);
		state.timer.unref?.();
	};
	state.timer = setTimeout(loop, FIRST_TICK_MS);
	state.timer.unref?.();
}
