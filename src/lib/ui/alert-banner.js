import { CARD_SOURCES, cardInstances, cardSource } from '#lib/config/instances.js';
import { elapsedLabel } from '#lib/freshness.js';
import { t } from '#lib/i18n/t.js';
import { tileOf } from '#lib/providers/tile-of.js';
import { deskNumbers } from '#lib/widgets/desk-order.js';

/** Motifs textuels indiquant un service lent (pas une panne hors ligne). */
const SLOW_RE = /\b(lentement|slow|degraded)\b/i;

/** Motifs textuels indiquant une indisponibilité dans `meta` pour un check. */
const CHECK_OFFLINE_RE = /\b(injoignable|unreachable|hors ligne|offline)\b/i;

/** Suffixes retirés pour isoler le nom court du sujet quand la panne est « hors ligne ». */
const STRIP_SUFFIX_RE =
	/\s*(?:ne répond plus|is not responding|not responding|est hors ligne|hors ligne|est injoignable|injoignable|offline|unreachable)\s*$/i;

/**
 * Indique si une alerte critique correspond réellement à une source ou un service hors ligne
 * (auquel cas le bandeau affiche « {NAME} HORS LIGNE »).
 * Toutes les autres familles (latence « Coupure : X injoignable », « répond lentement »,
 * KVM « X · KVM hors ligne », disque en défaut, quorum, onduleur, routeur, switch, git,
 * sauvegardes, certificats, domotique, incident replié, test…) gardent leur propre titre tel quel.
 * @param {{ id?: string, title?: string, meta?: string, warn?: boolean }} incident
 * @returns {boolean}
 */
export function isOfflineIncident(incident) {
	if (!incident) return false;
	const id = String(incident.id ?? '');
	if (id === 'server') return true;
	if (id.startsWith('source:')) return true;
	if (id.startsWith('service:')) {
		if (incident.warn) return false;
		return !SLOW_RE.test(String(incident.title ?? ''));
	}
	if (id.startsWith('check:')) {
		return CHECK_OFFLINE_RE.test(String(incident.meta ?? ''));
	}
	return false;
}

/**
 * Extrait le nom court (pour « PLEX HORS LIGNE », « PLEX RÉTABLI », puce mobile « × 1 PLEX »)
 * ou conserve le titre propre de l'alerte si ce n'est pas une panne hors ligne.
 * @param {{ id?: string, title?: string, meta?: string, warn?: boolean }} incident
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
 * - 1 panne : « PLEX HORS LIGNE » + « 2 min » (ou titre propre si ce n'est pas une panne)
 * - 2 pannes : « PLEX · CADDY HORS LIGNE » (si les deux sont hors ligne), sinon « A · B »
 * - 3 et plus : « PLEX HORS LIGNE » + badge « +4 »
 * - Retour à la normale : « PLEX RÉTABLI » (jamais si sourdine)
 * @param {{ id: string, title: string, meta?: string, since: number, seen?: boolean, warn?: boolean }[]} incidents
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

/** Identifiants exacts (sans deux-points) produits par `buildAlerts` → types de cartes. */
const EXACT_ID_WIDGET_TYPES = /** @type {Record<string, string[]>} */ ({
	backups: ['backups'],
	indexers: ['indexers'],
	uptimekuma: ['uptime'],
	torrents: ['downloads'],
	containers: ['containers'],
	speedtest: ['speed']
});

/** Préfixes réels (avec deux-points) produits par `buildAlerts` et ses modules → types de cartes. */
const PREFIX_WIDGET_TYPES = /** @type {Record<string, string[]>} */ ({
	'disk-health:': ['storage', 'node'],
	'disk:': ['storage', 'node'],
	'disk-smart:': ['storage', 'node'],
	'metric:': ['node'],
	'ups:': ['ups', 'energy'],
	'git:': ['git'],
	'incident:': ['services', 'containers', 'guests'],
	'remote-key:': ['remote'],
	'cert:': ['certificates'],
	'domain:': ['certificates'],
	'home:': ['home'],
	'router:': ['router', 'lan'],
	'switch:': ['switch', 'lan'],
	'switch-err:': ['switch', 'lan'],
	'switch-poe:': ['switch', 'lan'],
	'latency:': ['speed'],
	'speedtest:': ['speed'],
	'printer3d:': ['printer3d'],
	'kvm:': ['kvm'],
	'sync:': ['sync'],
	'automations:': ['automations'],
	'zabbix:': ['zabbix']
});

