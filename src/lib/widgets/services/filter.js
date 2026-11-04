/**
 * @param {any[]} services
 * @param {{ group?: string | null, query?: string }} filter
 * @returns {any[]}
 */
export function filterServices(services, { group = null, query = '' }) {
	const needle = query.trim().toLocaleLowerCase('fr');
	return services.filter(
		(service) =>
			(!group || service.group === group) &&
			(!needle ||
				service.name.toLocaleLowerCase('fr').includes(needle) ||
				service.meta.toLocaleLowerCase('fr').includes(needle))
	);
}

/**
 * Range les services selon une liste de noms. Ceux qu'elle ne cite pas, ajoutés depuis au fichier,
 * viennent après dans l'ordre du fichier ; un nom qui n'existe plus est ignoré.
 * @param {any[]} services
 * @param {string[]} order
 * @returns {any[]}
 */
export function orderServices(services, order) {
	const rank = new Map(order.map((name, i) => [name, i]));
	/** @param {any} service */
	const rankOf = (service) => rank.get(service.name) ?? order.length;
	return [...services].sort((a, b) => rankOf(a) - rankOf(b));
}

/**
 * Déplace un nom à un rang donné, les autres se décalent. Un rang hors de la liste est ramené au bord.
 * @param {string[]} names
 * @param {string} name
 * @param {number} index
 * @returns {string[]}
 */
export function moveName(names, name, index) {
	if (!names.includes(name)) return names;
	const rest = names.filter((other) => other !== name);
	const to = Math.max(0, Math.min(index, rest.length));
	return [...rest.slice(0, to), name, ...rest.slice(to)];
}

/** Rang d'affichage selon l'état : ce qui demande une action passe devant. */
const STATE_RANK = { off: 0, warn: 1 };

/**
 * `status` : hors ligne, puis en alerte, puis le reste ; `name` : alphabétique ;
 * `config` : l'ordre du fichier ; `custom` : l'ordre choisi à la main. À rang égal, l'ordre du
 * fichier est conservé.
 * @param {any[]} services
 * @param {string} [mode]
 * @param {string[]} [order] L'ordre `custom`.
 * @returns {any[]}
 */
export function sortServices(services, mode = 'status', order = []) {
	if (mode === 'custom') return orderServices(services, order);
	if (mode === 'name') {
		return [...services].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
	}
	if (mode !== 'status') return services;
	/** @param {any} service */
	const rank = (service) => STATE_RANK[/** @type {'off' | 'warn'} */ (service.state)] ?? 2;
	return [...services].sort((a, b) => rank(a) - rank(b));
}
