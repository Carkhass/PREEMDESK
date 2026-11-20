/**
 * Ce qu'une carte peut masquer, depuis sa roue crantée : la clé écrite dans `options.hide`, et son nom
 * dans le menu. Le serveur refuse toute autre clé. Les alertes d'une carte (batterie à remplacer,
 * surcharge…) ne se masquent pas.
 * @type {Record<string, [key: string, label: string][]>}
 */
export const CARD_FIELDS = {
	node: [
		['spec', 'caractéristiques de la machine'],
		['metrics', 'températures, swap, disques'],
		['foot', 'réseau et charge']
	],
	ups: [
		['model', 'modèle'],
		['battery', 'batterie dessinée'],
		['readout', 'conso, tensions, température'],
		['trend', 'courbe de conso']
	],
	router: [
		['rates', 'débits'],
		['devices', 'appareils connectés'],
		['wifi', 'Wi-Fi'],
		['box', 'modèle, température, allumée depuis']
	]
};

/**
 * Les clés masquées d'une carte, celles qu'elle connaît seulement.
 * @param {string} type
 * @param {unknown} hide `options.hide`, tel que lu dans le YAML.
 */
export function hiddenOf(type, hide) {
	const known = new Set((CARD_FIELDS[type] ?? []).map(([key]) => key));
	return new Set(Array.isArray(hide) ? hide.filter((key) => known.has(key)) : []);
}