/**
 * Extrait la liste des widgets portés par un desk (hors vues en étiquettes).
 * @param {any} desk
 * @returns {{ type: string, source?: string, sources?: string[], tabs?: string[] }[]}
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
 * Résout les noms d'instances de sources réellement lues par une carte, exactement comme
 * `cardSource` / `cardInstances` dans `src/lib/config/instances.js`.
 * Une carte qui lit un AUTRE Proxmox que celui en panne ne sera donc jamais désignée.
 * @param {{ type: string, source?: string, sources?: string[] }} widget
 * @param {{ name: string, kind: string }[]} instances
 * @returns {string[]}
 */
export function widgetInstanceNames(widget, instances) {
	const role = /** @type {Record<string, { kinds: string[], mode: string }>} */ (CARD_SOURCES)[
		widget.type
	];
	if (!role) return [];
	const explicit =
		Array.isArray(widget.sources) && widget.sources.length
			? widget.sources
			: widget.source
				? [widget.source]
				: null;
	if (role.mode === 'one' || role.mode === 'merge') {
		if (explicit) return explicit;
		const def = cardSource(widget, instances);
		return def ? [def] : [];
	}
	// mode === 'many' : la carte lit toutes les sources de ses `kinds` (ou celles nommées).
	if (explicit) return explicit;
	return instances.filter((inst) => role.kinds.includes(inst.kind)).map((inst) => inst.name);
}

/**
 * Vérifie si un widget correspond à un incident donné.
 * Réutilise `cardSource` / `cardInstances` (sources nommées) et `tileOf` (tuiles Services).
 * @param {{ type: string, source?: string, sources?: string[], tabs?: string[] }} widget
 * @param {{ id: string, service?: string, title?: string }} incident
 * @param {{ services?: any[], instances?: { name: string, kind: string }[], widgetSources?: Record<string, string[]> }} ctx
 * @returns {boolean}
 */
function widgetCarriesIncident(widget, incident, ctx) {
	const id = String(incident.id ?? '');
	if (!id || id === 'test' || id === 'server') return false;

	// Carte à onglets : vérifie si l'un de ses onglets porte la panne.
	if (widget.type === 'tabs' && Array.isArray(widget.tabs)) {
		return widget.tabs.some((tabType) => widgetCarriesIncident({ type: tabType }, incident, ctx));
	}

	const type = widget.type;
	const services = ctx.services ?? [];
	const instances = ctx.instances ?? [];
	const widgetSources = ctx.widgetSources ?? {};

	// 1. Alerte directe de tuile Services (`service:<nom>`)
	if (id.startsWith('service:')) {
		return type === 'services';
	}

	// 2. Alerte de source (`source:<id>`) ou d'API (`api:<source>` / `api:<source>:<path>`)
	if (id.startsWith('source:') || id.startsWith('api:')) {
		const rest = id.slice(id.indexOf(':') + 1);
		const sourceId = id.startsWith('api:') ? rest.split(':')[0] : rest;
		if (instances.length) {
			if (widgetInstanceNames(widget, instances).includes(sourceId)) return true;
		} else {
			const explicit = widget.sources ?? (widget.source ? [widget.source] : null);
			if (explicit) {
				if (explicit.includes(sourceId)) return true;
			} else if ((widgetSources[type] ?? []).includes(sourceId)) {
				return true;
			}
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

	// 4. Identifiants exacts sans deux-points (`backups`, `containers`, `indexers`, `torrents`, `uptimekuma`, `speedtest`)
	const exactTypes = EXACT_ID_WIDGET_TYPES[id];
	if (exactTypes) {
		if (exactTypes.includes(type)) return true;
	}

	// 5. Préfixes réels avec deux-points produits par `buildAlerts` et ses modules
	for (const [prefix, types] of Object.entries(PREFIX_WIDGET_TYPES)) {
		if (id.startsWith(prefix)) {
			if (types.includes(type)) return true;
			break;
		}
	}

	// 6. Fallback via `incident.service` (ex. téléchargements bloqués ou sauvegardes visant une tuile Services)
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
 * @param {{ id: string, name: string, labels?: any, desktop?: { widgets?: any[] }, widgets?: any[], items?: any[], slots?: any[] }[]} desks
 * @param {number} currentIndex
 * @param {{ services?: any[], instances?: { name: string, kind: string }[], providers?: Record<string, any>, widgetSources?: Record<string, string[]> }} [ctx]
 */
export function locateIncidentDesks(incidents, desks, currentIndex, ctx = {}) {
	const instances = ctx.instances ?? (ctx.providers ? cardInstances(ctx.providers) : []);
	const resolvedCtx = { ...ctx, instances };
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
			if (widgets.some((w) => widgetCarriesIncident(w, incident, resolvedCtx))) {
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
