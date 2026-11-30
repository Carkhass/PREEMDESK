import { t } from '#lib/i18n/t.js';
import { connect } from 'node:net';
import { configWidgets } from '#lib/config/instances.js';
import { DROP_RATIO, LOSS_PERCENT, SLOW_MS } from '#lib/widgets/speed/meta.js';

/**
 * La latence d'une cible, mesurée par Preemdesk lui-même : le temps d'ouvrir une connexion TCP (la poignée de
 * main), sans ping ICMP, qu'un conteneur sans droits ne peut pas envoyer. Quelques octets par mesure.
 */

/** Les connexions d'une mesure : assez pour une médiane et une gigue, assez peu pour rester invisible. */
export const LATENCY_TRIES = 5;
/** Au-delà, une connexion compte comme perdue. */
export const LATENCY_TIMEOUT_MS = 2000;

/**
 * Médiane, gigue (l'écart moyen entre deux mesures qui se suivent) et pertes (en %) d'une série de temps,
 * `null` pour une connexion perdue.
 * @param {(number | null)[]} times En millisecondes.
 * @returns {{ ms: number | null, jitter: number | null, loss: number }}
 */
export function latencyStats(times) {
	const ok = /** @type {number[]} */ (times.filter((time) => time !== null));
	const loss = times.length ? Math.round(((times.length - ok.length) / times.length) * 100) : 100;
	if (!ok.length) return { ms: null, jitter: null, loss };
	const sorted = [...ok].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	const ms = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
	const gaps = ok.slice(1).map((time, i) => Math.abs(time - ok[i]));
	const jitter = gaps.length ? gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length : 0;
	return { ms: round(ms), jitter: round(jitter), loss };
}

/** @param {number} value */
const round = (value) => Math.round(value * 10) / 10;

/**
 * Le temps d'ouvrir une connexion, `null` si elle échoue ou tarde trop.
 * @param {string} host
 * @param {number} port
 * @returns {Promise<number | null>}
 */
export function connectTime(host, port) {
	return new Promise((done) => {
		const started = performance.now();
		const socket = connect({ host, port });
		const finish = (/** @type {number | null} */ value) => {
			socket.destroy();
			done(value);
		};
		socket.setTimeout(LATENCY_TIMEOUT_MS, () => finish(null));
		socket.once('connect', () => finish(performance.now() - started));
		socket.once('error', () => finish(null));
	});
}

/**
 * Une mesure complète : quelques connexions l'une après l'autre (en parallèle, elles se gêneraient).
 * @param {{ host: string, port: number }} target
 * @param {typeof connectTime} [measure]
 */
export async function measureLatency(target, measure = connectTime) {
	/** @type {(number | null)[]} */
	const times = [];
	for (let i = 0; i < LATENCY_TRIES; i++) times.push(await measure(target.host, target.port));
	return latencyStats(times);
}

/** Sans `latency:` dans le YAML, une carte Débit sonde Internet par un DNS public, joignable de partout. */
export const DEFAULT_LATENCY = [{ name: 'INTERNET', host: '1.1.1.1', port: 443 }];

/** Les mesures gardées pour une cible de latence. */
export const LATENCY_MEASURES = ['ms', 'jitter', 'loss'];

/**
 * Les cibles à sonder : celles du YAML, sinon la cible par défaut dès qu'une carte Débit est posée (seule ou
 * dans un onglet). Sans carte ni cible déclarée, rien ne part.
 * @param {any} config
 * @returns {{ name: string, host: string, port: number }[]}
 */
export function latencyTargetsOf(config) {
	if (config.latency?.length)
		return config.latency.map((/** @type {any} */ target) => ({ port: 443, ...target }));
	const shown = configWidgets(config).some(
		(/** @type {any} */ widget) => widget.type === 'speed' || widget.tabs?.includes('speed')
	);
	return shown ? DEFAULT_LATENCY : [];
}

/** L'identifiant de son historique : `latency-internet.json` dans history/. @param {string} name */
export const latencyId = (name) => `latency-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

/** @param {unknown} value @returns {value is number} */
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Les alertes de la carte Débit. Une coupure (une cible injoignable) est critique ; le reste est orange : latence
 * élevée ou pertes, test de débit raté, débit sous la moitié de la médiane des tests précédents.
 * @param {any} speed Les données de la carte (`speedData`).
 * @returns {{ id: string, title: string, meta: string, severity: 'critical' | 'warning' }[]}
 */
export function speedAlerts(speed) {
	/** @type {{ id: string, title: string, meta: string, severity: 'critical' | 'warning' }[]} */
	const alerts = [];
	for (const target of speed?.targets ?? []) {
		const now = target.now;
		if (!now) continue;
		if (now.ms === null) {
			alerts.push({
				id: `latency:${target.name}`,
				title: t('alert.latency.down', { name: target.name }),
				meta: target.host,
				severity: 'critical'
			});
		} else if (now.ms > SLOW_MS || now.loss >= LOSS_PERCENT) {
			alerts.push({
				id: `latency:${target.name}`,
				title: t('alert.latency.slow', { name: target.name }),
				meta: [
					now.ms > SLOW_MS && `${Math.round(now.ms)} ms`,
					now.loss >= LOSS_PERCENT && t('alert.latency.loss', { n: now.loss })
				]
					.filter(Boolean)
					.join(' · '),
				severity: 'warning'
			});
		}
	}
	const test = speed?.speedtest;
	if (test?.error && !test.running) {
		alerts.push({
			id: 'speedtest',
			title: t('alert.speedtest.failed'),
			meta: test.error,
			severity: 'warning'
		});
	}
	const downs = /** @type {number[]} */ ((test?.down ?? []).filter(isNumber));
	if (test?.last && downs.length >= 4) {
		const before = [...downs.slice(0, -1)].sort((a, b) => a - b);
		const median = before[Math.floor(before.length / 2)];
		if (test.last.down < median * DROP_RATIO) {
			alerts.push({
				id: 'speedtest:down',
				title: t('alert.speedtest.drop'),
				meta: t('alert.speedtest.drop.meta', {
					last: Math.round(test.last.down),
					median: Math.round(median)
				}),
				severity: 'warning'
			});
		}
	}
	return alerts;
}
