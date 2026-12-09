import { formatRate } from '#lib/format.js';
import { t } from '#lib/i18n/t.js';

/**
 * Vue d'ensemble : tous les sujets dans une seule carte. Deux règles pour qu'elle se lise de gauche
 * à droite :
 * - Internet est aux deux bouts : ce qui en vient part de la gauche, ce qui y va arrive à droite.
 *   Sans ça, le VPN (Internet → Docker → tunnel → Internet) forme une boucle qui traverse tout ;
 * - deux liens opposés de même nature ne font qu'un trait, avec les deux débits.
 * Les autres vues n'ont qu'un sujet : elles gardent leurs liens tels quels.
 *
 * @typedef {{ id: string, kind: string, sub?: string, [key: string]: any }} OverviewNode
 * @typedef {{ from: string, to: string, kind: string, rate?: number | null, text?: string, views?: string[], down?: boolean, forward?: number | null, back?: number | null }} OverviewLink
 */

/** Sépare le nœud d'arrivée de son double, sans risque de collision avec un identifiant du YAML. */
const OUT_SUFFIX = '|sortie';

/**
 * La machine derrière un identifiant de cette vue : son double d'arrivée désigne la même.
 * @param {string} id
 */
export const baseNodeId = (id) => (id.endsWith(OUT_SUFFIX) ? id.slice(0, -OUT_SUFFIX.length) : id);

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
	const internet = new Set(nodes.filter((node) => node.kind === 'internet').map((node) => node.id));
	const merged = mergeOpposite(links).map((link) =>
		internet.has(link.to) ? { ...link, to: `${link.to}${OUT_SUFFIX}` } : link
	);

	/** @param {string} id */
	const isUsed = (id) => merged.some((link) => link.from === id || link.to === id);
	const placed = nodes.flatMap((node) => {
		if (!internet.has(node.id)) return [node];
		const out = `${node.id}${OUT_SUFFIX}`;
		if (!isUsed(out)) return [node];
		// Les deux bouts se distinguent seulement s'ils sont tous les deux là.
		const both = isUsed(node.id);
		return [
			...(both ? [{ ...node, sub: t('entrée') }] : []),
			{ ...node, id: out, sub: both ? t('sortie') : node.sub }
		];
	});

	// Le débit d'un tunnel se lit sur son bloc : sur le trait, il ne tient pas entre deux colonnes.
	const withRates = placed.map((node) => {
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
