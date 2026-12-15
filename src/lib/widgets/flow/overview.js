import { formatRate } from '#lib/format.js';

/**
 * Vue d'ensemble : tous les sujets dans une seule carte. Deux liens opposés de même nature n'y font
 * qu'un trait, avec les deux débits ; ses colonnes fixes (`overviewLayout`) remettent chaque trait de
 * gauche à droite. Les autres vues n'ont qu'un sujet : elles gardent leurs liens tels quels.
 *
 * @typedef {{ id: string, kind: string, sub?: string, [key: string]: any }} OverviewNode
 * @typedef {{ from: string, to: string, kind: string, rate?: number | null, text?: string, views?: string[], down?: boolean, forward?: number | null, back?: number | null }} OverviewLink
 */

/** @param {number | null | undefined} rate */
const shown = (rate) => (rate == null ? '—' : formatRate(rate));

/**
 * Réunit les liens opposés. Le trait garde le sens de ce qui sort ; ce qui entre devient son retour.
 * @param {OverviewLink[]} links
 * @returns {OverviewLink[]}
 */
function mergeOpposite(links) {
	/** @param {OverviewLink} link */
	const isIncoming = (link) => link.views?.includes('entrant') ?? false;
	/** @type {Set<OverviewLink>} */
	const absorbed = new Set();
	/** @type {OverviewLink[]} */
	const merged = [];
	for (const link of links) {
		if (absorbed.has(link)) continue;
		const opposite = links.find(
			(other) =>
				!absorbed.has(other) &&
				other !== link &&
				other.from === link.to &&
				other.to === link.from &&
				other.kind === link.kind
		);
		if (!opposite) {
			merged.push(link);
			continue;
		}
		absorbed.add(link);
		absorbed.add(opposite);
		const [out, back] = isIncoming(link) ? [opposite, link] : [link, opposite];
		const rates = [out.rate, back.rate].filter((rate) => rate != null);
		merged.push({
			...out,
			rate: rates.length ? Math.max(...rates) : null,
			forward: out.rate ?? null,
			back: back.rate ?? null,
			down: out.down || back.down,
			text: rates.length ? `↓${shown(back.rate)} ↑${shown(out.rate)}` : (out.text ?? '')
		});
	}
	return merged;
}

/**
 * @param {OverviewNode[]} nodes
 * @param {OverviewLink[]} links Tous les liens du graphe.
 * @returns {{ nodes: OverviewNode[], links: OverviewLink[] }}
 */
export function overview(nodes, links) {
	const merged = mergeOpposite(links);

	// Le débit d'un tunnel se lit sur son bloc : sur le trait, il ne tient pas entre deux colonnes.
	const withRates = nodes.map((node) => {
		const link =
			node.kind === 'vpn' &&
			merged.find(
				(item) =>
					(item.from === node.id || item.to === node.id) &&
					(item.forward != null || item.back != null)
			);
		// Le trafic total d'un invité n'est pas celui d'un lien : il reste en infobulle.
		const detail = [node.sub, node.total].filter(Boolean).join(' · ');
		return link
			? { ...node, total: '', detail, sub: `↓${shown(link.back)} ↑${shown(link.forward)}` }
			: { ...node, total: '', detail };
	});
	const onBlock = new Set(withRates.filter((node) => node.kind === 'vpn').map((node) => node.id));
	return {
		nodes: withRates,
		links: merged.map((link) =>
			link.forward !== undefined &&
			link.rate != null &&
			(onBlock.has(link.from) || onBlock.has(link.to))
				? { ...link, hint: link.text, text: '' }
				: link
		)
	};
}

/**
 * Ce que dit l'infobulle d'un trait mesuré, le seul à en avoir une.
 * @param {{ text?: string, hint?: string }} link
 * @param {string} kindName
 */
export function linkTip({ text, hint }, kindName) {
	return [kindName, hint || text].filter(Boolean).join(' · ');
}

/**
 * Ce qu'il reste à voir quand on survole un bloc : lui, ses liens et ce qu'ils touchent.
 * @param {string | null} focus
 * @param {{ from: string, to: string }[]} links
 * @returns {Set<string> | null} Les nœuds allumés, ou rien si aucun bloc n'est visé.
 */
export function litNodes(focus, links) {
	if (!focus) return null;
	const lit = new Set([focus]);
	for (const { from, to } of links) {
		if (from === focus) lit.add(to);
		if (to === focus) lit.add(from);
	}
	return lit;
}
