import { getConfig } from '#lib/config/load.server.js';
import { request } from './http.server.js';
import { createPing } from './http-ping.js';
import { fetchMockWidgets } from './mock.js';
import { createProxmox } from './proxmox.js';
import { createSensors } from './sensors.js';

/** Secondes entre deux rafraîchissements, sauf `refresh` dans la config. */
const DEFAULT_REFRESH = { node: 5, guests: 10, services: 30, storage: 60, traffic: 60 };

/**
 * Sources réelles configurées, reconstruites quand la config change.
 * @type {{ revision: number, sources: Record<string, () => Promise<any>>, cache: Map<string, { at: number, value: Promise<any> }> } | undefined}
 */
let current;

function sources() {
	const { config, revision } = getConfig();
	if (current?.revision === revision) return current;

	/** @type {Record<string, () => Promise<any>>} */
	const found = {};
	const proxmox = config.providers?.proxmox;
	if (proxmox) {
		const sensors = config.providers.sensors;
		const client = createProxmox(
			proxmox,
			request,
			sensors ? createSensors(sensors.url, request) : undefined
		);
		found.node = client.node;
		found.guests = client.guests;
		found.storage = client.storage;
		found.traffic = client.traffic;
	}
	if (config.services?.length) found.services = createPing(config.services, request);

	current = { revision, sources: found, cache: new Map() };
	return current;
}

/**
 * Intervalle de chaque widget à source réelle, envoyé au navigateur.
 * @returns {Record<string, number>}
 */
export function refreshIntervals() {
	const { config } = getConfig();
	/** @type {Record<string, number>} */
	const intervals = {};
	for (const type of Object.keys(sources().sources)) {
		const slot = config.layouts.desktop.widgets.find((/** @type {any} */ w) => w.type === type);
		intervals[type] = slot?.refresh ?? /** @type {any} */ (DEFAULT_REFRESH)[type];
	}
	return intervals;
}

/**
 * Données prêtes à afficher d'un widget, sans jamais de clé d'API. Une source en panne donne
 * un état `down` ; un widget sans source réelle reste sur les données factices.
 * @param {string} type
 * @param {Set<string>} [offline] Sources simulées en panne (`?offline=`).
 * @returns {Promise<{ data: any, status: 'ok' | 'down', source: 'live' | 'mock' }>}
 */
export async function fetchWidget(type, offline = new Set()) {
	const state = sources();
	const source = state.sources[type];
	if (!source) return /** @type {any} */ (fetchMockWidgets([type], offline)[type]);
	if (offline.has(type)) return { data: null, status: 'down', source: 'live' };

	const ttl = (refreshIntervals()[type] * 1000) / 2;
	let entry = state.cache.get(type);
	if (!entry || Date.now() - entry.at >= ttl) {
		entry = {
			at: Date.now(),
			value: source().then(
				(data) => ({ data, status: 'ok', source: 'live' }),
				(error) => {
					console.error(`[preemdesk] ${type} : ${error.message}`);
					return { data: null, status: 'down', source: 'live' };
				}
			)
		};
		state.cache.set(type, entry);
	}
	return entry.value;
}

/**
 * @param {string[]} types
 * @param {Set<string>} [offline]
 */
export async function fetchWidgets(types, offline) {
	const unique = [...new Set(types)];
	const results = await Promise.all(unique.map((type) => fetchWidget(type, offline)));
	return Object.fromEntries(unique.map((type, i) => [type, results[i]]));
}
