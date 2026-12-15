import { beatsPerMinute } from './node/views.js';

/**
 * Le biomoniteur de la vue en étiquettes (POULS) : un tracé par machine qui a un CPU, celui de ce qui est
 * tombé en plus, et les signes vitaux du bandeau replié. Chaque signe lit une mesure déjà relevée ; sans
 * elle, il se tait.
 * `down` : tracé plat ; `warn` : battement irrégulier ; `quiet` : pas de relevé, ni vie ni panne.
 * @typedef {{ name: string, bpm: number | null, state: 'ok' | 'warn' | 'down' | 'quiet' }} Lead
 * @typedef {{ names: string[], cpu: unknown, level: 'ok' | 'warn' | 'down' | 'loading' }} Machine
 *   `names` : les noms de la machine, celui qu'on affiche en tête.
 */

/** Au plus tant de tracés : le plus mal en point d'abord. */
export const MAX_LEADS = 6;

const compact = (/** @type {string} */ text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const RANK = { down: 0, warn: 1, ok: 2, quiet: 3 };
const LEVEL = { down: 0, warn: 1, ok: 2, loading: 3 };

/** @param {Machine} machine @param {boolean} strained Porte ce qui est tombé. @returns {Lead} */
function leadOf({ names, cpu, level }, strained) {
	const name = names[0].toUpperCase();
	if (level === 'down') return { name, bpm: null, state: 'down' };
	if (typeof cpu !== 'number' || !Number.isFinite(cpu)) return { name, bpm: null, state: 'quiet' };
	return {
		name,
		bpm: Math.round(beatsPerMinute(cpu / 100)),
		state: strained || level === 'warn' ? 'warn' : 'ok'
	};
}

/**
 * Les tracés : ce qui est tombé d'abord (une machine, ou un tracé ajouté pour un service), puis ce qui souffre,
 * puis le rythme.
 * @param {Machine[]} cards Une par carte Hyperviseur.
 * @param {string[]} [fallen] Les noms de ce qui est tombé.
 * @param {string[]} [carriers] Les machines qui portent ce qui est tombé.
 * @returns {{ leads: Lead[], more: number }} `more` : les tracés qui n'ont pas trouvé de place.
 */
export function leadsOf(cards, fallen = [], carriers = []) {
	// Une machine lue par deux cartes (son Proxmox et son Glances) : un seul tracé, sous tous ses noms, au pire des deux.
	/** @type {Map<string, Machine>} */
	const byName = new Map();
	for (const card of cards) {
		const id = compact(card.names[0]);
		const seen = byName.get(id);
		byName.set(
			id,
			seen
				? {
						names: [...seen.names, ...card.names],
						cpu: typeof seen.cpu === 'number' ? seen.cpu : card.cpu,
						level: LEVEL[card.level] < LEVEL[seen.level] ? card.level : seen.level
					}
				: card
		);
	}
	const machines = [...byName.values()];
	const down = new Set(fallen.map(compact));
	const carrying = new Set(carriers.map(compact));
	/** @param {Machine} machine @param {Set<string>} set */
	const among = ({ names }, set) => names.some((name) => set.has(compact(name)));
	const known = new Set(machines.flatMap(({ names }) => names.map(compact)));
	/** @type {Lead[]} */
	const extra = [...new Map(fallen.map((name) => [compact(name), name]))]
		.filter(([id]) => !known.has(id))
		.map(([, name]) => ({ name: name.toUpperCase(), bpm: null, state: 'down' }));
	const all = [
		...extra,
		...machines.map((machine) =>
			leadOf(
				among(machine, down) ? { ...machine, level: 'down' } : machine,
				among(machine, carrying)
			)
		)
	];
	/** @param {Lead} a @param {Lead} b */
	const worse = (a, b) => RANK[a.state] - RANK[b.state];
	// Les retenus : les plus mal en point, puis les plus chargés. Affichés dans l'ordre des machines : deux
	// rythmes qui se croisent ne les font pas permuter (le tracé repartirait de zéro).
	const kept = new Set(
		[...all].sort((a, b) => worse(a, b) || (b.bpm ?? 0) - (a.bpm ?? 0)).slice(0, MAX_LEADS)
	);
	return {
		leads: all.filter((lead) => kept.has(lead)).sort(worse),
		more: Math.max(0, all.length - MAX_LEADS)
	};
}

/**
 * Le tracé du bandeau replié : la machine la plus chargée, plat si quelque chose est tombé.
 * @param {Lead[]} leads
 * @param {string} worst L'état de la vue (`ok`, `warn`, `down`).
 * @returns {Lead}
 */
export function pulseOf(leads, worst) {
	if (worst === 'down') return { name: '', bpm: null, state: 'down' };
	const rates = leads.flatMap(({ bpm }) => (bpm === null ? [] : [bpm]));
	return {
		name: '',
		bpm: rates.length ? Math.max(...rates) : null,
		state: worst === 'warn' ? 'warn' : 'ok'
	};
}

/**
 * La mesure la plus chaude : températures des cartes Hyperviseur (« 54 °C »), disques des cartes Stockage.
 * @param {any[]} nodes Les données des cartes Hyperviseur.
 * @param {any[]} storages Les données des cartes Stockage.
 * @returns {{ value: number, warn: boolean } | null}
 */
export function hottest(nodes, storages) {
	/** @type {{ value: number, warn: boolean }[]} */
	const all = [];
	for (const metric of nodes.flatMap((data) => data?.metrics ?? [])) {
		const value = Number(
			/^(-?\d+(?:[.,]\d+)?)\s*°/.exec(String(metric.value))?.[1].replace(',', '.')
		);
		if (Number.isFinite(value)) all.push({ value: Math.round(value), warn: !!metric.warn });
	}
	for (const disk of storages.flatMap((data) => data?.disks ?? [])) {
		if (typeof disk.temp === 'number' && Number.isFinite(disk.temp))
			all.push({ value: Math.round(disk.temp), warn: false });
	}
	return all.sort((a, b) => b.value - a.value)[0] ?? null;
}
