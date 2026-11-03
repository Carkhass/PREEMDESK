/**
 * Schémas du réseau : les liens viennent de la config, les invités et les états viennent des API.
 * Une source muette donne un état inconnu : le schéma n'affirme jamais une panne sans preuve.
 * @typedef {'up' | 'down' | 'unknown'} NodeState
 * @typedef {{
 *   services?: any[],
 *   checks?: any[],
 *   guests?: any[],
 *   node?: any,
 *   volumes?: any[],
 *   metrics?: Record<string, string | null>
 * }} TopologyState
 */

/**
 * @param {string | undefined} reference `service:Nom`, `check:Nom` ou `guest:ID`
 * @param {TopologyState} state
 * @returns {NodeState}
 */
export function stateOf(reference, state) {
	const separator = reference?.indexOf(':') ?? -1;
	if (!reference || separator < 0) return 'unknown';
	const kind = reference.slice(0, separator);
	const name = reference.slice(separator + 1);

	if (kind === 'service') {
		const service = state.services?.find((item) => item.name === name);
		if (!service || service.state === 'unknown') return 'unknown';
		return service.state === 'off' ? 'down' : 'up';
	}
	if (kind === 'check') {
		const check = state.checks?.find((item) => item.name === name);
		if (!check) return 'unknown';
		return check.ok ? 'up' : 'down';
	}
	if (kind === 'guest') {
		const guest = state.guests?.find((item) => item.id === name);
		if (!guest) return 'unknown';
		return guest.status === 'running' ? 'up' : 'down';
	}
	return 'unknown';
}

/**
 * @param {any} guest
 * @param {Record<string, string>} ips
 */
const guestView = (guest, ips) => ({
	id: guest.id,
	kind: guest.kind,
	name: guest.name,
	ip: ips[guest.id] ?? '',
	state: /** @type {NodeState} */ (guest.status === 'running' ? 'up' : 'down')
});

/**
 * Libellé complété de la mesure demandée en config, si la source la donne.
 * @param {string | undefined} text
 * @param {string | undefined} metric
 * @param {TopologyState} state
 */
function withMetric(text, metric, state) {
	const value = metric ? state.metrics?.[metric] : null;
	return [text, value].filter(Boolean).join(' · ');
}

/**
 * Flux entrants. Seuls les invités visés par un lien figurent au schéma, et un lien dont un bout
 * est tombé ne transporte plus rien.
 * @param {any} flow `topology.flow`
 * @param {Record<string, string>} [ips]
 * @param {TopologyState} [state]
 */
export function buildFlow(flow, ips = {}, state = {}) {
	const nodes = flow.nodes.map((/** @type {any} */ node) => ({
		id: node.id,
		col: node.col,
		row: node.row,
		tone: node.tone,
		name: node.name,
		label: withMetric(node.label, node.metric, state),
		state: stateOf(node.status, state)
	}));
	const targets = new Set(flow.links.map((/** @type {any} */ link) => link.to));
	const guests = (state.guests ?? [])
		.filter((guest) => targets.has(guest.id))
		.map((guest) => guestView(guest, ips));

	const states = new Map([...nodes, ...guests].map((item) => [item.id, item.state]));
	const links = flow.links
		.filter((/** @type {any} */ link) => states.has(link.from) && states.has(link.to))
		.map((/** @type {any} */ link, /** @type {number} */ i) => ({
			from: link.from,
			to: link.to,
			tone: link.tone ?? 'acc',
			dashed: link.dashed ?? false,
			down: states.get(link.from) === 'down' || states.get(link.to) === 'down',
			// Décalés pour que les paquets ne partent pas tous ensemble.
			duration: 1.4 + (i % 3) * 0.3,
			delay: (i * 0.4) % 2
		}));

	return { routes: flow.note ?? '', nodes, guests, links };
}

/**
 * @param {any} box
 * @param {TopologyState} state
 */
const boxView = (box, state) => ({
	label: box.label ?? '',
	name: box.name,
	meta: withMetric(box.meta, box.metric, state),
	state: stateOf(box.status, state)
});

/**
 * Vue d'ensemble : réseau, hôte et ses invités, stockage partagé.
 * @param {any} diagram `topology.diagram`
 * @param {{ ips?: Record<string, string>, subnet?: string }} [topology]
 * @param {TopologyState} [state]
 * @param {string} [hostName] Nom de l'hôte tant que l'API ne répond pas.
 */
export function buildDiagram(diagram, { ips = {}, subnet = '' } = {}, state = {}, hostName = '—') {
	const volume = state.volumes?.find((item) => item.name === diagram.nas.volume);
	return {
		subnet,
		wan: boxView(diagram.wan, state),
		router: boxView(diagram.router, state),
		host: {
			label: diagram.host?.label ?? '',
			name: state.node?.name ?? hostName,
			meta: state.node?.spec ?? ''
		},
		guests: (state.guests ?? []).map((guest) => guestView(guest, ips)),
		link: { top: diagram.link?.top ?? '', bottom: diagram.link?.bottom ?? '' },
		nas: {
			...boxView(diagram.nas, state),
			pct: volume?.pct ?? null,
			shares: [...(diagram.nas.shares ?? []), ...(volume ? [volume.value] : [])]
		}
	};
}
