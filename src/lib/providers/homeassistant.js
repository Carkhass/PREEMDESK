import { t } from '#lib/i18n/t.js';
/**
 * Home Assistant, en lecture seule : `/api/states` donne l'état de toutes les entités d'un coup. Le serveur
 * en tire un résumé (lumières, ouvertures, mouvements, présences) et l'état des entités que
 * nomment les cartes ; le reste ne part pas au navigateur.
 *
 * @typedef {string | { entity: string, name?: string, alert?: EntityAlert | false }} EntitySpec
 * @typedef {{ id: string, name: string, domain: string, active: boolean | null, value: number | null, unit: string, text: string, target: number | null, since?: number | null, kind?: string, on?: string, alarm?: true, missing?: true, curve?: (number | null)[] | null }} Entity
 * @typedef {{ above?: number, below?: number, open?: number, severity?: 'critical' | 'warning' | 'info' }} EntityAlert
 */

/** Ce qu'une carte nomme au plus : au-delà, ce n'est plus une carte mais un tableau de bord. */
export const MAX_ENTITIES = 40;
/** L'identifiant d'une entité : `domaine.objet`. */
export const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;

/** Les noms gardés par ligne du résumé, pour sa liste au clic. */
const NAMES = 100;

const OPENINGS = new Set(['door', 'window', 'garage_door', 'opening']);
/** Ce qui alerte de soi, toujours critique : un détecteur de danger qui se déclenche. */
export const DANGERS = /** @type {Record<string, string>} */ ({
	smoke: 'fumée détectée',
	gas: 'gaz détecté',
	carbon_monoxide: 'monoxyde de carbone détecté',
	moisture: 'fuite d’eau détectée'
});
const PRESENCE = new Set(['motion', 'occupancy', 'presence']);

/** @param {EntitySpec} spec */
export const entityOf = (spec) => (typeof spec === 'string' ? { entity: spec } : spec);

/**
 * Les entités nommées par les cartes du YAML, sans doublon : `options.entities` de chaque carte Maison.
 * @param {any[]} widgets
 * @returns {string[]}
 */
export function wantedEntities(widgets) {
	const ids = widgets.flatMap((widget) =>
		Array.isArray(widget?.options?.entities)
			? widget.options.entities.map((/** @type {EntitySpec} */ spec) => entityOf(spec)?.entity)
			: []
	);
	return [...new Set(ids.filter((id) => typeof id === 'string' && id.includes('.')))];
}

/** @param {unknown} value */
const numberOf = (value) => {
	const n = typeof value === 'number' ? value : Number(value);
	return value !== '' && value !== null && Number.isFinite(n) ? n : null;
};

/**
 * Une entité lue selon son domaine : `active` dit si elle est « allumée » (ouverte, détectée, présente),
 * `text` son état en mots, `value` et `unit` un nombre à afficher.
 * @param {any} state
 * @param {string} [name]
 * @returns {Entity}
 */
