/**
 * Les invités de plusieurs hyperviseurs dans une seule carte : chacun garde son hôte et l'adresse de son
 * interface. Une source injoignable est nommée (`offline`), les autres restent affichées ; toutes
 * injoignables, la carte passe hors ligne.
 * @param {PromiseSettledResult<any>[]} results Un relevé par source, dans l'ordre de `names`.
 * @param {string[]} names
 */
export function mergeGuests(results, names) {
	const read = results.flatMap((result, i) =>
		result.status === 'fulfilled' && result.value ? [{ name: names[i], data: result.value }] : []
	);
	if (!read.length) {
		const failed = results.find((result) => result.status === 'rejected');
		throw failed?.status === 'rejected' ? failed.reason : new Error('aucune source joignable');
	}
	return {
		source: names.join(' + '),
		href: read[0].data.href,
		hosts: read.map(({ name }) => name),
		offline: names.filter((_, i) => !read.some(({ name }) => name === names[i])),
		guests: read.flatMap(({ name, data }) =>
			(data.guests ?? []).map((/** @type {any} */ guest) => ({
				...guest,
				host: name,
				href: data.href
			}))
		)
	};
}

/** Les cartes qui réunissent plusieurs sources (`merge`, instances.js), et comment. */
export const MERGERS = /** @type {Record<string, typeof mergeGuests>} */ ({ guests: mergeGuests });
