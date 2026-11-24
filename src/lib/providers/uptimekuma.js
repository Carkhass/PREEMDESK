/**
 * Uptime Kuma : l'état de chaque sonde, lu dans ses métriques Prometheus (`/metrics`), seule porte qu'il
 * ouvre à une clé d'API (Settings › API Keys), en authentification basique, la clé en mot de passe.
 * `monitor_status` : 0 en panne, 1 en ligne, 2 en attente, 3 en maintenance.
 */
import { basicAuth } from '#lib/sources/common.js';
import { unreachable } from './json.js';

const LINE = /^(monitor_status|monitor_response_time|monitor_cert_days_remaining)\{(.*)\}\s+(\S+)/;
const LABEL = /([a-zA-Z_]\w*)="((?:[^"\\]|\\.)*)"/g;
const STATES = /** @type {const} */ (['down', 'up', 'pending', 'maintenance']);
const RANK = { down: 0, pending: 1, maintenance: 2, up: 3 };

/**
 * @typedef {{ name: string, type: string, state: 'down' | 'up' | 'pending' | 'maintenance', ms: number | null, certDays: number | null }} Monitor
 */

/** @param {string} text */
export function mapUptimeKuma(text) {
	/** @type {Map<string, Monitor>} */
	const monitors = new Map();
	for (const line of String(text ?? '').split('\n')) {
		const match = LINE.exec(line);
		if (!match) continue;
		const [, metric, rawLabels, rawValue] = match;
		const labels = Object.fromEntries(
			[...rawLabels.matchAll(LABEL)].map(([, key, value]) => [key, value])
		);
		// Un groupe n'est qu'un dossier : ses sondes comptent pour lui.
		if (!labels.monitor_name || labels.monitor_type === 'group') continue;
		const key = labels.monitor_id ?? labels.monitor_name;
		const monitor = monitors.get(key) ?? {
			name: labels.monitor_name,
			type: labels.monitor_type ?? '',
			state: 'pending',
			ms: null,
			certDays: null
		};
		const value = Number(rawValue);
		if (metric === 'monitor_status') monitor.state = STATES[value] ?? 'pending';
		else if (metric === 'monitor_response_time' && value >= 0) monitor.ms = value;
		else if (metric === 'monitor_cert_days_remaining' && Number.isFinite(value)) {
			monitor.certDays = Math.floor(value);
		}
		monitors.set(key, monitor);
	}
	const rows = [...monitors.values()].sort(
		(a, b) => RANK[a.state] - RANK[b.state] || a.name.localeCompare(b.name)
	);
	return {
		total: rows.length,
		up: rows.filter((row) => row.state === 'up').length,
		down: rows.filter((row) => row.state === 'down').length,
		rows
	};
}

/**
 * Les sondes en panne : une alerte, qui vise la tuile d'Uptime Kuma.
 * @param {ReturnType<typeof mapUptimeKuma> & { source?: string, label?: string } | null | undefined} card
 */
export function uptimeKumaAlert(card) {
	const down = card?.rows.filter((row) => row.state === 'down') ?? [];
	if (!down.length) return null;
	// Gatus donne ses sondes dans la même forme, sous son nom.
	const label = card?.label ?? 'Uptime Kuma';
	const of = /^[aeiouy]/i.test(label) ? `d'${label}` : `de ${label}`;
	return {
		title: `${down.length} sonde${down.length > 1 ? 's' : ''} ${of} en panne`,
		meta: `${down
			.slice(0, 3)
			.map((row) => row.name)
			.join(', ')}${down.length > 3 ? '…' : ''}`,
		service: card?.source ?? 'uptimekuma',
		short: `${down.length} en panne`
	};
}

/**
 * @param {{ url: string, key: string, insecure?: boolean }} config
 * @param {typeof import('./http.server.js').request} request
 */
export function createUptimeKuma(config, request) {
	const url = `${config.url.replace(/\/+$/, '')}/metrics`;
	return async () => {
		const { status, body } = await request(url, {
			headers: { Authorization: basicAuth('', config.key) },
			insecure: config.insecure
		}).catch((error) => {
			throw new Error(unreachable('Uptime Kuma', error));
		});
		if (status !== 200) throw new Error(`Uptime Kuma a répondu HTTP ${status}`);
		return mapUptimeKuma(body);
	};
}
