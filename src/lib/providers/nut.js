import { t } from '#lib/i18n/t.js';
/**
 * Onduleurs, lus par NUT (Network UPS Tools) : le standard des homelabs, intégré à Synology, QNAP, TrueNAS,
 * pfSense, OPNsense, et en paquet sur Debian et Proxmox. Ici, la logique pure : le dialogue réseau est
 * dans `nut.server.js`.
 */

export const NUT_PORT = 3493;

/**
 * L'hôte et le port d'un serveur NUT, écrits `nas.lan` ou `nas.lan:3493`.
 * @param {string} address
 * @returns {{ host: string, port: number } | null}
 */
export function parseNutAddress(address, defaultPort = NUT_PORT) {
	const value = String(address ?? '').trim();
	const match = /^(\[[^\]]+\]|[^:\s/]+)(?::(\d{1,5}))?$/.exec(value);
	if (!match) return null;
	const port = match[2] ? Number(match[2]) : defaultPort;
	if (port < 1 || port > 65535) return null;
	return { host: match[1].replace(/^\[|\]$/g, ''), port };
}

/** Une valeur entre guillemets du protocole, ses échappements défaits. @param {string} text */
const unquote = (text) => text.replace(/\\(.)/g, '$1');

/**
 * Les onduleurs d'un serveur, d'après la réponse à `LIST UPS`.
 * @param {string} text
 * @returns {{ name: string, description: string }[]}
 */
export function parseUpsList(text) {
	return [...text.matchAll(/^UPS (\S+) "((?:[^"\\]|\\.)*)"$/gm)].map((m) => ({
		name: m[1],
		description: unquote(m[2])
	}));
}

/**
 * Les variables d'un onduleur, d'après la réponse à `LIST VAR`.
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseUpsVars(text) {
	return Object.fromEntries(
		[...text.matchAll(/^VAR \S+ (\S+) "((?:[^"\\]|\\.)*)"$/gm)].map((m) => [m[1], unquote(m[2])])
	);
}

/** @param {string | undefined} value */
function number(value) {
	if (value === undefined || value === '') return null;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : null;
}

/**
 * L'état d'un onduleur, d'après `ups.status` (« OL CHRG », « OB DISCHRG », « OB LB »…).
 * `low` passe avant `battery` : c'est le moment où les machines s'éteignent.
 * @param {string | undefined} status
 */
export function upsState(status) {
	const flags = new Set(
		String(status ?? '')
			.split(/\s+/)
			.filter(Boolean)
	);
	/** @type {'line' | 'battery' | 'low' | 'off' | 'unknown'} */
	let state = 'unknown';
	if (flags.has('OL')) state = 'line';
	if (flags.has('OB')) state = 'battery';
	if (flags.has('LB')) state = 'low';
	if (flags.has('OFF')) state = 'off';
	return {
		state,
		charging: flags.has('CHRG'),
		replace: flags.has('RB'),
		overload: flags.has('OVER'),
		bypass: flags.has('BYPASS')
	};
}

/**
 * Ce que montre la carte d'un onduleur. La puissance est mesurée si l'onduleur la donne, sinon déduite
 * de la charge et de sa puissance nominale (`estimated`), sinon absente : jamais inventée.
 * @param {string} name
 * @param {Record<string, string>} vars
 * @param {{ power?: (number | null)[], charge?: (number | null)[] }} [history] La dernière heure, une
 *   valeur par minute : la consommation (en watts, ou en % de charge si l'onduleur ne donne pas de watts).
 */
export function mapUps(name, vars, history = {}) {
	const load = number(vars['ups.load']);
	const nominal = number(vars['ups.realpower.nominal']);
	const measured = number(vars['ups.realpower']);
	const power =
		measured ?? (load !== null && nominal !== null ? Math.round((load / 100) * nominal) : null);
	const maker = (vars['device.mfr'] ?? vars['ups.mfr'] ?? '').trim();
	const named = (vars['device.model'] ?? vars['ups.model'] ?? '').trim();
	// « Eaton 3S 850 » contient déjà son fabricant : pas de « EATON Eaton 3S 850 ».
	const model =
		maker && !named.toLowerCase().startsWith(maker.toLowerCase())
			? `${maker} ${named}`.trim()
			: named || maker;
	return {
		name,
		model: model || name,
		...upsState(vars['ups.status']),
		charge: number(vars['battery.charge']),
		// En secondes.
		runtime: number(vars['battery.runtime']),
		load,
		power,
		estimated: measured === null && power !== null,
		nominal,
		inputVoltage: number(vars['input.voltage']),
		outputVoltage: number(vars['output.voltage']),
		batteryVoltage: number(vars['battery.voltage']),
		temperature: number(vars['ups.temperature'] ?? vars['battery.temperature']),
		// La courbe suit la consommation : en watts si on les connaît, sinon en % de charge.
		trendUnit: power !== null ? 'W' : '%',
		history: { power: history.power ?? [], charge: history.charge ?? [] }
	};
}

/**
 * L'autonomie, en clair : « 42 min », « 1 h 05 ».
 * @param {number | null} seconds
 */
export function runtimeLabel(seconds) {
	if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—';
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes} min`;
	return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * Les alertes d'un onduleur. Une coupure de courant est toujours critique : c'est le moment d'agir.
 * @param {ReturnType<typeof mapUps>[] | null | undefined} upses
 * @param {import('#lib/sources/common.js').Severity} severity Gravité de la source, pour la batterie à remplacer.
 */
export function upsAlerts(upses, severity) {
	return (upses ?? []).flatMap((ups) => {
		const meta = [
			ups.charge !== null && t('batterie {charge} %', { charge: Math.round(ups.charge) }),
			ups.runtime !== null && t('autonomie {runtime}', { runtime: runtimeLabel(ups.runtime) })
		]
			.filter(Boolean)
			.join(' · ');
		/** @type {{ id: string, title: string, meta: string, severity: import('#lib/sources/common.js').Severity, warn?: boolean }[]} */
		const alerts = [];
		if (ups.state === 'low') {
			alerts.push({
				id: `ups:${ups.name}:power`,
				title: t('alert.ups.low', { name: ups.name }),
				meta,
				severity: 'critical'
			});
		} else if (ups.state === 'battery') {
			alerts.push({
				id: `ups:${ups.name}:power`,
				title: t('alert.ups.battery', { name: ups.name }),
				meta,
				severity: 'critical'
			});
		}
		if (ups.overload) {
			alerts.push({
				id: `ups:${ups.name}:overload`,
				title: t('alert.ups.overload', { name: ups.name }),
				meta: ups.load !== null ? t('alert.ups.load', { n: Math.round(ups.load) }) : '',
				severity: 'warning',
				warn: true
			});
		}
		if (ups.replace) {
			alerts.push({
				id: `ups:${ups.name}:battery`,
				title: t('alert.ups.replace', { name: ups.name }),
				meta: ups.model,
				severity,
				warn: true
			});
		}
		return alerts;
	});
}

/** Les durées de la courbe d'un onduleur, en heures : de l'heure à l'année, comme la carte Ressources. */
export const UPS_RANGES = [1, 6, 24, 168, 720, 8760];
