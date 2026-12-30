import { elapsedLabel } from '#lib/freshness.js';
import { t } from '#lib/i18n/t.js';
import { tileOf } from '#lib/providers/alerts.js';
import { deskNumbers } from '#lib/widgets/desk-order.js';

/** Préfixes d'identifiants d'alerte qui ne sont pas une panne « hors ligne ». */
const NON_OFFLINE_PREFIXES = [
	'disk-health:',
	'disk:',
	'smart:',
	'metric:',
	'ups:',
	'git:',
	'backup:',
	'cert:',
	'home:',
	'quorum:',
	'speed:',
	'switch:',
	'torrent:',
	'webhook:'
];

/** Préfixes d'identifiants d'alerte qui représentent une panne « hors ligne ». */
const OFFLINE_PREFIXES = ['source:', 'service:', 'api:', 'guest:', 'container:', 'incident:'];

/** Motifs textuels indiquant une panne hors ligne (FR et EN). */
const OFFLINE_RE =
	/\b(ne répond plus|hors ligne|injoignable|tombé|offline|unreachable|not responding|down)\b/i;

/** Suffixes retirés pour isoler le nom court du sujet quand la panne est « hors ligne ». */
const STRIP_SUFFIX_RE =
	/\s*(?:ne répond plus|is not responding|not responding|est hors ligne|hors ligne|est injoignable|injoignable|offline|unreachable|tombé(?:,\s*.*)?)\s*$/i;

/**
 * Indique si une alerte critique correspond réellement à un service ou une source hors ligne.
 * Une alerte d'autre nature (disque en défaut, quorum perdu, batterie, test…) retourne `false`
 * afin de garder son propre titre sans ajouter « HORS LIGNE ».
 * @param {{ id?: string, title?: string, meta?: string }} incident
 * @returns {boolean}
 */
export function isOfflineIncident(incident) {
	if (!incident) return false;
	const id = String(incident.id ?? '');
	if (id === 'test') return false;
	if (id === 'server') return true;
	if (NON_OFFLINE_PREFIXES.some((prefix) => id.startsWith(prefix))) return false;
	if (OFFLINE_PREFIXES.some((prefix) => id.startsWith(prefix))) return true;
	if (id.startsWith('check:')) {
		return (
			OFFLINE_RE.test(String(incident.meta ?? '')) || OFFLINE_RE.test(String(incident.title ?? ''))
		);
	}
	return OFFLINE_RE.test(String(incident.title ?? ''));
}

/**
 * Extrait le nom court (pour « PLEX HORS LIGNE », « PLEX RÉTABLI », puce mobile « × 1 PLEX »)
 * ou conserve le titre propre de l'alerte si ce n'est pas une panne hors ligne.
 * @param {{ id?: string, title?: string, meta?: string }} incident
 * @returns {string}
 */
export function incidentSubject(incident) {
	const raw = String(incident?.title ?? '').trim();
	if (!raw) return '';
	if (!isOfflineIncident(incident)) return raw;
	const cleaned = raw.replace(STRIP_SUFFIX_RE, '').trim();
	return cleaned || raw;
}

/**
 * Formate le texte affiché dans le trait du pouls (ordinateur) et dans la puce mobile.
 * - 1 panne : « PLEX HORS LIGNE » + « 2 MIN » (ou titre propre si ce n'est pas une panne)
 * - 2 pannes : « PLEX · CADDY HORS LIGNE » (si les deux sont hors ligne), sinon « A · B »
 * - 3 et plus : « PLEX HORS LIGNE » + badge « +4 »
 * - Retour à la normale : « PLEX RÉTABLI » (jamais si sourdine)
 * @param {{ id: string, title: string, meta?: string, since: number, seen?: boolean }[]} incidents
 * @param {number} now
 * @param {{
 *   phase: 'none' | 'live' | 'seen' | 'back',
 *   lastSubject?: string,
 *   singleOtherDesk?: { index: number, id: string, name: string, num: number | null } | null
 * }} opts
 */
