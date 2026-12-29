/**
 * Quelles sources Proxmox sont des nœuds d'un même cluster : la règle de toutes les cartes et de l'assistant.
 * Chaque nœud rend les invités de tout le cluster ; un invité garde l'identité de la première source déclarée, même
 * en panne, d'après la dernière lecture réussie de chacune (`cluster.server.js`).
 *
 * @typedef {{ name: string, nodes: string[] }} ClusterIdentity `nodes` : `nom@adresse` de chaque nœud.
 * @typedef {{ source: string, node?: string, url?: string }} Declared Une source, dans l'ordre du YAML.
 * @typedef {{ first: string, members: Declared[], sure: boolean }} Cluster `first` : la source dont les invités
 * portent le nom ; `sure` : faux tant qu'une source jamais lue pourrait passer devant.
 */

/** Deux clusters peuvent porter le même nom : un nœud commun, adresse comprise, les départage. */
const same = (
	/** @type {ClusterIdentity} */ a,
	/** @type {ClusterIdentity | null | undefined} */ b
) => a.name === b?.name && a.nodes.some((node) => !node.endsWith('@') && b.nodes.includes(node));

/**
 * Le cluster d'une source ; `null` pour un hôte seul, que rien ne rapproche des autres.
 * @param {string} source
 * @param {Declared[]} declared
 * @param {(item: Declared) => ClusterIdentity | null | undefined} known Sa dernière identité lue : `null` hors
 * cluster, `undefined` jamais lue.
 * @returns {Cluster | null}
 */
export function findCluster(source, declared, known) {
	const own = declared.find((item) => item.source === source);
	if (!own || declared.length < 2) return null;
	const identity = known(own);
	if (identity === null) return null;
	if (!identity) return { first: source, members: [own], sure: false };
	/** @param {Declared} item Jamais lue, mais au nom d'un nœud de ce cluster. */
	const maybe = (item) =>
		known(item) === undefined && identity.nodes.some((node) => node.startsWith(`${item.node}@`));
	const members = declared.filter((item) => same(identity, known(item)) || maybe(item));
	return { first: members[0].source, members, sure: !maybe(members[0]) };
}

/**
 * Les invités de chaque source, rangés sous celle du nœud qui les porte si elle répond, sinon sous celle qui les
 * rend.
 * @template {{ source: string, cluster?: Cluster | null, guests?: any[] | null }} R
 * @param {R[]} reads Dans l'ordre du YAML.
 * @returns {ReturnType<typeof clusterGuests<R>>[]} Une liste par source, dans le même ordre.
 */
export function guestsByHost(reads) {
	const answered = new Set(reads.filter((read) => read.guests).map((read) => read.source));
	const once = clusterGuests(reads);
	return reads.map(({ source }) =>
		once.filter(({ read, home }) => (home && answered.has(home) ? home : read.source) === source)
	);
}

/**
 * Les invités de plusieurs sources, chacun une fois par cluster, dans la première qui répond.
 * @template {{ source: string, cluster?: Cluster | null, guests?: any[] | null }} R
 * @param {R[]} reads Dans l'ordre du YAML.
 * @returns {{ guest: any, read: R, first: string, home: string | undefined, sure: boolean }[]} `first` : la source
 * qui lui donne son identité ; `home` : celle du nœud qui le porte, si elle est déclarée.
 */
export function clusterGuests(reads) {
	/** @type {Set<string>} */
	const seen = new Set();
	return reads.flatMap((read) => {
		const { first = read.source, members = [], sure = true } = read.cluster ?? {};
		return (read.guests ?? []).flatMap((guest) => {
			const key = `${first}/${guest.id}`;
			if (read.cluster && seen.has(key)) return [];
			seen.add(key);
			const home = members.find((item) => item.node === guest.node)?.source;
			return [{ guest, read, first, home, sure }];
		});
	});
}
