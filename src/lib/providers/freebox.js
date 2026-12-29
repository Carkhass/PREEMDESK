import { t } from '#lib/i18n/t.js';
import { devicesOf, freeboxDevices, macOf } from './devices.js';
/**
 * La box, par l'API de Freebox OS, en lecture seule : la ligne, son débit en direct face à sa capacité,
 * les appareils du réseau local, le Wi-Fi et la box elle-même. Ici, rien que des fonctions pures : la
 * session et l'appairage vivent dans `freebox.server.js`.
 */

/** Combien de relevés gardent la courbe du débit : dix minutes à un relevé toutes les dix secondes. */
export const RATE_POINTS = 60;

/** Les bandes du Wi-Fi, dans leurs mots. */
const BANDS = /** @type {Record<string, string>} */ ({
	// Traduit à la lecture : la langue se choisit après le chargement du module.
	get '2d4g'() {
		return t('2,4 GHz');
	},
	'5g': '5 GHz',
	'6g': '6 GHz',
	'60g': '60 GHz'
});

/** @param {unknown} value */
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/**
 * La température la plus haute de la box : les anciennes la donnent par champ (`temp_cpum`…), les
 * récentes dans une liste de capteurs.
 * @param {any} system
 */
function hottest(system) {
	const listed = Array.isArray(system?.sensors)
		? system.sensors
				.filter((/** @type {any} */ s) => String(s?.id ?? '').startsWith('temp'))
				.map((/** @type {any} */ s) => num(s?.value))
		: [];
	const named = ['temp_cpum', 'temp_cpub', 'temp_sw', 'temp_t1', 'temp_t2'].map((key) =>
		num(system?.[key])
	);
	const all = [...listed, ...named].filter((t) => t !== null);
	return all.length ? Math.max(.../** @type {number[]} */ (all)) : null;
}

/** @param {any} system */
function fanOf(system) {
	const listed = Array.isArray(system?.fans)
		? system.fans.map((/** @type {any} */ f) => num(f?.value))
		: [];
	const all = [...listed, num(system?.fan_rpm)].filter((rpm) => rpm !== null);
	return all.length ? Math.max(.../** @type {number[]} */ (all)) : null;
}

/** Le numéro que Freebox OS donne au port SFP+ du réseau local, sur une Delta. */
const SFP_PORT = 9999;

/**
 * Les ports du switch de la box (`/switch/status/`) et leur débit (`/switch/port/{id}/stats/`), pour la scène du
 * réseau : vitesse en Mb/s, adresses MAC vues derrière (plusieurs : un autre switch ou une borne est branché) et
 * débit vu de l'appareil, en octets/s (`tx_bytes_rate`, ce que la box envoie, est ce qu'il reçoit). Ces adresses
 * restent au serveur.
 * @param {any[]} status
 * @param {Record<string, any>} [stats] Par numéro de port, ceux qui ont répondu.
 */
export function boxPorts(status, stats = {}) {
	return (Array.isArray(status) ? status : []).filter(Boolean).map((port) => {
		const id = Number(port.id);
		const rates = stats[String(id)];
		const linked = port.link === 'up';
		return {
			id,
			label: id === SFP_PORT ? 'SFP+' : `LAN ${id}`,
			sfp: id === SFP_PORT,
			linked,
			speed: linked ? Number(port.speed) || 0 : 0,
			// Une liste vide arrive parfois en objet ({}).
			macs: (Array.isArray(port.mac_list) ? port.mac_list : [])
				.map((/** @type {any} */ entry) => macOf(entry?.mac))
				.filter((/** @type {string | null} */ mac) => mac !== null),
			down: linked ? num(rates?.tx_bytes_rate) : null,
			up: linked ? num(rates?.rx_bytes_rate) : null
		};
	});
}

/**
 * Ce que la carte BOX affiche, à partir des réponses de Freebox OS. Les débits sont en octets par seconde,
 * comme le reste de Preemdesk (la box donne la capacité de la ligne en bits).
 * @param {{ connection: any, hosts?: any[] | null, system?: any, wifi?: { config: any, aps: any[] } | null }} replies
 */