export function formatPulseBanner(
	incidents,
	now,
	{ phase, lastSubject = '', singleOtherDesk = null }
) {
	if (phase === 'none') {
		return {
			kind: 'none',
			text: '',
			elapsed: '',
			more: '',
			jumpLabel: '',
			jumpDesk: null,
			mobileCount: 0,
			mobileName: ''
		};
	}

	if (phase === 'back') {
		const name = lastSubject.trim();
		return {
			kind: 'back',
			text: name ? t('{name} RÉTABLI', { name }) : t('RÉTABLI'),
			elapsed: '',
			more: '',
			jumpLabel: '',
			jumpDesk: null,
			mobileCount: 0,
			mobileName: name
		};
	}

	const count = incidents.length;
	if (count === 0) {
		return {
			kind: phase,
			text: '',
			elapsed: '',
			more: '',
			jumpLabel: '',
			jumpDesk: null,
			mobileCount: 0,
			mobileName: ''
		};
	}

	const first = incidents[0];
	const firstSub = incidentSubject(first);
	const firstOffline = isOfflineIncident(first);

	let text = '';
	let elapsed = '';
	let more = '';
	let jumpLabel = '';
	let jumpDesk = /** @type {number | null} */ (null);

	if (count === 1) {
		text = firstOffline ? t('{name} HORS LIGNE', { name: firstSub }) : firstSub;
		elapsed = elapsedLabel(Math.max(0, now - (first.since ?? now)));
		if (singleOtherDesk) {
			jumpDesk = singleOtherDesk.index;
			jumpLabel =
				singleOtherDesk.num !== null
					? t('VOIR {num} {name} →', { num: singleOtherDesk.num, name: singleOtherDesk.name })
					: t('VOIR {name} →', { name: singleOtherDesk.name });
		}
	} else if (count === 2) {
		const second = incidents[1];
		const secondSub = incidentSubject(second);
		const secondOffline = isOfflineIncident(second);
		text =
			firstOffline && secondOffline
				? t('{a} · {b} HORS LIGNE', { a: firstSub, b: secondSub })
				: `${firstSub} · ${secondSub}`;
	} else {
		text = firstOffline ? t('{name} HORS LIGNE', { name: firstSub }) : firstSub;
		more = `+${count - 1}`;
	}

	return {
		kind: phase,
		text,
		elapsed,
		more,
		jumpLabel,
		jumpDesk,
		mobileCount: count,
		mobileName: firstSub
	};
}

/** Correspondance préfixe d'identifiant d'alerte → types de cartes qui portent cette alerte. */
const PREFIX_WIDGET_TYPES = /** @type {Record<string, string[]>} */ ({
	'disk-health:': ['storage', 'node', 'proxmox'],
	'disk:': ['storage', 'node', 'proxmox'],
	'smart:': ['storage'],
	'metric:': ['node', 'proxmox'],
	'ups:': ['ups'],
	'git:': ['git'],
	'backup:': ['backups'],
	'quorum:': ['proxmox', 'guests'],
	'guest:': ['guests', 'proxmox'],
	'container:': ['containers', 'services'],
	'incident:': ['services', 'containers', 'guests'],
	'cert:': ['certificates'],
	'home:': ['home'],
	'router:': ['network', 'lan', 'topology', 'flow'],
	'switch:': ['network', 'lan', 'topology', 'flow'],
	'speed:': ['network', 'latency'],
	'torrent:': ['torrents'],
	'indexers:': ['indexers'],
	'printer:': ['printer3d'],
	'kvm:': ['kvm'],
	'sync:': ['sync'],
	'auto:': ['automations'],
	'zabbix:': ['zabbix']
});

/**
 * Extrait la liste des widgets portés par un desk (hors vues en étiquettes).
 * @param {any} desk
 * @returns {{ type: string, source?: string, sources?: string[] }[]}
 */
function widgetsOfDesk(desk) {
	if (!desk || desk.labels) return [];
	if (Array.isArray(desk.desktop?.widgets)) return desk.desktop.widgets;
	if (Array.isArray(desk.widgets)) return desk.widgets;
	if (Array.isArray(desk.items)) return desk.items;
	if (Array.isArray(desk.slots)) return desk.slots;
	return [];
}

