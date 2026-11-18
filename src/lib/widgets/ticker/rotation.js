/**
 * L'ordre du bandeau : les infos à la suite, et toutes les `every` infos une phrase maison, tirée au hasard sans
 * en répéter une avant d'avoir fait le tour de son fichier. Sans infos, les phrases seules, à tour de rôle. Une phrase
 * qui commence par une étiquette, `[SYS//NET] texte`, la prend pour nom à la place de celui du fichier.
 *
 * @typedef {{ source: string, title: string, href: string | null }} Entry
 * @typedef {{ source: string, every: number, lines: string[] }} Phrases
 * @typedef {{ index: number, turn: number, counts: number[], decks: number[][] }} Rotation
 */

/**
 * `[SYS//NET] Tentative d'intrusion…` : l'étiquette devient le nom, le reste le texte.
 * @param {string} line
 * @param {string} fallback Le nom du fichier.
 */
export function labelled(line, fallback) {
	const match = line.match(/^\[([^\]]{1,30})\]\s*(\S.*)$/);
	return match ? { source: match[1].trim(), title: match[2] } : { source: fallback, title: line };
}

/** @returns {Rotation} */
export const startRotation = () => ({ index: -1, turn: 0, counts: [], decks: [] });

/**
 * L'entrée suivante ; `rotation` avance en place.
 * @param {Rotation} rotation
 * @param {Entry[]} items
 * @param {Phrases[]} phrases
 * @param {() => number} [random]
 * @returns {Entry | null}
 */
export function nextEntry(rotation, items, phrases, random = Math.random) {
	/** @param {number} p */
	const phraseOf = (p) => {
		const { source, lines } = phrases[p];
		let deck = rotation.decks[p];
		// Un fichier qui a changé de longueur : le tour repart de zéro.
		if (!deck?.length || deck.some((i) => i >= lines.length)) {
			deck = lines.map((_, i) => i);
			for (let i = deck.length - 1; i > 0; i--) {
				const j = Math.floor(random() * (i + 1));
				[deck[i], deck[j]] = [deck[j], deck[i]];
			}
		}
		const line = /** @type {number} */ (deck.pop());
		rotation.decks[p] = deck;
		rotation.counts[p] = 0;
		return { ...labelled(lines[line], source), href: null };
	};

	if (!items.length) {
		if (!phrases.length) return null;
		return phraseOf(rotation.turn++ % phrases.length);
	}
	const due = phrases.findIndex((feed, p) => (rotation.counts[p] ?? 0) >= feed.every);
	if (due >= 0) return phraseOf(due);
	rotation.index = (rotation.index + 1) % items.length;
	phrases.forEach((_, p) => (rotation.counts[p] = (rotation.counts[p] ?? 0) + 1));
	return items[rotation.index];
}
