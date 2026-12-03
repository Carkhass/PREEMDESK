/**
 * L'ordre des desks à l'écran. Une vue en étiquettes (POULS) n'est pas un desk comme les autres : elle
 * résume tous les desks, se tient à part, en tête, sous le numéro 0, et c'est elle qui s'ouvre à
 * l'arrivée. Dans le YAML, rien ne change : c'est un desk de `layouts.desks` qui porte `labels:`.
 */

/** @param {Record<string, any>} desk */
const isLabels = (desk) => !!desk?.labels;

/**
 * Les index des desks dans l'ordre de l'en-tête : les vues en étiquettes d'abord, puis les autres.
 * @param {Record<string, any>[]} desks
 * @returns {number[]}
 */
export function deskOrder(desks) {
	const indexes = desks.map((_, i) => i);
	return [
		...indexes.filter((i) => isLabels(desks[i])),
		...indexes.filter((i) => !isLabels(desks[i]))
	];
}

/**
 * Le desk qui s'ouvre sans `?desk=` : la première vue en étiquettes, sinon le premier desk.
 * @param {Record<string, any>[]} desks
 */
export function landingDesk(desks) {
	return deskOrder(desks)[0] ?? 0;
}

/**
 * Le numéro affiché de chaque desk, par index : 0 pour la vue en étiquettes (les suivantes, s'il y en
 * a, n'ont pas de numéro), puis 1, 2… pour les autres, dans leur ordre.
 * @param {Record<string, any>[]} desks
 * @returns {(number | null)[]}
 */
export function deskNumbers(desks) {
	let next = 1;
	let zero = false;
	return desks.map((desk) => {
		if (!isLabels(desk)) return next++;
		if (zero) return null;
		zero = true;
		return 0;
	});
}