export function readEntity(state, name) {
	const id = String(state.entity_id);
	const domain = id.split('.')[0];
	const attrs = state.attributes ?? {};
	const raw = String(state.state ?? '');
	const base = {
		id,
		name: name ?? String(attrs.friendly_name ?? id),
		domain,
		active: /** @type {boolean | null} */ (null),
		value: /** @type {number | null} */ (null),
		unit: '',
		text: raw,
		target: /** @type {number | null} */ (null),
		// Depuis quand l'entité est dans cet état : une porte ouverte depuis longtemps alerte.
		since: Date.parse(state.last_changed) || null,
		kind: String(attrs.device_class ?? '')
	};
	if (raw === 'unavailable' || raw === 'unknown') return { ...base, text: t('indisponible') };
	const on = raw === 'on';
	switch (domain) {
		case 'sensor':
		case 'input_number':
		case 'number': {
			const value = numberOf(raw);
			return { ...base, value, unit: String(attrs.unit_of_measurement ?? '') };
		}
		case 'binary_sensor': {
			const kind = String(attrs.device_class ?? '');
			const [yes, no] = OPENINGS.has(kind)
				? [t('ouverte'), t('fermée')]
				: PRESENCE.has(kind)
					? [t('détecté'), t('rien')]
					: kind === 'moisture'
						? [t('fuite'), t('sec')]
						: DANGERS[kind]
							? [t('alarme'), t('normal')]
							: [t('actif'), t('inactif')];
			// Un détecteur de danger déclenché : la tuile passe au rouge, comme son alerte.
			return {
				...base,
				active: on,
				on: yes,
				text: on ? yes : no,
				...(on && DANGERS[kind] ? { alarm: true } : {})
			};
		}
		case 'light':
		case 'switch':
		case 'fan':
		case 'input_boolean':
			return { ...base, active: on, on: t('allumé'), text: on ? t('allumé') : t('éteint') };
		case 'lock':
			return {
				...base,
				active: raw !== 'locked',
				on: t('ouverte'),
				text: raw === 'locked' ? t('verrouillée') : t('ouverte')
			};
		case 'cover':
			return {
				...base,
				active: raw !== 'closed',
				on: t('ouvert'),
				text: raw === 'closed' ? t('fermé') : raw === 'open' ? t('ouvert') : raw
			};
		case 'person':
		case 'device_tracker':
			return {
				...base,
				active: raw === 'home',
				on: t('présent'),
				text: raw === 'home' ? t('présent') : raw === 'not_home' ? t('absent') : raw
			};
		case 'climate':
			return {
				...base,
				active: raw !== 'off',
				on: t('en marche'),
				value: numberOf(attrs.current_temperature),
				target: numberOf(attrs.temperature),
				unit: '°',
				text: raw === 'off' ? t('arrêté') : raw
			};
		default:
			return { ...base, value: numberOf(raw), unit: String(attrs.unit_of_measurement ?? '') };
	}
}

/**
 * Le résumé de toute la maison, et les entités demandées.
 * @param {any[]} states
 * @param {string[]} wanted
 */
export function mapHome(states, wanted = []) {
	const list = Array.isArray(states) ? states.filter((s) => typeof s?.entity_id === 'string') : [];
	const domainOf = (/** @type {any} */ s) => s.entity_id.split('.')[0];
	const nameOf = (/** @type {any} */ s) => String(s.attributes?.friendly_name ?? s.entity_id);
	/** @param {(s: any) => boolean} test */
	const line = (test) => {
		const hits = list.filter(test);
		return { count: hits.length, names: hits.slice(0, NAMES).map(nameOf) };
	};
	const binary = (/** @type {Set<string>} */ kinds) => (/** @type {any} */ s) =>
		domainOf(s) === 'binary_sensor' && s.state === 'on' && kinds.has(s.attributes?.device_class);
	const people = list.filter((s) => domainOf(s) === 'person');
	const byId = new Map(list.map((s) => [s.entity_id, s]));
	return {
		summary: {
			lights: line((s) => domainOf(s) === 'light' && s.state === 'on'),
			open: line(binary(OPENINGS)),
			motion: line(binary(PRESENCE)),
			people: {
				...line((s) => domainOf(s) === 'person' && s.state === 'home'),
				total: people.length
			}
			// Pas les indisponibles : appareils débranchés et intégrations à moitié réglées, des dizaines chez
			// chacun. Seule une entité choisie qui le devient se signale, sur sa tuile.
		},
		entities: Object.fromEntries(
			wanted.slice(0, MAX_ENTITIES * 4).map((id) => {
				const state = byId.get(id);
				return [
					id,
					state
						? readEntity(state)
						: {
								id,
								name: id,
								domain: id.split('.')[0],
								active: null,
								value: null,
								unit: '',
								text: 'introuvable',
								target: null,
								missing: /** @type {true} */ (true)
							}
				];
			})
		)
	};
}

/**
 * @param {{ url: string, key: string }} config
 * @param {(url: string, options: { headers?: Record<string, string>, label?: string }) => Promise<any>} json
 * @param {() => string[]} wanted Relu à chaque fois : une entité ajoutée au YAML arrive sans redémarrage.
 * @param {() => Promise<any[]>} [fetchStates] Partage `/api/states` avec la carte Énergie.
 */
