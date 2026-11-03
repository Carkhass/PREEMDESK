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
