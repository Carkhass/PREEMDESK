/** @param {unknown} text */
const compact = (text) =>
	String(text ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');

/**
 * La seule tuile d'une liste, sinon aucune : entre « qBit » et « qBittorrent VPN » pour
 * `qbittorrent`, c'est à `metric` de trancher, pas à l'ordre de la carte.
 * @param {any[]} tiles
 */
const onlyOne = (tiles) => (tiles.length === 1 ? tiles[0] : null);

/**
 * La tuile de Services d'une source : celle qui en lit une mesure (`metric: qbittorrent.torrents`),
 * sinon celle qui porte son nom (« Pi-hole » pour `pihole`), sinon la seule dont le nom contient le
 * sien ou y est contenu (« qBit »). Deux tuiles qui se ressemblent : aucune.
 * @param {any[] | undefined} services
 * @param {string} source
 * @returns {any | null}
 */
export function tileOf(services, source) {
	const list = services ?? [];
	const id = compact(source);
	return (
		list.find((service) => String(service.metric ?? '').startsWith(`${source}.`)) ??
		list.find((service) => compact(service.name) === id) ??
		onlyOne(
			list.filter((service) => {
				const name = compact(service.name);
				return name.length >= 4 && id.length >= 4 && (name.includes(id) || id.includes(name));
			})
		)
	);
}
