/** Rubrique de navigation → groupe de services ; `null` = tous les groupes. */
export const SECTIONS = [
	{ id: 'system', label: 'SYSTÈME', group: null },
	{ id: 'media', label: 'MÉDIAS', group: 'medias' },
	{ id: 'home', label: 'MAISON', group: 'maison' },
	{ id: 'network', label: 'RÉSEAU', group: 'infra' }
];

/**
 * @param {any[]} services
 * @param {{ section?: string, query?: string }} filter
 * @returns {any[]}
 */
export function filterServices(services, { section = 'system', query = '' }) {
	const group = SECTIONS.find((s) => s.id === section)?.group ?? null;
	const needle = query.trim().toLocaleLowerCase('fr');
	return services.filter(
		(service) =>
			(!group || service.group === group) &&
			(!needle ||
				service.name.toLocaleLowerCase('fr').includes(needle) ||
				service.meta.toLocaleLowerCase('fr').includes(needle))
	);
}

/** Rang d'affichage selon l'état : ce qui demande une action passe devant. */
const STATE_RANK = { off: 0, warn: 1 };

/**
 * `status` : hors ligne, puis en alerte, puis le reste ; `name` : alphabétique ;
 * `config` : l'ordre du fichier. À rang égal, l'ordre du fichier est conservé.
 * @param {any[]} services
 * @param {string} [mode]
 * @returns {any[]}
 */
export function sortServices(services, mode = 'status') {
	if (mode === 'name') {
		return [...services].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
	}
	if (mode !== 'status') return services;
	/** @param {any} service */
	const rank = (service) => STATE_RANK[/** @type {'off' | 'warn'} */ (service.state)] ?? 2;
	return [...services].sort((a, b) => rank(a) - rank(b));
}