export function createHomeAssistant(config, json, wanted, fetchStates) {
	const headers = { Authorization: `Bearer ${config.key}` };
	/** @type {{ at: number, key: string, curves: Record<string, (number | null)[]> } | undefined} */
	let kept;
	return async () => {
		const states = fetchStates
			? await fetchStates()
			: await json(`${config.url}/api/states`, { headers, label: 'Home Assistant' });
		const home = mapHome(states, wanted());
		// Les courbes : les entités chiffrées seules, relues toutes les 5 minutes. Une histoire qui
		// ne répond pas laisse les tuiles sans courbe, jamais la carte en panne.
		const numeric = Object.values(home.entities)
			.filter((e) => e.value !== null && CURVED.has(e.domain))
			.map((e) => e.id)
			.slice(0, MAX_ENTITIES);
		const key = numeric.join(',');
		if (numeric.length && (!kept || kept.key !== key || Date.now() - kept.at > CURVE_TTL_MS)) {
			const now = Date.now();
			const start = new Date(now - CURVE_HOURS * 3600_000).toISOString();
			const url = `${config.url}/api/history/period/${encodeURIComponent(start)}?filter_entity_id=${numeric.join(',')}&minimal_response&no_attributes`;
			const history = await json(url, { headers, label: 'Home Assistant' }).catch(() => null);
			kept = { at: now, key, curves: history ? curvesOf(history, now) : (kept?.curves ?? {}) };
		}
		for (const id of numeric) {
			/** @type {Entity} */ (home.entities[id]).curve = kept?.curves[id] ?? null;
		}
		return home;
	};
}

/** Les domaines dont l'état est un nombre qui se trace. */
const CURVED = new Set(['sensor', 'number', 'input_number']);
export const CURVE_HOURS = 24;
/** Une demi-heure par point : 48 points sur 24 h, assez pour la forme d'une journée. */
export const CURVE_POINTS = 48;
const CURVE_TTL_MS = 5 * 60_000;

/**
 * L'historique de Home Assistant (`/api/history/period`, une liste de changements par entité) en
 * courbes régulières : à chaque point, la dernière valeur connue. Avant la première, rien.
 * @param {any[]} history
 * @param {number} now
 * @returns {Record<string, (number | null)[]>}
 */
export function curvesOf(history, now) {
	const step = (CURVE_HOURS * 3600_000) / CURVE_POINTS;
	const start = now - CURVE_HOURS * 3600_000;
	/** @type {Record<string, (number | null)[]>} */
	const curves = {};
	for (const changes of Array.isArray(history) ? history : []) {
		if (!Array.isArray(changes) || !changes.length) continue;
		// En réponse minimale, seul le premier changement porte l'identifiant.
		const id = changes[0]?.entity_id;
		if (typeof id !== 'string') continue;
		const points = changes
			.map((c) => ({ at: Date.parse(c.last_changed ?? c.last_updated), value: numberOf(c.state) }))
			.filter((c) => Number.isFinite(c.at))
			.sort((a, b) => a.at - b.at);
		let i = 0;
		/** @type {number | null} */
		let last = null;
		curves[id] = Array.from({ length: CURVE_POINTS }, (_, n) => {
			const end = start + (n + 1) * step;
			while (i < points.length && points[i].at <= end) last = points[i++].value;
			return last;
		});
	}
	return curves;
}

/**
 * Ce qu'une entité peut surveiller : `danger` (détecteur, critique d'office), `numeric` (seuils, en
 * `unit`), `on` (le mot de son état actif, pour « ouverte depuis plus de »). Tout vide : rien.
 * @param {{ domain: string, kind?: string, value: number | null, active: boolean | null, on?: string, unit: string }} entity
 */
export function watchOf(entity) {
	const danger =
		entity.domain === 'binary_sensor' && DANGERS[entity.kind ?? '']
			? t(DANGERS[entity.kind ?? ''])
			: '';
	return {
		danger,
		numeric: entity.value !== null,
		on: entity.active !== null && !danger ? (entity.on ?? t('actif')) : '',
		unit: entity.unit
	};
}

/**
 * Toutes les entités, pour le menu qui les choisit : identifiant, nom, domaine et ce qu'elle peut
 * surveiller (`watchOf`), rangées par domaine puis par nom. Demandée à l'ouverture du menu seulement.
 * @param {any[]} states
 * @returns {({ id: string, name: string, domain: string } & ReturnType<typeof watchOf>)[]}
 */
export function mapCatalog(states) {
	return (Array.isArray(states) ? states : [])
		.filter((s) => typeof s?.entity_id === 'string' && s.entity_id.includes('.'))
		.map((s) => {
			const entity = readEntity(s);
			return { id: entity.id, name: entity.name, domain: entity.domain, ...watchOf(entity) };
		})
		.sort((a, b) => a.domain.localeCompare(b.domain) || a.name.localeCompare(b.name, 'fr'));
}

