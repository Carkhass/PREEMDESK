/**
 * Home Assistant, en lecture seule : `/api/states` donne l'état de toutes les entités d'un coup. Le serveur
 * en tire un résumé (lumières, ouvertures, mouvements, présences) et l'état des entités que
 * nomment les cartes ; le reste ne part pas au navigateur.
 *
 * @typedef {string | { entity: string, name?: string }} EntitySpec
 * @typedef {{ id: string, name: string, domain: string, active: boolean | null, value: number | null, unit: string, text: string, target: number | null, missing?: true }} Entity
 */

/** Ce qu'une carte nomme au plus : au-delà, ce n'est plus une carte mais un tableau de bord. */
export const MAX_ENTITIES = 40;
/** L'identifiant d'une entité : `domaine.objet`. */
export const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;

/** Les noms gardés par ligne du résumé, pour sa liste au clic. */
const NAMES = 100;

const OPENINGS = new Set(['door', 'window', 'garage_door', 'opening']);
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
		target: /** @type {number | null} */ (null)
	};
	if (raw === 'unavailable' || raw === 'unknown') return { ...base, text: 'indisponible' };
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
				? ['ouverte', 'fermée']
				: PRESENCE.has(kind)
					? ['détecté', 'rien']
					: kind === 'moisture'
						? ['fuite', 'sec']
						: kind === 'smoke' || kind === 'gas'
							? ['alarme', 'normal']
							: ['actif', 'inactif'];
			return { ...base, active: on, text: on ? yes : no };
		}
		case 'light':
		case 'switch':
		case 'fan':
		case 'input_boolean':
			return { ...base, active: on, text: on ? 'allumé' : 'éteint' };
		case 'lock':
			return {
				...base,
				active: raw !== 'locked',
				text: raw === 'locked' ? 'verrouillée' : 'ouverte'
			};
		case 'cover':
			return {
				...base,
				active: raw !== 'closed',
				text: raw === 'closed' ? 'fermé' : raw === 'open' ? 'ouvert' : raw
			};
		case 'person':
		case 'device_tracker':
			return {
				...base,
				active: raw === 'home',
				text: raw === 'home' ? 'présent' : raw === 'not_home' ? 'absent' : raw
			};
		case 'climate':
			return {
				...base,
				active: raw !== 'off',
				value: numberOf(attrs.current_temperature),
				target: numberOf(attrs.temperature),
				unit: '°',
				text: raw === 'off' ? 'arrêté' : raw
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
								missing: true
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
 */
export function createHomeAssistant(config, json, wanted) {
	return async () =>
		mapHome(
			await json(`${config.url}/api/states`, {
				headers: { Authorization: `Bearer ${config.key}` },
				label: 'Home Assistant'
			}),
			wanted()
		);
}

/**
 * Toutes les entités, pour le menu qui les choisit : identifiant, nom et domaine, rangées par domaine puis
 * par nom. Demandée à l'ouverture du menu seulement, jamais relevée.
 * @param {any[]} states
 * @returns {{ id: string, name: string, domain: string }[]}
 */
export function mapCatalog(states) {
	return (Array.isArray(states) ? states : [])
		.filter((s) => typeof s?.entity_id === 'string' && s.entity_id.includes('.'))
		.map((s) => ({
			id: s.entity_id,
			name: String(s.attributes?.friendly_name ?? s.entity_id),
			domain: s.entity_id.split('.')[0]
		}))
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
