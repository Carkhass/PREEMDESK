import { t } from '#lib/i18n/t.js';
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_DIR, getConfig } from '#lib/config/load.server.js';
import { hoursRange, isAsleep } from '#lib/kiosk.js';
import { announce } from '#lib/providers/events.server.js';
import { fetchWidget } from '#lib/providers/index.server.js';
import {
	destinationLabel,
	isEmpty,
	notifyChanges,
	notifyRequest,
	planDestination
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
 * @typedef {{ known: Record<string, import('./notify.js').Known>, dest: Record<string, import('./notify.js').Memo> }} State
 * @type {{ __preemdeskNotify?: { timer?: ReturnType<typeof setTimeout>, state: State | null } }}
 */
const holder = /** @type {any} */ (globalThis);

/** @returns {State} */
function readState() {
	try {
		const saved = JSON.parse(readFileSync(STATE_PATH, 'utf8'));
		if (!saved || typeof saved !== 'object') return { known: {}, dest: {} };
		// Avant le rappel et les heures calmes, le fichier ne gardait que les alertes.
		return saved.v === 2
			? { known: saved.known ?? {}, dest: saved.dest ?? {} }
			: { known: saved, dest: {} };
	} catch {
		return { known: {}, dest: {} };
	}
}

/** @param {State} state */
function writeState(state) {
	try {
		const temporary = `${STATE_PATH}.tmp`;
		writeFileSync(temporary, JSON.stringify({ v: 2, ...state }));
		renameSync(temporary, STATE_PATH);
	} catch (error) {
		console.error(
			t('[preemdesk] notify : mémoire non écrite ({error})', {
				error: error instanceof Error ? error.message : error
			})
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
		return t('refusé par le service ({status})', { status: response.status });
	} catch (error) {
		const name = error instanceof Error ? error.name : '';
		return name === 'TimeoutError' ? t('délai dépassé') : t('service injoignable');
	}
}

/** Un passage : relève les alertes, envoie ce qui a changé à chaque destination, retient. */
async function tick() {
	const holderState = holder.__preemdeskNotify;
	if (!holderState) return;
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

	const state = (holderState.state ??= readState());
	const now = Date.now();
	const previous = state.known;
	const { next, ...changes } = notifyChanges(previous, result.data.alerts, now);
	/** @type {State} */
	const after = { known: next, dest: {} };
	const plans = destinations.map((destination) => {
		const key = destinationKey(destination);
		const quiet = isAsleep(hoursRange(destination.quiet), new Date(now));
		const plan = planDestination(changes, next, previous, destination, state.dest[key], {
			now,
			quiet
		});
		after.dest[key] = plan.memo;
		return plan.batch;
	});
	const changed = JSON.stringify(after) !== JSON.stringify(state);
	holderState.state = after;
	if (changed) writeState(after);
	await Promise.all(
		destinations.map(async (destination, index) => {
			const batch = plans[index];
			if (isEmpty(batch)) return;
			const problem = await sendTo(destination, batch);
			const label = destinationLabel(destination, index);
			const count = batch.opened.length + batch.resolved.length;
			if (problem) {
				announce('notify', t('[notify] {label} : non envoyé, {problem}', { label, problem }));
				console.error(`[preemdesk] notify ${label} : ${problem}`);
			} else {
				announce(
					'notify',
					t(
						{
							one: '[notify] {label} : {n} changement envoyé',
							other: '[notify] {label} : {n} changements envoyés'
						},
						{ label, n: count }
					)
				);
			}
		})
	);
}

/**
 * Une destination se reconnaît d'un passage à l'autre par son service et son adresse, sans que l'adresse
 * (un webhook est un secret) n'aille dans le fichier : seulement son empreinte.
 * @param {import('./notify.js').Destination} destination
 */
const destinationKey = (destination) =>
	createHash('sha256')
		.update(
			JSON.stringify([
				destination.kind,
				destination.url,
				destination.chat,
				destination.room,
				destination.tag,
				destination.name,
				...(destination.user ? [destination.user] : []),
				...(destination.device ? [destination.device] : [])
			])
		)
		.digest('hex')
		.slice(0, 16);

/** Lance la veille, une seule fois. Sans destination dans le YAML, chaque passage s'arrête aussitôt. */
export function startNotify() {
	holder.__preemdeskNotify ??= { state: null };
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
