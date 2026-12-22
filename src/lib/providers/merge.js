/**
 * Les relevés de plusieurs sources pour une seule carte. Une source injoignable est nommée (`offline`), les
 * autres restent affichées ; toutes injoignables, la carte passe hors ligne.
 * @param {PromiseSettledResult<any>[]} results Un relevé par source, dans l'ordre de `names`.
 * @param {string[]} names
 */
function gather(results, names) {
	const read = results.flatMap((result, i) =>
		result.status === 'fulfilled' && result.value ? [{ name: names[i], data: result.value }] : []
	);
	if (!read.length) {
		const failed = results.find((result) => result.status === 'rejected');
		throw failed?.status === 'rejected' ? failed.reason : new Error('aucune source joignable');
	}
	return {
		read,
		common: {
			source: names.join(' + '),
			hosts: read.map(({ name }) => name),
			offline: names.filter((_, i) => !read.some(({ name }) => name === names[i]))
		}
	};
}

/**
 * Les invités de plusieurs hyperviseurs dans une seule carte : chacun garde son hôte et l'adresse de son
 * interface.
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 */
export function mergeGuests(results, names) {
	const { read, common } = gather(results, names);
	return {
		...common,
		href: read[0].data.href,
		guests: read.flatMap(({ name, data }) =>
			(data.guests ?? []).map((/** @type {any} */ guest) => ({
				...guest,
				host: name,
				href: data.href
			}))
		)
	};
}

/**
 * Le stockage de plusieurs machines dans une seule carte : chaque volume et chaque disque garde son hôte, et
 * chaque hôte sa note (`notes`).
 * @param {PromiseSettledResult<any>[]} results
 * @param {string[]} names
 */
export function mergeStorage(results, names) {
	const { read, common } = gather(results, names);
	/** @param {'volumes' | 'disks'} field */
	const all = (field) =>
		read.flatMap(({ name, data }) =>
			(Array.isArray(data[field]) ? data[field] : []).map((/** @type {any} */ item) => ({
				...item,
				host: name
			}))
		);
	return {
		...common,
		notes: Object.fromEntries(read.map(({ name, data }) => [name, data.note ?? ''])),
		volumes: all('volumes'),
		disks: all('disks')
	};
}

/**
 * Les cartes qui réunissent plusieurs sources (`merge`, instances.js), et comment.
 * @type {Record<string, (results: PromiseSettledResult<any>[], names: string[]) => any>}
 */
export const MERGERS = { guests: mergeGuests, storage: mergeStorage };
