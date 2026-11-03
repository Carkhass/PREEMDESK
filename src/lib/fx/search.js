/**
 * Texte comparable : sans casse ni accents.
 * @param {string | null | undefined} text
 */
export function normalize(text) {
	return (text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr').trim();
}

const CLASSES = ['search-hit', 'search-miss', 'search-partial'];

/**
 * Atténue tout ce qui ne mentionne pas la recherche. Dans une carte découpée en éléments
 * (`data-search`), seuls ceux qui ne correspondent pas s'estompent ; une carte qui
 * correspond par son titre, ou qui n'a pas d'éléments, reste ou s'estompe d'un bloc.
 * @param {HTMLElement} root
 * @param {string} query
 * @returns {number} nombre de résultats
 */
export function applySearch(root, query) {
	const needle = normalize(query);
	for (const element of root.querySelectorAll('.search-hit, .search-miss, .search-partial')) {
		element.classList.remove(...CLASSES);
	}
	if (!needle) return 0;

	/** @param {Element | null} element */
	const hits = (element) => normalize(element?.textContent).includes(needle);
	let count = 0;

	for (const panel of root.querySelectorAll('section')) {
		const items = panel.querySelectorAll('[data-search]');
		if (!items.length || hits(panel.querySelector('h2'))) {
			const hit = hits(panel);
			panel.classList.add(hit ? 'search-hit' : 'search-miss');
			if (hit) count += 1;
			continue;
		}
		let found = 0;
		for (const item of items) {
			const hit = hits(item);
			item.classList.add(hit ? 'search-hit' : 'search-miss');
			if (hit) found += 1;
		}
		panel.classList.add(found ? 'search-partial' : 'search-miss');
		count += found;
	}
	root.querySelector('footer')?.classList.add('search-miss');
	return count;
}