/**
 * @param {{ url: string, key: string }} config
 * @param {(url: string, options: { headers?: Record<string, string>, label?: string }) => Promise<any>} json
 */
export const createHomeCatalog = (config, json) => async () =>
	mapCatalog(
		await json(`${config.url}/api/states`, {
			headers: { Authorization: `Bearer ${config.key}` },
			label: 'Home Assistant'
		})
	);

/**
 * Les entités des cartes Maison, avec leur nom et leurs seuils : la forme longue du YAML.
 * @param {any[]} widgets
 * @returns {{ entity: string, name?: string, alert?: EntityAlert | false }[]}
 */
export function entitySpecs(widgets) {
	/** @type {Map<string, { entity: string, name?: string, alert?: EntityAlert | false }>} */
	const specs = new Map();
	for (const widget of widgets) {
		if (!Array.isArray(widget?.options?.entities)) continue;
		for (const raw of widget.options.entities) {
			const spec = entityOf(raw);
			if (typeof spec?.entity !== 'string') continue;
			const before = specs.get(spec.entity);
			specs.set(spec.entity, { ...spec, alert: before?.alert ?? spec.alert });
		}
	}
	return [...specs.values()];
}

/** @param {number} value */
const short = (value) => String(Math.round(value * 10) / 10).replace('.', ',');

/**
 * Les alertes de la maison, sur les entités choisies seulement. D'elles-mêmes : un détecteur de fumée, de
 * gaz, de monoxyde ou de fuite qui se déclenche, critique. Par seuil, dans le YAML (`alert:`) : au-dessus,
 * en dessous, ou ouvert depuis plus de N minutes ; orange par défaut.
 * @param {{ entities?: Record<string, Entity> } | undefined} home
 * @param {{ entity: string, name?: string, alert?: EntityAlert | false }[]} specs
 * @param {number} [now]
 * @returns {{ id: string, title: string, meta: string, severity: 'critical' | 'warning' | 'info' }[]}
 */
export function homeAlerts(home, specs, now = Date.now()) {
	/** @type {{ id: string, title: string, meta: string, severity: 'critical' | 'warning' | 'info' }[]} */
	const alerts = [];
	for (const spec of specs) {
		const entity = home?.entities?.[spec.entity];
		if (!entity || entity.missing) continue;
		// `alert: false` : aucune alerte, pas même celle d'un détecteur de danger.
		if (spec.alert === false) continue;
		const name = spec.name ?? entity.name;
		const rule = spec.alert ?? {};
		const severity = rule.severity ?? 'warning';
		const danger =
			entity.domain === 'binary_sensor' && DANGERS[entity.kind ?? '']
				? t(DANGERS[entity.kind ?? ''])
				: '';
		if (danger && entity.active) {
			alerts.push({
				id: `home:${entity.id}`,
				title: t('{name} : {message}', { name, message: danger }),
				meta: entity.id,
				severity: 'critical'
			});
			continue;
		}
		const value = entity.value;
		if (value !== null && rule.above !== undefined && value > rule.above) {
			alerts.push({
				id: `home:${entity.id}`,
				title: t('alert.home.above', {
					reading: t('{name} : {message}', {
						name,
						message: `${short(value)} ${entity.unit}`.trim()
					}),
					limit: short(rule.above)
				}),
				meta: entity.id,
				severity
			});
		} else if (value !== null && rule.below !== undefined && value < rule.below) {
			alerts.push({
				id: `home:${entity.id}`,
				title: t('alert.home.below', {
					reading: t('{name} : {message}', {
						name,
						message: `${short(value)} ${entity.unit}`.trim()
					}),
					limit: short(rule.below)
				}),
				meta: entity.id,
				severity
			});
		}
		if (rule.open !== undefined && entity.active && entity.since) {
			const minutes = Math.floor((now - entity.since) / 60_000);
			if (minutes >= rule.open) {
				alerts.push({
					id: `home:${entity.id}:open`,
					title: t('alert.home.open', {
						name,
						state: entity.text,
						elapsed:
							minutes >= 120
								? t('time.h', { n: Math.floor(minutes / 60) })
								: t('time.min', { n: minutes })
					}),
					meta: entity.id,
					severity
				});
			}
		}
	}
	return alerts;
}
