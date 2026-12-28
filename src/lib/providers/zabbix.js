import { formatUptime } from '#lib/format.js';
import { openAddress } from '#lib/config/open-address.js';
import { t } from '#lib/i18n/t.js';

/**
 * Zabbix en lecture seule, par son API JSON-RPC (`api_jsonrpc.php`) : lit les problèmes en cours
 * (`problem.get`) et résout le nom de l'hôte via `trigger.get` (`selectHosts`).
 * Compatible Zabbix 6.4 / 7.0+ (`Authorization: Bearer`) et Zabbix 5.4 / 6.0 LTS (repli `auth` dans le corps).
 */

/** Les niveaux de gravité Zabbix (0 à 5), utilisés dans les réglages et les alertes. */
export const ZABBIX_SEVERITIES = /** @type {const} */ (['0', '1', '2', '3', '4', '5']);

/**
 * Libellé traduit d'une sévérité numérique Zabbix (0 à 5).
 * @param {number} level
 */
export function zabbixSeverityLabel(level) {
	if (level >= 5) return t('Désastre');
	if (level === 4) return t('Haute');
	if (level === 3) return t('Moyenne');
	if (level === 2) return t('Avertissement');
	if (level === 1) return t('Information');
	return t('Non classée');
}

/**
 * Normalise l'adresse vers `api_jsonrpc.php` (sans écraser une URL qui y pointe déjà).
 * @param {string} url
 */
export function zabbixEndpoint(url) {
	const clean = String(url ?? '').replace(/\/+$/, '');
	return /\/api_jsonrpc\.php$/i.test(clean) ? clean : `${clean}/api_jsonrpc.php`;
}

/**
 * Base web de Zabbix (pour construire les liens directs vers un problème).
 * @param {string} url
 */
export function zabbixBaseUrl(url) {
	return String(url ?? '')
		.replace(/\/+$/, '')
		.replace(/\/api_jsonrpc\.php$/i, '');
}

/**
 * Appel JSON-RPC 2.0 vers Zabbix. Essaie d'abord l'en-tête `Authorization: Bearer` (Zabbix 6.4+ / 7.x),
 * puis retente une fois avec `auth` dans le corps JSON-RPC si le serveur est un Zabbix 5.4 / 6.0 LTS.
 * @param {{ url: string, key: string, insecure?: boolean }} config
 * @param {string} method
 * @param {Record<string, unknown>} params
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {{ useLegacyAuth?: boolean }} [state]
 */
export async function zabbixRpc(config, method, params, json, state = {}) {
	const endpoint = zabbixEndpoint(config.url);
	const token = String(config.key ?? '').trim();

	/** @param {boolean} legacy */
	const send = async (legacy) => {
		/** @type {Record<string, unknown>} */
		const payload = { jsonrpc: '2.0', method, params, id: 1 };
		/** @type {Record<string, string>} */
		const headers = { 'Content-Type': 'application/json-rpc' };
		if (legacy) payload.auth = token;
		else if (token) headers.Authorization = `Bearer ${token}`;

		const reply = await json(endpoint, {
			method: 'POST',
			headers,
			body: JSON.stringify(payload),
			insecure: config.insecure === true,
			label: 'Zabbix'
		});
		if (reply?.error) {
			const msg = String(reply.error.data || reply.error.message || t('erreur JSON-RPC'));
			throw Object.assign(new Error(t('{name} : {message}', { name: 'Zabbix', message: msg })), {
				rpcCode: reply.error.code,
				rpcMessage: msg
			});
		}
		if (!reply || !('result' in reply)) {
			throw new Error(t('Zabbix : réponse JSON-RPC inattendue'));
		}
		return reply.result;
	};

	if (state.useLegacyAuth) return send(true);
	try {
		return await send(false);
	} catch (error) {
		const msg = error instanceof Error ? error.message : '';
		const code = /** @type {any} */ (error)?.rpcCode;
		// Zabbix 5.4 / 6.0 LTS ignore l'en-tête Bearer et répond « Not authorized » ou -32602 sur `auth`.
		if (
			token &&
			(code === -32602 ||
				code === -32500 ||
				/not authorized|session|re-login|invalid params/i.test(msg))
		) {
			const result = await send(true);
			state.useLegacyAuth = true;
			return result;
		}
		throw error;
	}
}

