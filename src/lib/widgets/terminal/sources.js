/** Sources du journal qu'on peut afficher ou masquer. */
export const SOURCES = [
	{ id: 'ping', label: 'Services' },
	{ id: 'frigate', label: 'Détections Frigate' },
	{ id: 'plex', label: 'Flux Plex' },
	{ id: 'qbittorrent', label: 'qBittorrent' },
	{ id: 'portainer', label: 'Conteneurs' },
	{ id: 'docker', label: 'Conteneurs (Docker)' },
	{ id: 'réseau', label: 'Réseau' },
	{ id: 'dns', label: 'Filtrage DNS' },
	{ id: 'terminal', label: 'Sessions du terminal' },
	{ id: 'système', label: 'Nœud et système' }
];

const KNOWN = new Set(SOURCES.map((source) => source.id));

/**
 * Source d'une ligne, d'après son préfixe `[source]`. Le préfixe du nœud porte son nom.
 * @param {string} text
 */
export function lineSource(text) {
	const prefix = /^\[([^\]]+)\]/.exec(text)?.[1];
	return prefix && KNOWN.has(prefix) ? prefix : 'système';
}

/**
 * @template {{ text: string }} T
 * @param {T[]} lines
 * @param {string} hidden Sources masquées, séparées par des virgules.
 */
export function visibleLines(lines, hidden) {
	// « adguard » : le nom d'avant de la source « dns », gardé pour les configs qui le masquaient.
	const masked = new Set(
		hidden
			.split(',')
			.filter(Boolean)
			.map((id) => (id === 'adguard' ? 'dns' : id))
	);
	return lines.filter((line) => !masked.has(lineSource(line.text)));
}
