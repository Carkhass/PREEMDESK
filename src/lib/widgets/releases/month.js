import { dayKey } from '#lib/format.js';

/**
 * Les jours d'un mois en semaines entières, du lundi au dimanche : ceux des mois voisins complètent
 * la première et la dernière.
 * @param {number} year
 * @param {number} month De 0 à 11.
 * @returns {{ key: string, day: number, inMonth: boolean, weekend: boolean }[]}
 */
export function monthDays(year, month) {
	const first = new Date(year, month, 1);
	const last = new Date(year, month + 1, 0);
	const lead = (first.getDay() + 6) % 7;
	return Array.from({ length: Math.ceil((lead + last.getDate()) / 7) * 7 }, (_, i) => {
		const date = new Date(year, month, 1 - lead + i);
		return {
			key: dayKey(date),
			day: date.getDate(),
			inMonth: date.getMonth() === month,
			weekend: date.getDay() === 0 || date.getDay() === 6
		};
	});
}