export function mapRouter({ connection, hosts, system, wifi }) {
	const maxDown = num(connection?.bandwidth_down);
	const maxUp = num(connection?.bandwidth_up);
	return {
		state: String(connection?.state ?? 'down'),
		media: connection?.media ? String(connection.media) : null,
		wanIp: connection?.ipv4 ? String(connection.ipv4) : null,
		down: num(connection?.rate_down),
		up: num(connection?.rate_up),
		maxDown: maxDown === null ? null : maxDown / 8,
		maxUp: maxUp === null ? null : maxUp / 8,
		devices: devicesOf(Array.isArray(hosts) ? freeboxDevices(hosts) : null),
		wifi: wifi
			? {
					enabled: wifi.config?.enabled !== false,
					bands: (wifi.aps ?? []).map((ap) => ({
						name: BANDS[ap?.config?.band] ?? String(ap?.name ?? ''),
						active: ap?.status?.state === 'active'
					}))
				}
			: null,
		box: system
			? {
					model: String(system.model_info?.pretty_name ?? system.board_name ?? ''),
					uptime: num(system.uptime_val),
					temp: hottest(system),
					fan: fanOf(system)
				}
			: null
	};
}

/**
 * Les alertes de la box : une ligne coupée est critique, une reconnexion en cours un avertissement.
 * Sur OPNsense, les services système ou tunnels VPN nommés dans `watch` lèvent une alerte s'ils s'arrêtent.
 * Une box injoignable, elle, passe par l'alerte commune d'une source tombée.
 * @param {{
 *   state: string,
 *   watch?: string[],
 *   services?: { items?: { id: string, name: string, running: boolean }[] } | null,
 *   vpn?: { tunnels?: { name: string, kind: string, up: boolean, detail?: string }[] } | null
 * } | null | undefined} router
 * @param {string} name Le nom de la box dans le titre.
 * @returns {{ id: string, title: string, meta: string, severity: 'critical' | 'warning', warn?: boolean, flappy?: boolean }[]}
 */
export function routerAlerts(router, name = 'Box') {
	if (!router) return [];
	/** @type {{ id: string, title: string, meta: string, severity: 'critical' | 'warning', warn?: boolean, flappy?: boolean }[]} */
	const alerts = [];
	if (router.state !== 'up') {
		const going = router.state === 'going_up';
		alerts.push({
			id: 'router:line',
			title: going ? t('alert.router.going', { name }) : t('alert.router.down', { name }),
			meta: router.state,
			severity: going ? 'warning' : 'critical'
		});
	}
	const watched = new Set(
		(router.watch ?? []).map((item) => item.trim().toLowerCase()).filter(Boolean)
	);
	if (watched.size) {
		for (const svc of router.services?.items ?? []) {
			if (svc.running) continue;
			if (!watched.has(svc.id.toLowerCase()) && !watched.has(svc.name.toLowerCase())) continue;
			alerts.push({
				id: `router:service:${svc.id || svc.name}`,
				title: t('{name} : service {service} arrêté', { name, service: svc.name }),
				meta: svc.id && svc.id !== svc.name ? `${svc.id} · ${t('arrêté')}` : t('arrêté'),
				severity: 'warning',
				warn: true,
				flappy: true
			});
		}
		for (const tunnel of router.vpn?.tunnels ?? []) {
			if (tunnel.up) continue;
			if (
				!watched.has(tunnel.name.toLowerCase()) &&
				!(tunnel.detail && watched.has(tunnel.detail.toLowerCase()))
			) {
				continue;
			}
			alerts.push({
				id: `router:vpn:${tunnel.kind}:${tunnel.name}`,
				title: t('{name} : VPN {tunnel} coupé', { name, tunnel: tunnel.name }),
				meta: tunnel.detail
					? `${tunnel.kind.toUpperCase()} · ${tunnel.detail}`
					: tunnel.kind.toUpperCase(),
				severity: 'warning',
				warn: true,
				flappy: true
			});
		}
	}
	return alerts;
}

/**
 * Ajoute un relevé aux courbes du débit, sans dépasser `RATE_POINTS`.
 * @param {{ down: (number | null)[], up: (number | null)[] }} history
 * @param {number | null} down
 * @param {number | null} up
 */
export function pushRates(history, down, up) {
	return {
		down: [...history.down, down].slice(-RATE_POINTS),
		up: [...history.up, up].slice(-RATE_POINTS)
	};
}