/**
 * Transforme les réponses `problem.get` + `trigger.get` de Zabbix en problèmes prêts pour les alertes.
 * @param {any[]} rawProblems
 * @param {any[]} [rawTriggers]
 * @param {{ minSeverity?: number, ignoreAck?: boolean, baseUrl?: string, nowSec?: number }} [options]
 */
export function mapZabbixProblems(rawProblems, rawTriggers = [], options = {}) {
	const minSeverity = Number.isFinite(Number(options.minSeverity))
		? Number(options.minSeverity)
		: 2;
	const ignoreAck = options.ignoreAck === true;
	const baseUrl = options.baseUrl ? zabbixBaseUrl(options.baseUrl) : '';
	const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);

	/** @type {Map<string, string>} */
	const hostByTrigger = new Map();
	for (const trig of Array.isArray(rawTriggers) ? rawTriggers : []) {
		const tid = String(trig?.triggerid ?? '');
		const first = Array.isArray(trig?.hosts) ? trig.hosts[0] : null;
		const hostName = String(first?.name || first?.host || '').trim();
		if (tid && hostName) hostByTrigger.set(tid, hostName);
	}

	/** @type {{
	 *   id: string,
	 *   triggerId: string,
	 *   name: string,
	 *   host: string | null,
	 *   level: number,
	 *   acknowledged: boolean,
	 *   ageSec: number | null,
	 *   href?: string
	 * }[]} */
	const problems = [];

	for (const row of Array.isArray(rawProblems) ? rawProblems : []) {
		if (!row) continue;
		const suppressed = row.suppressed === '1' || row.suppressed === 1 || row.suppressed === true;
		if (suppressed) continue;
		const level = Number.parseInt(String(row.severity ?? '0'), 10);
		if (!Number.isFinite(level) || level < minSeverity) continue;
		const acknowledged =
			row.acknowledged === '1' || row.acknowledged === 1 || row.acknowledged === true;
		if (ignoreAck && acknowledged) continue;

		const id = String(row.eventid ?? '').trim();
		const triggerId = String(row.objectid ?? '').trim();
		const name = String(row.name ?? '').trim();
		if (!id || !name) continue;

		const clock = Number.parseInt(String(row.clock ?? ''), 10);
		const ageSec = Number.isFinite(clock) && clock > 0 ? Math.max(0, nowSec - clock) : null;
		const host = hostByTrigger.get(triggerId) ?? null;
		const href =
			baseUrl && triggerId
				? `${baseUrl}/tr_events.php?triggerid=${encodeURIComponent(triggerId)}&eventid=${encodeURIComponent(id)}`
				: baseUrl || undefined;

		problems.push({
			id,
			triggerId,
			name,
			host,
			level,
			acknowledged,
			ageSec,
			...(href ? { href } : {})
		});
	}

	problems.sort((a, b) => b.level - a.level || (b.ageSec ?? 0) - (a.ageSec ?? 0));
	const critical = problems.filter((p) => p.level >= 4).length;
	const warning = problems.filter((p) => p.level >= 2 && p.level < 4).length;
	const info = problems.filter((p) => p.level < 2).length;
	return { problems, total: problems.length, critical, warning, info };
}

/**
 * Lecteur d'une source Zabbix (problèmes en cours + sonde de test).
 * @param {{
 *   url: string,
 *   key: string,
 *   minSeverity?: string | number,
 *   ignoreAck?: boolean,
 *   insecure?: boolean,
 *   href?: string
 * }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {string} [sourceName]
 */
