import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { forecastUrl, geocodingUrl } from '#lib/providers/weather.js';
import { Severity } from './common.js';

const Coordinate = (/** @type {number} */ limit) =>
	v.pipe(v.number(), v.minValue(-limit), v.maxValue(limit));

/** @type {import('./common.js').Source} */
export default {
	id: 'weather',
	name: 'Météo',
	group: 'Maison',
	help: 'Météo du jour, des prochaines heures et des 5 jours, par Open-Meteo : gratuit, sans clé ni compte. Une ville suffit.',
	fields: [
		{
			key: 'city',
			label: 'Ville',
			kind: 'text',
			required: true,
			placeholder: 'Lyon',
			help: 'Le nom de la ville. Si le nom est ambigu, indique plutôt lat et lon dans le YAML.'
		}
	],
	// Une ville, ou des coordonnées : l'une des deux.
	schema: v.pipe(
		v.object({
			city: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(80))),
			lat: v.optional(Coordinate(90)),
			lon: v.optional(Coordinate(180)),
			name: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(40))),
			severity: Severity
		}),
		v.check(
			(value) => !!value.city || (value.lat !== undefined && value.lon !== undefined),
			() => t('une ville (city), ou des coordonnées (lat et lon)')
		)
	),
	docs: {
		'': 'Météo par Open-Meteo, sans clé : le serveur interroge le service, rien ne part du navigateur. Une ville (city), ou des coordonnées (lat, lon) ; name pour le nom affiché.',
		city: 'Le nom de la ville, converti une fois en coordonnées par Open-Meteo.',
		lat: 'Latitude, en degrés décimaux (45.76). Avec lon, à la place de city.',
		lon: 'Longitude, en degrés décimaux (4.84). Avec lat, à la place de city.',
		name: 'Le nom affiché sur la carte. Absent : celui de la ville trouvée.'
	},
	probe: (values) => ({
		url:
			values.lat && values.lon
				? forecastUrl(Number(values.lat), Number(values.lon))
				: geocodingUrl(String(values.city ?? ''))
	}),
	cards: ['weather'],
	severity: 'info'
};