/**
 * Vérifie si un widget correspond à un incident donné.
 * Réutilise `tileOf` pour relier une source à sa tuile dans la carte Services.
 * @param {{ type: string, source?: string, sources?: string[] }} widget
 * @param {{ id: string, service?: string, title?: string }} incident
 * @param {{ services?: any[], widgetSources?: Record<string, string[]> }} ctx
 */
function widgetCarriesIncident(widget, incident, ctx) {
	const id = String(incident.id ?? '');
	if (!id || id === 'test' || id === 'server') return false;

	const type = widget.type;
	const services = ctx.services ?? [];
	const widgetSources = ctx.widgetSources ?? {};

	// 1. Alerte directe de tuile Services (`service:<nom>`)
	if (id.startsWith('service:')) {
		return type === 'services';
	}

	// 2. Alerte de source (`source:<id>` ou `api:<id>`)
	if (id.startsWith('source:') || id.startsWith('api:')) {
		const sourceId = id.slice(id.indexOf(':') + 1);
		const explicit = widget.sources ?? (widget.source ? [widget.source] : null);
		if (explicit) {
			if (explicit.includes(sourceId)) return true;
		} else {
			const supported = widgetSources[type] ?? [];
			if (supported.includes(sourceId)) return true;
		}
		if (type === 'services' && tileOf(services, sourceId)) return true;
		return false;
	}

	// 3. Alerte de check DNS / service nommé (`check:<nom>`)
	if (id.startsWith('check:')) {
		const name = id.slice('check:'.length);
		if (type === 'services' && tileOf(services, name)) return true;
		if (type === 'network') return true;
		return false;
	}

	// 4. Autres préfixes connus (disque, UPS, Git, sauvegardes, certificats, domotique, etc.)
	for (const [prefix, types] of Object.entries(PREFIX_WIDGET_TYPES)) {
		if (id.startsWith(prefix)) {
			if (types.includes(type)) return true;
			break;
		}
	}

	// 5. Fallback via `incident.service` (ex. téléchargements bloqués visant un service précis)
	if (incident.service && type === 'services' && tileOf(services, incident.service)) {
		return true;
	}

	return false;
}

/**
 * Détermine quels desks portent chaque incident critique, quels onglets reçoivent le losange rouge,
 * et si une panne unique se trouve sur un seul autre desk (« VOIR 2 RÉSEAU → »).
 *
 * Règles exactes :
 * - Aucune carte ne porte la panne → ni losange, ni ALLER.
 * - La panne est portée par le desk affiché (même si aussi présente ailleurs) → pas de losange, pas d'ALLER.
 * - La panne est uniquement sur un ou plusieurs autres desks → losange rouge sur chacun, et ALLER vers le premier.
 *
 * @param {{ id: string, title?: string, service?: string }[]} incidents
 * @param {{ id: string, name: string, labels?: any, widgets?: any[], items?: any[], slots?: any[] }[]} desks
 * @param {number} currentIndex
 * @param {{ services?: any[], widgetSources?: Record<string, string[]> }} [ctx]
 */
export function locateIncidentDesks(incidents, desks, currentIndex, ctx = {}) {
	const numbers = deskNumbers(desks);
	/** @type {Set<number>} */
	const alertDesks = new Set();
	/** @type {Map<string, { index: number, id: string, name: string, num: number | null }>} */
	const byIncident = new Map();

	for (const incident of incidents) {
		/** @type {number[]} */
		const matches = [];
		for (let i = 0; i < desks.length; i += 1) {
			const widgets = widgetsOfDesk(desks[i]);
			if (widgets.some((w) => widgetCarriesIncident(w, incident, ctx))) {
				matches.push(i);
			}
		}
		if (!matches.length) continue;
		// Présente sur le desk affiché (seul ou aussi ailleurs) : pas de losange ni de bouton ALLER.
		if (matches.includes(currentIndex)) continue;

		for (const idx of matches) alertDesks.add(idx);
		const firstIdx = matches[0];
		byIncident.set(incident.id, {
			index: firstIdx,
			id: desks[firstIdx].id,
			name: desks[firstIdx].name,
			num: numbers[firstIdx] ?? null
		});
	}

	const singleOtherDesk = incidents.length === 1 ? (byIncident.get(incidents[0].id) ?? null) : null;

	return {
		alertDesks,
		byIncident,
		singleOtherDesk
	};
}