export function createZabbix(config, json, sourceName = 'zabbix') {
	const authState = { useLegacyAuth: false };
	const minSeverity = Number.parseInt(String(config.minSeverity ?? '2'), 10);
	const baseUrl = zabbixBaseUrl(openAddress(config) ?? '');

	const read = async () => {
		const rawProblems = await zabbixRpc(
			config,
			'problem.get',
			{
				output: ['eventid', 'objectid', 'clock', 'name', 'severity', 'acknowledged', 'suppressed'],
				recent: false,
				suppressed: false,
				sortfield: ['eventid'],
				sortorder: 'DESC',
				limit: 100
			},
			json,
			authState
		);
		const list = Array.isArray(rawProblems) ? rawProblems : [];
		const triggerIds = [
			...new Set(
				list.map((/** @type {any} */ row) => String(row?.objectid ?? '').trim()).filter(Boolean)
			)
		];
		const rawTriggers = triggerIds.length
			? await zabbixRpc(
					config,
					'trigger.get',
					{
						triggerids: triggerIds,
						output: ['triggerid', 'priority'],
						selectHosts: ['hostid', 'host', 'name']
					},
					json,
					authState
				).catch(() => [])
			: [];
		const mapped = mapZabbixProblems(list, rawTriggers, {
			minSeverity: Number.isFinite(minSeverity) ? minSeverity : 2,
			ignoreAck: config.ignoreAck === true,
			baseUrl
		});
		return {
			source: sourceName,
			...mapped
		};
	};

	const probe = async () => {
		const rows = await zabbixRpc(
			config,
			'problem.get',
			{
				output: ['eventid'],
				recent: false,
				suppressed: false,
				limit: 100
			},
			json,
			authState
		);
		return { count: Array.isArray(rows) ? rows.length : 0 };
	};

	return { read, probe };
}

/**
 * Convertit les problèmes ouverts d'une ou plusieurs instances Zabbix en alertes Preemdesk.
 * @param {{
 *   source: string,
 *   data: ReturnType<typeof mapZabbixProblems> | null,
 *   severity: 'critical' | 'warning' | 'info'
 * }[]} entries
 * @returns {{
 *   id: string,
 *   title: string,
 *   meta: string,
 *   severity: 'critical' | 'warning' | 'info',
 *   href?: string,
 *   service: string,
 *   short: string,
 *   warn?: boolean
 * }[]}
 */
export function zabbixAlerts(entries) {
	/** @type {{
	 *   id: string,
	 *   title: string,
	 *   meta: string,
	 *   severity: 'critical' | 'warning' | 'info',
	 *   href?: string,
	 *   service: string,
	 *   short: string,
	 *   warn?: boolean
	 * }[]} */
	const alerts = [];
	for (const { source, data, severity: cap } of entries) {
		if (!data?.problems?.length) continue;
		const short = t({ one: '{n} problème', other: '{n} problèmes' }, { n: data.total });
		for (const problem of data.problems) {
			/** @type {'critical' | 'warning' | 'info'} */
			let severity = problem.level >= 4 ? 'critical' : 'warning';
			if (cap === 'info') severity = 'info';
			else if (cap === 'warning' && severity === 'critical') severity = 'warning';

			const parts = [source, zabbixSeverityLabel(problem.level)];
			if (problem.ageSec !== null && problem.ageSec >= 60) {
				parts.push(t('depuis {uptime}', { uptime: formatUptime(problem.ageSec) }));
			}
			if (problem.acknowledged) parts.push(t('acquitté'));

			alerts.push({
				id: `zabbix:${source}:${problem.id}`,
				title: problem.host ? `${problem.host} : ${problem.name}` : problem.name,
				meta: parts.join(' · '),
				severity,
				...(problem.href ? { href: problem.href } : {}),
				service: source,
				short,
				...(severity !== 'critical' ? { warn: true } : {})
			});
		}
	}
	return alerts;
}
