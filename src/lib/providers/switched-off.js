/**
 * Ce qui est éteint exprès (`topology.switchedOff`), au-delà de ce qu'on a nommé. Une tuile et une source à la même
 * adresse (`https://10.0.0.8:8006`) sont la même chose : l'une déclarée éteinte, l'autre l'est aussi. Un hôte Proxmox
 * déclaré éteint (`host` pour le premier, `pve-garage/host`) emporte les tuiles de sa machine.
 * shortcut: la machine se reconnaît au nom d'hôte écrit dans l'adresse, sans résoudre les noms de conteneur ; à passer
 * par places.js si un hôte éteint doit emporter des tuiles jointes sous un autre nom.
 * @param {string[]} ids
 * @param {{ name: string, kind: string, config?: { url?: unknown } }[]} sources Dans l'ordre du YAML.
 * @param {{ name: string, ping?: unknown, href?: unknown }[]} items Les tuiles, à plat.
 * @returns {{ sources: string[], tiles: Record<string, string>, ids: string[] }} `tiles` : chaque tuile éteinte et la
 *   source qui l'emporte (`''` : déclarée elle-même). `ids` : de quoi faire taire leurs alertes.
 */
export function switchedOff(ids, sources, items) {
	const off = new Set(ids);
	/** @param {unknown} url @param {'origin' | 'hostname'} part */
	const partOf = (url, part) => {
		try {
			const value = new URL(String(url))[part].toLowerCase();
			return value === 'null' ? '' : value;
		} catch {
			return '';
		}
	};
	/** @param {{ ping?: unknown, href?: unknown }} item */
	const urlOf = (item) => (typeof item.ping === 'string' ? item.ping : item.href);
	const declared = items.filter((item) => off.has(`service:${item.name}`) || off.has(item.name));
	const declaredOrigins = new Set(declared.map((item) => partOf(urlOf(item), 'origin')));
	const firstHost = sources.find((source) => source.kind === 'proxmox')?.name;
	/** Les machines éteintes, par nom d'hôte : la source qui les porte. @type {Map<string, string>} */
	const machines = new Map();
	/** Les sources éteintes, par adresse. @type {Map<string, string>} */
	const origins = new Map();
	const offSources = sources.filter(({ name, config }) => {
		const host = off.has(`${name}/host`) || (name === firstHost && off.has('host'));
		const origin = partOf(config?.url, 'origin');
		if (!host && !off.has(`source:${name}`) && !(origin && declaredOrigins.has(origin)))
			return false;
		if (host && partOf(config?.url, 'hostname'))
			machines.set(partOf(config?.url, 'hostname'), name);
		if (origin) origins.set(origin, name);
		return true;
	});
	/** @type {Record<string, string>} */
	const tiles = {};
	for (const item of items) {
		const by = declared.includes(item)
			? ''
			: (origins.get(partOf(urlOf(item), 'origin')) ??
				machines.get(partOf(urlOf(item), 'hostname')));
		if (by !== undefined) tiles[item.name] = by;
	}
	return {
		sources: offSources.map(({ name }) => name),
		tiles,
		ids: [
			...new Set([
				...Object.keys(tiles).map((name) => `service:${name}`),
				// Une alerte de source porte le nom de son service quand c'est la première de son genre.
				...offSources.flatMap(({ name, kind }) =>
					sources.find((source) => source.kind === kind)?.name === name
						? [`source:${name}`, `source:${kind}`]
						: [`source:${name}`]
				)
			])
		]
	};
}
