import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'moonraker',
	address: 'http://192.0.2.25:7125',
	name: 'Klipper (Moonraker)',
	group: 'Maison',
	help: 'Imprimante 3D sous Klipper / Mainsail / Fluidd via l’API Moonraker : progression, températures buse/plateau et webcam.',
	fields: [
		{
			key: 'url',
			label: 'Adresse Moonraker',
			kind: 'url',
			required: true,
			placeholder: 'http://192.168.1.81:7125'
		},
		{
			key: 'key',
			label: 'Clé d’API (optionnelle)',
			kind: 'secret',
			env: 'MOONRAKER_API_KEY',
			help: 'Laisser vide si Preemdesk est dans trusted_clients de moonraker.conf.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: v.optional(Secret),
		insecure: v.optional(v.boolean()),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Imprimante Klipper via Moonraker (/printer/objects/query) pour la carte Impression 3D.',
		url: 'Adresse HTTP de Moonraker (port 7125 par défaut, ou proxy Mainsail/Fluidd).',
		key: 'En-tête X-Api-Key si Moonraker demande une clé hors trusted_clients.'
	},
	probe: ({ url, key, insecure }) => {
		/** @type {Record<string, string>} */
		const headers = key ? { 'X-Api-Key': String(key) } : {};
		return {
			url: `${url.replace(/\/+$/, '')}/printer/info`,
			headers,
			insecure: Boolean(insecure)
		};
	},
	severity: 'warning',
	cards: ['printer3d']
};
